import { db } from './db.js';
import { register } from './services/packages.js';
import { hashPassword } from './adapters/identity.js';
import { drain } from './services/worker.js';
const people = [
  { id: 'lucia', name: 'Lucía Torres', organization: 'MDES' },
  { id: 'hugo', name: 'Hugo Vidal', organization: 'Grado ADE' },
  { id: 'maria', name: 'María Soler', organization: 'Emprendimiento' },
  { id: 'alex1', name: 'Álex Mora', organization: 'Grado ADE' },
  { id: 'alex2', name: 'Álex Mora', organization: 'MDES' },
  { id: 'ines', name: 'Inés García', organization: 'Máster de Marketing' },
  { id: 'pablo', name: 'Pablo Ríos', organization: 'Dirección' },
];

export async function seed() {
  for (const [id, name, role] of [
    ['recepcion', 'Clara Gil', 'RECEPTION'],
    ['admin', 'Daniel Serra', 'ADMIN'],
    ['supervisor', 'Vera Costa', 'SUPERVISOR'],
  ] as const) {
    await db.account.upsert({
      where: { id },
      update: {},
      create: { id, name, role, passwordHash: await hashPassword(id + '-edem') },
    });
  }
  for (const [i, p] of people.entries()) {
    await db.recipient.upsert({
      where: { id: p.id },
      update: {},
      create: {
        ...p,
        contacts: {
          create: [
            { channel: 'EMAIL', address: p.id + '@example.invalid' },
            ...(p.id === 'pablo' ? [] : [{ channel: 'WHATSAPP' as const, address: 'demo-' + i }]),
          ],
        },
      },
    });
    await db.account.upsert({
      where: { id: p.id },
      update: {},
      create: {
        id: p.id,
        name: p.name,
        role: 'OWNER',
        recipientId: p.id,
        passwordHash: await hashPassword(p.id + '-edem'),
      },
    });
  }
  for (const [name, sticker] of [
    ['Lucía Torres', 'B204'],
    ['Álex Mora', 'C018'],
    ['Hugo Vidal', 'A041'],
    ['María Soler', 'D312'],
    ['Inés García', 'B107'],
  ]) {
    await db.$transaction(async (tx) => {
      const inserted = await tx.replay.createMany({
        data: [{ actor: 'seed', key: sticker, digest: 'v1' }],
        skipDuplicates: true,
      });
      if (inserted.count) await register(tx, 'recepcion', { name, sticker });
    });
  }
  await drain();
}
