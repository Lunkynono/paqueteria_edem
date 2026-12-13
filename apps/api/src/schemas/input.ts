import { z } from 'zod';
export const name = z
  .string()
  .trim()
  .min(3)
  .max(120)
  .regex(/^(?!.*\d)\S+\s+.+$/);
export const sticker = z
  .string()
  .trim()
  .regex(/^[a-zA-Z]\d{3}$/)
  .toUpperCase();
export const pin = z.string().regex(/^\d{6}$/);
const reason = z
  .string()
  .trim()
  .min(4)
  .max(240)
  .regex(/^(?!.*\d{6})/);
const version = z.int().positive();
const recipientId = z.string().trim().min(1).max(40);
export const create = z.strictObject({ name, sticker });
export const reconcile = create.extend({
  folio: z.string().regex(/^[A-Z0-9-]{2,30}$/),
  reason,
  verified: z.literal(true),
});
export const change = z.strictObject({ version, reason });
export const pickup = z.strictObject({
  version,
  cycle: version,
  sticker,
  pin: pin.optional(),
  reason: reason.optional(),
  assisted: z.boolean().optional(),
  verified: z.literal(true),
});
export const resolve = change.extend({
  verified: z.literal(true),
  action: z.enum(['release', 'return', 'void', 'correct', 'sticker', 'reassign']),
  recipientId: recipientId.optional(),
  sticker: sticker.optional(),
});
export const list = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  status: z.enum(['PENDING_ASSOCIATION', 'RECEIVED', 'DELIVERED', 'RETURNED', 'VOIDED']).optional(),
  sticker: sticker.optional(),
  date: z.iso.date().optional(),
  held: z.literal('true').optional(),
  channelStatus: z.enum(['FAILED', 'SENT', 'SENDING', 'MISSING']).optional(),
});
