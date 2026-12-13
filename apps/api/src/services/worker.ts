import { db, type Tx } from '../db.js';
import { directory } from '../adapters/directory.js';
import { simulatedMessage } from '../adapters/messages.js';
import { associateByName } from './packages.js';
import { conflict, event, locked, missing } from '../repositories/parcels.js';

async function lookup(id: string) {
  await db.$transaction(async (tx) => {
    const p = await locked(tx, id);
    if (p.status !== 'PENDING_ASSOCIATION' || p.held || p.issue) return;
    await associateByName(tx, p);
  });
}
export async function retry(tx: Tx, id: string, actor: string, version: number, reviewed = false) {
  const n = await tx.notificationOutbox.findUnique({ where: { id } });
  if (!n) missing();
  const p = await locked(tx, n.packageId, version);
  if (p.held || p.status !== 'RECEIVED' || p.assignment !== n.assignment) conflict();
  const saved = await tx.notificationOutbox.updateMany({
    where: { id, status: { in: reviewed ? ['SENDING'] : ['FAILED', 'MISSING'] } },
    data: { status: 'QUEUED', nextAttempt: new Date(), result: null, lastError: null },
  });
  if (!saved.count) conflict();
  await event(
    tx,
    p.id,
    actor,
    (reviewed ? 'Aviso simulado revisado y reencolado · ' : 'Reintento · ') + n.channel,
  );
  await tx.package.update({ where: { id: p.id }, data: { version: { increment: 1 } } });
  return { id, status: 'QUEUED' };
}
async function send(id: string, packageId: string) {
  // A simulated notice is published only on commit. A failed transaction leaves it queued.
  await db.$transaction(async (tx) => {
    const p = await locked(tx, packageId);
    const n = await tx.notificationOutbox.findUnique({ where: { id } });
    if (
      !n ||
      n.status !== 'QUEUED' ||
      n.nextAttempt > new Date() ||
      p.held ||
      !p.recipientId ||
      p.status !== 'RECEIVED' ||
      p.assignment !== n.assignment
    )
      return;
    if (!(await tx.pickupPin.count({ where: { packageId, status: 'ACTIVE', cycle: p.cycle } })))
      return;
    const channel = await tx.demoChannel.findUnique({ where: { channel: n.channel } });
    if (channel?.paused) return;

    const contact = await directory.contact(p.recipientId, n.channel, tx);
    const fail =
      contact &&
      (
        await tx.demoChannel.updateMany({
          where: { channel: n.channel, paused: false, failNext: true },
          data: { failNext: false },
        })
      ).count > 0;
    await tx.notificationOutbox.update({
      where: { id },
      data: {
        status: !contact ? 'MISSING' : fail ? 'FAILED' : 'SENT',
        result: contact && !fail ? simulatedMessage('/recogida/' + packageId) : null,
        lastError: !contact ? 'No hay contacto para este canal' : fail ? 'Fallo simulado' : null,
        attempts: { increment: 1 },
      },
    });
  });
}
export async function drain() {
  const pending = await db.package.findMany({
    where: { held: false, status: 'PENDING_ASSOCIATION', issue: null },
    take: 20,
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  for (const p of pending) await lookup(p.id);
  const paused = await db.demoChannel.findMany({
    where: { paused: true },
    select: { channel: true },
  });
  const jobs = await db.notificationOutbox.findMany({
    where: {
      status: 'QUEUED',
      channel: { notIn: paused.map((entry) => entry.channel) },
      nextAttempt: { lte: new Date() },
      parcel: { held: false, pins: { some: { status: 'ACTIVE' } } },
    },
    orderBy: { createdAt: 'asc' },
    take: 40,
  });
  for (const n of jobs) {
    try {
      await send(n.id, n.packageId);
    } catch {
      await db.notificationOutbox.updateMany({
        where: { id: n.id, status: 'QUEUED', nextAttempt: n.nextAttempt },
        data: {
          nextAttempt: new Date(Date.now() + 5000),
          lastError: 'Error temporal. Se reintentará.',
        },
      });
    }
  }
}
