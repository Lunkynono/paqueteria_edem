import { db } from '../db.js';
import { Router } from 'express';
import { z } from 'zod';
import { identity } from '../adapters/identity.js';
import { directory } from '../adapters/directory.js';
import { access, limit } from '../middlewares/auth.js';
import { listing, mine, write } from '../controllers/packages.js';
import { locked, ownerPin, preview } from '../repositories/parcels.js';
import * as op from '../services/packages.js';
import { retry } from '../services/worker.js';
import * as s from '../schemas/input.js';

export const api = Router({ strict: true, caseSensitive: true });
const desk = access('RECEPTION'),
  staff = access('SUPERVISOR', 'RECEPTION'),
  boss = access('SUPERVISOR'),
  admin = access('ADMIN'),
  owner = access('OWNER');
const pinLimit = limit('pin', 12);
api.use(limit('api', 500));
api.post('/auth/login', limit('auth', 24), async (req, res) => {
  const { id, password } = z
    .strictObject({ id: z.string().min(1).max(40), password: z.string().min(1).max(128) })
    .parse(req.body);
  res.json(await identity.login(id, password));
});
api.get('/auth/session', access(), (req, res) => {
  res.json(req.actor);
});
api.post('/auth/logout', access(), async (req, res) => {
  await identity.logout(req.headers.authorization!.slice(7));
  res.json({ ok: true });
});
api.get('/me/packages', owner, listing);
api.get('/me/packages/:id', owner, mine);
api.get('/me/packages/:id/pickup-pin', owner, limit('owner', 30), async (req, res) => {
  res.json(await ownerPin(z.uuid().parse(req.params.id), req.actor.id));
});
api.get('/packages', staff, listing);
api.get('/packages/:id/events', staff, listing);
api.get('/incidents', staff, listing);
api.get('/notifications', admin, listing);
const channels = ['EMAIL', 'WHATSAPP'] as const;
api.get('/notification-channels', admin, async (_req, res) => {
  const saved = await db.demoChannel.findMany();
  res.json(
    channels.map(
      (channel) =>
        saved.find((row) => row.channel === channel) ?? { channel, paused: false, failNext: false },
    ),
  );
});
api.post(
  '/notification-channels',
  admin,
  write(
    z.strictObject({ channel: z.enum(channels), paused: z.boolean(), failNext: z.boolean() }),
    async (tx, _actor, { channel, paused, failNext }) => {
      await tx.demoChannel.upsert({
        where: { channel },
        create: { channel, paused, failNext },
        update: { paused, failNext },
      });
      return { channel };
    },
  ),
);
api.get('/me/notifications', owner, async (req, res) => {
  const page = s.list.shape.page.parse(req.query.page);
  const items = (await db.$queryRaw`SELECT n.id, n.channel, n.result, n."packageId", n."createdAt"
    FROM "NotificationOutbox" n JOIN "Package" p ON p.id = n."packageId"
    WHERE p."recipientId" = ${req.actor.id} AND p.assignment = n.assignment AND n.status = 'SENT'
    ORDER BY n."createdAt" DESC, n.id DESC LIMIT 11 OFFSET ${(page - 1) * 10}`) as unknown[];
  res.json({ items: items.slice(0, 10), more: items.length > 10, page });
});
api.post(
  '/packages',
  desk,
  write(s.create, (tx, a, d) => op.register(tx, a, d)),
);
api.post(
  '/folios',
  boss,
  write(s.reconcile, (tx, a, d) => op.register(tx, a, d)),
);
api.post('/recipients/search', staff, async (req, res) => {
  const { name } = z.strictObject({ name: z.string().trim().min(2).max(120) }).parse(req.body);
  res.json(await directory.search(name));
});
api.post('/pickups/preview', desk, pinLimit, async (req, res) => {
  res.json(await preview(z.strictObject({ pin: s.pin }).parse(req.body).pin));
});
api.post(
  '/packages/:id/pickup',
  desk,
  pinLimit,
  write(s.pickup, async (tx, a, d, id) => op.deliver(tx, await locked(tx, id, d.version), a, d)),
);
for (const action of ['revoke', 'reissue']) {
  api.post(
    '/packages/:id/pickup-pin/' + action,
    boss,
    write(s.change, async (tx, a, d, id) =>
      op.managePin(tx, await locked(tx, id, d.version), a, d.reason, action === 'reissue'),
    ),
  );
}
api.post(
  '/packages/:id/incidents',
  staff,
  write(s.change, async (tx, a, d, id) =>
    op.hold(tx, await locked(tx, id, d.version), a, d.reason),
  ),
);
api.post(
  '/incidents/:id/resolve',
  boss,
  write(s.resolve, (tx, a, d, id) => op.resolveIncident(tx, id, a, d)),
);
api.post(
  '/notifications/:id/retry',
  admin,
  write(
    z.strictObject({ version: z.int().positive(), reviewed: z.literal(true).optional() }),
    (tx, a, d, id) => retry(tx, id, a, d.version, d.reviewed),
  ),
);
