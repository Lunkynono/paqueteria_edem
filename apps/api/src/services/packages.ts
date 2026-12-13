import type { Tx } from '../db.js';
import type { Package } from '../../generated/prisma/client.js';
import { conflict, event, locked, missing, summary } from '../repositories/parcels.js';
import { directory } from '../adapters/directory.js';
import { digest, reserve, retire } from './pins.js';
import type * as input from '../schemas/input.js';
import type { z } from 'zod';

export async function register(
  tx: Tx,
  actor: string,
  data: z.infer<typeof input.create> | z.infer<typeof input.reconcile>,
  generate?: () => string,
) {
  const paper = 'folio' in data;
  const p = await tx.package.create({
    data: { name: data.name, sticker: data.sticker, held: paper, folio: paper ? data.folio : null },
  });
  await reserve(tx, p.id, p.cycle, false, generate);
  await event(
    tx,
    p.id,
    actor,
    'Alta · ' + p.sticker,
    paper ? 'Folio ' + data.folio + ' · ' + data.reason : undefined,
  );
  if (paper) {
    await tx.packageIncident.create({
      data: { packageId: p.id, reason: 'Comprobar el folio ' + data.folio + ' antes de avisar' },
    });
    return summary(p);
  }
  return associateByName(tx, p);
}
export async function associateByName(tx: Tx, p: Package) {
  const matches = await directory.search(p.name, true, tx);
  if (matches.length === 1) return associate(tx, p, 'directorio', matches[0].id);

  const issue =
    matches.length > 1 ? 'Hay varias personas con ese nombre' : 'No hay una coincidencia exacta';
  const next = await tx.package.update({
    where: { id: p.id },
    data: { issue, version: { increment: 1 } },
  });
  await event(tx, p.id, 'directorio', issue);
  return summary(next);
}
async function cancel(tx: Tx, packageId: string) {
  await tx.notificationOutbox.updateMany({
    where: { packageId, status: { in: ['QUEUED', 'FAILED', 'MISSING', 'SENDING'] } },
    data: { status: 'CANCELLED' },
  });
}
async function associate(
  tx: Tx,
  p: Package,
  actor: string,
  recipientId: string,
  reassign = false,
) {
  if (!reassign && (p.status !== 'PENDING_ASSOCIATION' || p.held)) conflict();
  const owner = await tx.recipient.findUnique({
    where: { id: recipientId, account: { enabled: true } },
  });
  if (!owner) missing();
  if (reassign) {
    if (p.recipientId === recipientId) conflict('Selecciona una cuenta distinta');
    await retire(tx, p.id);
    await cancel(tx, p.id);
    await reserve(tx, p.id, p.cycle, true);
  } else {
    const result = await tx.pickupPin.updateMany({
      where: { packageId: p.id, cycle: p.cycle, status: 'RESERVED' },
      data: { status: 'ACTIVE' },
    });
    if (result.count !== 1) conflict();
  }
  const next = await tx.package.update({
    where: { id: p.id },
    data: {
      held: false,
      issue: null,
      recipientId,
      status: 'RECEIVED',
      version: { increment: 1 },
      assignment: { increment: 1 },
    },
  });
  const e = await event(tx, p.id, actor, 'Asociación · ' + owner.name + ' (' + recipientId + ')');
  await tx.notificationOutbox.createMany({
    data: (['EMAIL', 'WHATSAPP'] as const).map((channel) => ({
      channel,
      recipientName: owner.name,
      eventId: e.id,
      packageId: p.id,
      assignment: next.assignment,
    })),
  });
  return summary(next);
}
export async function deliver(
  tx: Tx,
  p: Package,
  actor: string,
  data: z.infer<typeof input.pickup>,
) {
  if (p.status !== 'RECEIVED' || p.held || p.cycle !== data.cycle || p.sticker !== data.sticker)
    conflict();
  if (data.assisted) {
    if (!data.reason || data.pin) conflict('Indica el motivo de la recogida asistida');
  } else {
    if (!data.pin || data.reason) missing();
    const pin = await tx.pickupPin.findFirst({
      where: { packageId: p.id, status: 'ACTIVE', cycle: p.cycle, fingerprint: digest(data.pin) },
    });
    if (!pin) missing();
  }
  if ((await retire(tx, p.id, true)).count !== 1) conflict('El PIN está revocado');
  await cancel(tx, p.id);
  const next = await tx.package.update({
    where: { id: p.id },
    data: {
      status: 'DELIVERED',
      version: { increment: 1 },
      deliveredAt: new Date(),
      deliveredBy: actor,
    },
  });
  await event(tx, p.id, actor, data.assisted ? 'Entrega asistida' : 'Entrega', data.reason);
  return summary(next);
}
export async function managePin(
  tx: Tx,
  p: Package,
  actor: string,
  reason: string,
  reissue: boolean,
) {
  if (p.status !== 'RECEIVED' || p.held) conflict();
  const { count } = await retire(tx, p.id);
  if (reissue) await reserve(tx, p.id, p.cycle, true);
  else if (!count) conflict();
  await event(tx, p.id, actor, reissue ? 'Reemisión de PIN' : 'Revocación de PIN', reason);
  return summary(
    await tx.package.update({ where: { id: p.id }, data: { version: { increment: 1 } } }),
  );
}
export async function hold(tx: Tx, p: Package, actor: string, reason: string) {
  if (p.held || ['VOIDED', 'RETURNED'].includes(p.status)) conflict();
  await tx.packageIncident.create({ data: { packageId: p.id, reason } });
  await event(tx, p.id, actor, 'Retención', reason);
  return summary(
    await tx.package.update({
      where: { id: p.id },
      data: { held: true, version: { increment: 1 } },
    }),
  );
}
export async function resolveIncident(
  tx: Tx,
  id: string,
  actor: string,
  data: z.infer<typeof input.resolve>,
) {
  const incident = await tx.packageIncident.findUnique({ where: { id } });
  if (!incident || incident.resolvedAt) conflict();
  const p = await locked(tx, incident.packageId, data.version);
  if (!p.held) conflict();
  await tx.packageIncident.update({ where: { id }, data: { resolvedAt: new Date() } });
  const labels = {
    release: 'Retención levantada',
    correct: 'Custodia recuperada',
    return: 'Devuelto',
    void: 'Alta anulada',
    reassign: 'Reasignación',
    sticker: 'Cambio de pegatina',
  };
  const a = data.action;
  await event(
    tx,
    p.id,
    actor,
    labels[a] + (a === 'sticker' ? ' · ' + p.sticker + ' → ' + data.sticker : ''),
    data.reason,
  );
  const base = { held: false, version: { increment: 1 } };
  const update = (changes: Partial<Package>) =>
    tx.package.update({ where: { id: p.id }, data: { ...changes, ...base } }).then(summary);
  if (a === 'release') return update({});
  if (a === 'correct') {
    if (p.status !== 'DELIVERED') conflict();
    await reserve(tx, p.id, p.cycle + 1, true);
    return update({ cycle: p.cycle + 1, status: 'RECEIVED', deliveredAt: null, deliveredBy: null });
  }
  if (p.status === 'DELIVERED') conflict();
  if (a === 'sticker') {
    if (!data.sticker || data.sticker === p.sticker) conflict('Introduce la nueva pegatina');
    return update({ sticker: data.sticker });
  }
  if (a === 'reassign') {
    if (!data.recipientId) conflict();
    return associate(tx, p, actor, data.recipientId, true);
  }
  await retire(tx, p.id);
  await cancel(tx, p.id);
  return update({ status: a === 'void' ? 'VOIDED' : 'RETURNED' });
}
