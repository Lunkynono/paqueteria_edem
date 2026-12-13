import { createCipheriv, createDecipheriv, createHmac, randomInt, randomBytes } from 'node:crypto';
import { config } from '../config.js';
import type { Tx } from '../db.js';
import { AppError } from '../errors/app-error.js';
const cipherKey = Buffer.from(config.PIN_CIPHER_KEY, 'hex');
export const digest = (value: string) =>
  createHmac('sha256', Buffer.from(config.PIN_HASH_KEY, 'hex')).update(value).digest('hex');
export const generatePin = () => String(randomInt(1000000)).padStart(6, '0');
export function seal(pin: string, id: string, key = cipherKey) {
  const iv = randomBytes(12),
    c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(id));
  return Buffer.concat([iv, c.update(pin), c.final(), c.getAuthTag()]).toString('base64');
}
export function reveal(value: string, id: string) {
  const data = Buffer.from(value, 'base64'),
    c = createDecipheriv('aes-256-gcm', cipherKey, data.subarray(0, 12));
  c.setAAD(Buffer.from(id));
  c.setAuthTag(data.subarray(-16));
  return Buffer.concat([c.update(data.subarray(12, -16)), c.final()]).toString();
}
export async function reserve(
  tx: Tx,
  packageId: string,
  cycle: number,
  active = false,
  generate = generatePin,
) {
  // ON CONFLICT DO NOTHING evita abortar la transacción si dos altas compiten.
  for (let i = 0; i < 12; i++) {
    const pin = generate();
    const saved = await tx.pickupPin.createMany({
      data: [
        {
          packageId,
          cycle,
          status: active ? 'ACTIVE' : 'RESERVED',
          fingerprint: digest(pin),
          encrypted: seal(pin, packageId),
          keyVersion: config.PIN_CIPHER_KEY_VERSION,
        },
      ],
      skipDuplicates: true,
    });
    if (saved.count) return;
  }
  throw new AppError(503, 'PIN_BUSY', 'No se pudo reservar el PIN. Vuelve a intentarlo.');
}
export function retire(tx: Tx, packageId: string, consumed = false) {
  return tx.pickupPin.updateMany({
    where: { packageId, status: { in: ['RESERVED', 'ACTIVE'] } },
    data: { status: consumed ? 'CONSUMED' : 'REVOKED', encrypted: null, endedAt: new Date() },
  });
}
