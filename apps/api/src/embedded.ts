import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { readFileSync, readdirSync, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

export async function embedded(test: boolean, port: number) {
  const root = resolve('.demo');
  if (!test) mkdirSync(root, { recursive: true });
  const keys = root + '/keys.json';
  const generate = () => randomBytes(32).toString('hex');
  const secrets = { PIN_HASH_KEY: generate(), PIN_CIPHER_KEY: generate() };
  if (!test && !existsSync(keys) && existsSync(root + '/postgres')) {
    throw new Error('Faltan las claves de la demo. Restaura .demo/keys.json antes de arrancar.');
  }
  if (!test && !existsSync(keys))
    writeFileSync(keys, JSON.stringify(secrets), { flag: 'wx', mode: 0o600 });
  Object.assign(process.env, test ? secrets : JSON.parse(readFileSync(keys, 'utf8')), {
    DEMO: 'true',
    EMBEDDED: 'true',
    DATABASE_URL: 'postgresql://postgres@127.0.0.1:' + port + '/postgres?sslmode=disable',
  });
  const pg = await PGlite.create(test ? 'memory://' : root + '/postgres');
  await pg.exec('CREATE TABLE IF NOT EXISTS demo_migrations (name text primary key)');
  const path = 'apps/api/prisma/migrations/';
  for (const name of readdirSync(path)
    .filter((x) => /^\d/.test(x))
    .sort()) {
    if ((await pg.query('SELECT name FROM demo_migrations WHERE name=$1', [name])).rows.length) continue;
    await pg.transaction(async (tx) => {
      await tx.exec(readFileSync(path + name + '/migration.sql', 'utf8'));
      await tx.query('INSERT INTO demo_migrations VALUES ($1)', [name]);
    });
  }
  const server = new PGLiteSocketServer({ db: pg, port, host: '127.0.0.1' });
  await server.start();
  return async () => {
    await server.stop();
    await pg.close();
  };
}
