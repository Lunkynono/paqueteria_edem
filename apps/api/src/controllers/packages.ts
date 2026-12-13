import type { RequestHandler } from 'express';
import { z } from 'zod';
import { db, type Tx } from '../db.js';
import { list } from '../schemas/input.js';
import { digest } from '../services/pins.js';
import { conflict, staffFields, missing } from '../repositories/parcels.js';

type Operation<T> = (
  tx: Tx,
  actor: string,
  data: T,
  id: string,
) => Promise<Record<string, string | number>>;
export function write<T>(schema: z.ZodType<T>, operation: Operation<T>): RequestHandler {
  return async (req, res) => {
    const data = schema.parse(req.body);
    const id = req.params.id ? z.uuid().parse(req.params.id) : '';
    const actor = req.actor.id;
    const key = z.string().min(8).max(128).parse(req.get('Idempotency-Key'));
    const hash = digest('request:' + JSON.stringify([req.method, req.path, data]));
    const result = await db.$transaction(async (tx) => {
      const where = { actor_key: { actor, key } };
      const acquired = await tx.replay.createMany({
        data: [{ actor, key, digest: hash }],
        skipDuplicates: true,
      });
      if (!acquired.count) {
        const previous = await tx.replay.findUniqueOrThrow({ where });
        if (previous.digest !== hash) conflict('Clave de operación ya utilizada con otros datos');
        return previous.response;
      }
      const response = await operation(tx, actor, data, id);
      await tx.replay.update({ where, data: { response } });
      return response;
    });
    res.status(req.path === '/packages' ? 201 : 200).json(result);
  };
}
export const listing: RequestHandler = async (req, res) => {
  const { page, status, sticker, date, held, channelStatus } = list.parse(req.query);
  const createdAt = date
    ? { gte: new Date(date), lt: new Date(Date.parse(date) + 86400000) }
    : undefined;
  const options = {
    skip: (page - 1) * 10,
    take: 11,
    orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }],
  };
  const where = { status, sticker, createdAt, held: held ? true : undefined };
  const pageOf = (rows: unknown[]) =>
    res.json({ items: rows.slice(0, 10), more: rows.length > 10, page });
  if (req.path === '/me/packages')
    return void pageOf(
      await db.package.findMany({
        ...options,
        where: { recipientId: req.actor.id },
        select: { id: true, createdAt: true, status: true, held: true },
      }),
    );
  if (req.path.endsWith('/events'))
    return void pageOf(
      await db.packageEvent.findMany({
        ...options,
        where: { packageId: z.uuid().parse(req.params.id), createdAt },
        select: { actor: true, action: true, createdAt: true, reason: true },
      }),
    );
  if (req.path === '/notifications')
    return void pageOf(
      await db.notificationOutbox.findMany({
        ...options,
        where: { status: channelStatus, parcel: where },
        select: {
          id: true,
          status: true,
          channel: true,
          attempts: true,
          result: true,
          lastError: true,
          createdAt: true,
          packageId: true,
          recipientName: true,
          parcel: { select: { version: true, held: true } },
        },
      }),
    );
  if (req.path === '/incidents')
    return void pageOf(
      await db.packageIncident.findMany({
        ...options,
        where: { resolvedAt: null, parcel: where },
        select: { id: true, reason: true, createdAt: true, parcel: { select: staffFields } },
      }),
    );
  if (req.path !== '/packages') missing();
  pageOf(await db.package.findMany({ ...options, where, select: staffFields }));
};
export const mine: RequestHandler = async (req, res) => {
  const parcel = await db.package.findFirst({
    where: { id: z.uuid().parse(req.params.id), recipientId: req.actor.id },
    select: { status: true, held: true, createdAt: true },
  });
  if (!parcel) missing();
  res.json(parcel);
};
