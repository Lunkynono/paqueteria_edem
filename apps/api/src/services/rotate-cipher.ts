import { config } from '../config.js';
import { db } from '../db.js';
import { reveal, seal } from './pins.js';

export async function rotateCipher(next: string) {
  const version = config.PIN_CIPHER_KEY_VERSION + 1;
  if (!/^[0-9a-f]{64}$/.test(next) || [config.PIN_CIPHER_KEY, config.PIN_HASH_KEY].includes(next))
    throw new Error('Configura NEW_PIN_CIPHER_KEY con una clave nueva e independiente.');
  if (version > 2147483647) throw new Error('Versión fuera de rango.');
  const updated = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`LOCK TABLE "PickupPin" IN EXCLUSIVE MODE`;
      const pins = await tx.pickupPin.findMany({
        where: { status: { in: ['RESERVED', 'ACTIVE'] } },
      });
      for (const pin of pins) {
        if (!pin.encrypted || pin.keyVersion !== config.PIN_CIPHER_KEY_VERSION)
          throw new Error('La base contiene PIN con una versión de clave inesperada.');
        await tx.pickupPin.update({
          where: { id: pin.id },
          data: {
            encrypted: seal(
              reveal(pin.encrypted, pin.packageId),
              pin.packageId,
              Buffer.from(next, 'hex'),
            ),
            keyVersion: version,
          },
        });
      }
      return pins.length;
    },
    { timeout: 60000 },
  );
  return { updated, version };
}
