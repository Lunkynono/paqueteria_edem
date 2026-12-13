import { embedded } from './embedded.js';
// Evitar que dos procesos locales abran los mismos archivos de PostgreSQL.
const { createServer } = await import('node:net');
const guard = createServer((socket) => socket.end());
guard.once('error', () => {
  console.error('La demo ya está abierta o el puerto 55433 está ocupado.');
  process.exit(1);
});
await new Promise<void>((ready) => guard.listen(55433, '127.0.0.1', ready));
const stop = await embedded(false, 55432);
console.log('SQL local · 127.0.0.1:55432 · base y usuario postgres');
if (process.argv.includes('--sql-only')) {
  process.once('SIGINT', async () => {
    await stop();
    guard.close();
  });
} else {
  if (process.argv.includes('--examples')) {
    const { seed } = await import('./seed.js');
    await seed();
  }
  const { server, timer } = await import('./server.js');
  process.once('SIGINT', async () => {
    clearInterval(timer);
    server.close();
    await (await import('./db.js')).db.$disconnect();
    await stop();
    process.exit();
  });
}
