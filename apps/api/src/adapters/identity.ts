import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { db } from '../db.js';
import { AppError } from '../errors/app-error.js';
import type { AccountRole } from '../../generated/prisma/client.js';

export type Role = AccountRole;
export type Actor = { id: string; name: string; role: Role };
const derive = promisify(scrypt);
const tokenDigest = (token: string) => createHash('sha256').update(token).digest('hex');
const actor = ({ id, name, role }: Actor): Actor => ({ id, name, role });

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = (await derive(password, salt, 64)) as Buffer;
  return salt + ':' + hash.toString('hex');
}

export const identity = {
  async login(id: string, password: string) {
    const account = await db.account.findUnique({ where: { id: id.trim() } });
    const [salt, hex] = account?.passwordHash.split(':') ?? [];
    const validHash = /^[a-f0-9]{32}$/.test(salt ?? '') && /^[a-f0-9]{128}$/.test(hex ?? '');
    const candidate = (await derive(password, validHash ? salt : '0'.repeat(32), 64)) as Buffer;
    if (!account?.enabled || !validHash || !timingSafeEqual(candidate, Buffer.from(hex, 'hex')))
      throw new AppError(401, 'LOGIN', 'Cuenta o contrase?a incorrecta');

    const token = randomBytes(32).toString('base64url');
    await db.$transaction([
      db.session.deleteMany({ where: { expiresAt: { lte: new Date() } } }),
      db.session.create({
        data: {
          tokenHash: tokenDigest(token),
          accountId: account.id,
          expiresAt: new Date(Date.now() + 4 * 3600000),
        },
      }),
    ]);
    return { actor: actor(account), token };
  },
  async session(token: string) {
    const s =
      token &&
      (await db.session.findUnique({
        where: { tokenHash: tokenDigest(token) },
        include: { account: { select: { id: true, name: true, role: true, enabled: true } } },
      }));
    if (!s || !s.account.enabled || s.expiresAt <= new Date())
      throw new AppError(401, 'SESSION', 'Inicia sesi?n para continuar');
    return actor(s.account);
  },
  async logout(token: string) {
    await db.session.deleteMany({ where: { tokenHash: tokenDigest(token) } });
  },
};
