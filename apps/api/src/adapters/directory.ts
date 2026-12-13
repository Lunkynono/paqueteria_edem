import { db, type Tx } from '../db.js';
export const normalize = (s: string) =>
  s
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
export const directory = {
  async search(name: string, exact = false, tx: Tx = db) {
    const q = normalize(name);
    const matches = (
      await tx.recipient.findMany({
        where: { account: { enabled: true } },
        select: { id: true, name: true, organization: true },
        orderBy: { id: 'asc' },
      })
    ).filter((r) => (exact ? normalize(r.name) === q : normalize(r.name).includes(q)));
    return matches.slice(0, 5);
  },
  async contact(recipientId: string, channel: 'EMAIL' | 'WHATSAPP', tx: Tx = db) {
    return tx.contact.findUnique({ where: { recipientId_channel: { recipientId, channel } } });
  },
};
