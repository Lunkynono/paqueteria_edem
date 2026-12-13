import { config } from '../config.js';
import { db, type Tx } from '../db.js';
import { AppError } from '../errors/app-error.js';
import { digest, reveal } from '../services/pins.js';
import type { Package } from '../../generated/prisma/client.js';
export function conflict(
  message = 'La ficha ha cambiado. Actualiza la lista antes de continuar.',
): never {
  throw new AppError(409, 'CONFLICT', message);
}
export function missing(): never {
  throw new AppError(404, 'UNAVAILABLE', 'Ficha o PIN no disponible');
}
export const summary = ({ id, version, status, cycle }: Package) => ({
  id,
  version,
  status,
  cycle,
});
export async function locked(tx: Tx, id: string, version?: number) {
  await tx.$queryRaw`SELECT id FROM "Package" WHERE id=${id} FOR UPDATE`;
  const p = await tx.package.findUnique({ where: { id } });
  if (!p) missing();
  if (version !== undefined && p.version !== version) conflict();
  return p;
}
export function event(tx: Tx, packageId: string, actor: string, action: string, reason?: string) {
  return tx.packageEvent.create({ data: { packageId, actor, action, reason } });
}
export async function ownerPin(id: string, owner: string) {
  const p = await db.package.findFirst({
    where: { id, recipientId: owner, held: false, status: 'RECEIVED' },
    select: {
      cycle: true,
      pins: {
        where: { status: 'ACTIVE' },
        select: { cycle: true, encrypted: true, keyVersion: true },
      },
    },
  });
  const pin = p?.pins[0];
  if (
    !p ||
    !pin?.encrypted ||
    pin.cycle !== p.cycle ||
    pin.keyVersion !== config.PIN_CIPHER_KEY_VERSION
  )
    missing();
  return { pin: reveal(pin.encrypted, id) };
}
export async function preview(pin: string) {
  const row = await db.pickupPin.findFirst({
    where: {
      fingerprint: digest(pin),
      status: 'ACTIVE',
      parcel: { held: false, status: 'RECEIVED' },
    },
    select: {
      cycle: true,
      parcel: {
        select: {
          id: true,
          version: true,
          cycle: true,
          sticker: true,
          recipient: { select: { name: true, organization: true } },
        },
      },
    },
  });
  if (!row || row.cycle !== row.parcel.cycle) missing();
  return row.parcel;
}
export const staffFields = {
  id: true,
  version: true,
  status: true,
  name: true,
  sticker: true,
  issue: true,
  held: true,
  cycle: true,
  folio: true,
  createdAt: true,
  deliveredAt: true,
  deliveredBy: true,
  recipient: { select: { id: true, name: true, organization: true } },
  pins: { where: { status: 'ACTIVE' }, select: { status: true } },
  incidents: { where: { resolvedAt: null }, select: { id: true, reason: true } },
} as const;
