import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { embedded } from '../apps/api/dist/src/embedded.js';
const stop = process.env.TEST_DATABASE_URL ? async () => {} : await embedded(true, 55436);
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { db } = await import('../apps/api/dist/src/db.js');
const { register } = await import('../apps/api/dist/src/services/packages.js');
const { drain } = await import('../apps/api/dist/src/services/worker.js');
const { seed } = await import('../apps/api/dist/src/seed.js');
const { app } = await import('../apps/api/dist/src/app.js');
const server = app.listen(0, '127.0.0.1');
after(async () => {
  server.close();
  await db.$disconnect();
  await stop();
});
if (process.env.TEST_DATABASE_URL && ((await db.account.count()) || (await db.package.count())))
  throw Error('TEST_DATABASE_URL debe apuntar a una base migrada vacía y dedicada a pruebas.');
await seed();
const legacyFailure = await db.notificationOutbox.findFirstOrThrow({
  where: { channel: 'EMAIL', parcel: { recipientId: 'hugo' } },
});
await db.notificationOutbox.update({
  where: { id: legacyFailure.id },
  data: { status: 'FAILED', result: null },
});
const tokens = {};
async function call(actor, path, data, status = 200, key = randomUUID()) {
  const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/v1' + path, {
    method: data ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + tokens[actor],
      'Idempotency-Key': key,
    },
    body: JSON.stringify(data),
  });
  const result = await res.json();
  if (status) assert.equal(res.status, status, path + ' ' + (result.error?.message ?? ''));
  if (path.endsWith('/pickup-pin')) assert.equal(res.headers.get('cache-control'), 'no-store');
  return status ? result : res.status;
}
for (const id of ['recepcion', 'lucia', 'admin', 'supervisor', 'hugo', 'alex1'])
  tokens[id] = (await call('', '/auth/login', { id, password: id + '-edem' })).token;
const post = (...args) => call('recepcion', ...args);
const path = (id) => '/packages/' + id;
const mine = (id) => '/me' + path(id) + '/pickup-pin';
const record = (id) => db.package.findUniqueOrThrow({ where: { id } });
const form = { name: 'Lucia  Torres', sticker: 'A123' };
let id, pin;
test('Sesión obligatoria, contraseña, rol y validación estricta', async () => {
  await call('', '/packages', undefined, 401);
  await call('', '/auth/login', { id: 'lucia', password: 'lucia@example.invalid' }, 401);
  await call('lucia', '/packages', form, 403);
  await call('lucia', '/ME/PACKAGES', undefined, 404);
  await call('admin', '/NOTIFICATIONS', undefined, 404);
  await post('/notifications', undefined, 403);
  await post('/packages', { ...form, status: 'DELIVERED' }, 422);
  await post('/packages', { ...form, sticker: '123' }, 422);
});
test('Altas concurrentes, colisión, ceros, rollback, reutilización y cuatro bultos', async () => {
  const create = (fallback) => {
    let candidates = ['000007', fallback];
    return db.$transaction((tx) =>
      register(tx, 'recepcion', form, () => candidates.shift() ?? fallback),
    );
  };
  const both = await Promise.all([create('000008'), create('000009')]);
  const winner = both[0].id;
  const count = await db.package.count();
  await assert.rejects(create('000007'), { statusCode: 503 });
  assert.equal(await db.package.count(), count);
  assert.equal(both[0].status, 'RECEIVED');
  assert.equal((await call('lucia', mine(winner))).pin.length, 6);
  const key = randomUUID();
  const first = await post('/packages', form, 201, key);
  assert.equal(first.status, 'RECEIVED');
  assert.deepEqual(await post('/packages', form, 201, key), first);
  await post('/packages', { ...form, sticker: 'Z321' }, 409, key);
  await post('/packages', form, 201);
  assert.equal(await db.package.count({ where: { sticker: 'A123' } }), 4);
  await drain();
  const codes = await Promise.all(both.map((p) => call('lucia', mine(p.id))));
  const i = codes.findIndex((x) => x.pin === '000007');
  assert.ok(i >= 0);
  assert.notEqual(codes[0].pin, codes[1].pin);
  id = both[i].id;
  pin = codes[i].pin;
  assert.equal((await call('lucia', mine(id))).pin, pin);
  await call('hugo', mine(id), undefined, 404);
  await call('recepcion', mine(id), undefined, 403);
  const messages = await db.notificationOutbox.findMany({ where: { packageId: id } });
  assert.equal(messages.length, 2);
  assert.equal(messages[0].result, messages[1].result);
  assert.ok(messages[0].result.endsWith('/recogida/' + id) && !messages[0].result.includes(pin));
  assert.ok(!JSON.stringify(await call('lucia', '/me/packages')).includes('"pin"'));
});
test('Cotejo, entrega concurrente, auditoría, respuesta perdida y retirada del cifrado', async () => {
  const url = path(id) + '/pickup';
  const p = await post('/pickups/preview', { pin });
  assert.equal(p.recipient.name, 'Lucía Torres');
  const data = { pin, cycle: p.cycle, version: p.version, sticker: p.sticker, verified: true };
  await post(url, { ...data, cycle: 2 }, 409);
  await post(url, { ...data, sticker: 'X456' }, 409);
  const keys = [randomUUID(), randomUUID()];
  const states = await Promise.all(keys.map((key) => post(url, data, 0, key)));
  assert.deepEqual([...states].sort(), [200, 409]);
  assert.equal((await post(url, data, 200, keys[states.indexOf(200)])).status, 'DELIVERED');
  await post('/pickups/preview', { pin }, 404);
  assert.equal((await record(id)).deliveredBy, 'recepcion');
  assert.equal(await db.packageEvent.count({ where: { packageId: id, action: 'Entrega' } }), 1);
  assert.equal((await db.pickupPin.findFirst({ where: { packageId: id } })).encrypted, null);
  await call('lucia', mine(id), undefined, 404);
});
test('Alta pendiente con homónimos o sin coincidencia exacta', async () => {
  for (const [name, issue] of [
    ['Álex Mora', 'Hay varias personas con ese nombre'],
    ['Nombre Inexistente', 'No hay una coincidencia exacta'],
  ]) {
    const { id, status } = await post('/packages', { ...form, name }, 201);
    const p = await record(id);
    assert.equal(status, 'PENDING_ASSOCIATION');
    assert.equal(p.issue, issue);
    assert.equal(p.recipientId, null);
    assert.equal(await db.notificationOutbox.count({ where: { packageId: id } }), 0);
    assert.equal((await db.pickupPin.findFirst({ where: { packageId: id } })).status, 'RESERVED');
    await call('alex1', mine(id), undefined, 404);
  }
});
test('Reintento por canal sin duplicar WhatsApp', async () => {
  const { items } = await call('admin', '/notifications?channelStatus=FAILED');
  const n = items[0];
  assert.equal(n.channel, 'EMAIL');
  await call('admin', '/notifications/' + n.id + '/retry', { version: n.parcel.version });
  await drain();
  const rows = await db.notificationOutbox.findMany({
    where: { packageId: n.packageId },
    orderBy: { channel: 'asc' },
  });
  assert.deepEqual(
    rows.map((x) => [x.status, x.attempts]),
    [
      ['SENT', 2],
      ['SENT', 1],
    ],
  );
});
test('Revocación, reemisión, retención y reasignación supervisada', async () => {
  const { id } = await post('/packages', form, 201);
  await drain();
  const supervisor = async (url, data = {}) =>
    call('supervisor', url, {
      version: (await record(id)).version,
      reason: 'Comprobado en persona',
      ...data,
    });
  const old = await call('lucia', mine(id));
  await supervisor(path(id) + '/pickup-pin/revoke');
  await call('lucia', mine(id), undefined, 404);
  await supervisor(path(id) + '/pickup-pin/reissue');
  const second = await call('lucia', mine(id));
  assert.notEqual(old.pin, second.pin);
  await supervisor(path(id) + '/incidents');
  await call('lucia', mine(id), undefined, 404);
  const [inc] = (await post('/incidents')).items;
  await supervisor('/incidents/' + inc.id + '/resolve', {
    verified: true,
    action: 'reassign',
    recipientId: 'hugo',
  });
  await call('lucia', mine(id), undefined, 404);
  assert.notEqual(second.pin, (await call('hugo', mine(id))).pin);
});
test('Folio único con avisos pausados', async () => {
  const data = { ...form, folio: 'F-41', verified: true, reason: 'Fallo de red' };
  const { id } = await call('supervisor', '/folios', data);
  await call('supervisor', '/folios', data, 409);
  await drain();
  assert.ok((await record(id)).held);
  assert.equal(await db.notificationOutbox.count({ where: { packageId: id } }), 0);
});
test('Recogida asistida, rectificación física, nuevo ciclo y contacto ausente', async () => {
  const { id } = await post('/packages', { name: 'Pablo Ríos', sticker: 'P987' }, 201);
  await drain();
  assert.equal(
    await db.notificationOutbox.count({ where: { packageId: id, status: 'MISSING' } }),
    1,
  );
  const { version, cycle, sticker } = await record(id);
  const data = {
    version,
    cycle,
    sticker,
    assisted: true,
    verified: true,
    reason: 'Móvil averiado',
  };
  await post(path(id) + '/pickup', data);
  await post(path(id) + '/incidents', { version: version + 1, reason: 'Verificar posible error' });
  const inc = await db.packageIncident.findFirst({ where: { packageId: id } });
  await call('supervisor', '/incidents/' + inc.id + '/resolve', {
    version: version + 2,
    action: 'correct',
    reason: 'Bulto recuperado',
    verified: true,
  });
  assert.equal((await record(id)).cycle, cycle + 1);
  await post(path(id) + '/pickup', { ...data, version: version + 3 }, 409);
  assert.equal(await db.pickupPin.count({ where: { packageId: id, status: 'ACTIVE' } }), 1);
});
test('Cuenta preparada en PostgreSQL, fallo recuperable y buzón propio', async () => {
  const { hashPassword } = await import('../apps/api/dist/src/adapters/identity.js');
  const { directory } = await import('../apps/api/dist/src/adapters/directory.js');
  const owner = 'demo-db-' + randomUUID().slice(0, 8);
  const name = 'Cuenta Personalizada';
  const password = 'contraseña-de-prueba-larga';
  await db.recipient.create({
    data: {
      id: owner,
      name,
      organization: 'Demo',
      account: {
        create: { id: owner, name, role: 'OWNER', passwordHash: await hashPassword(password) },
      },
      contacts: {
        create: [
          { channel: 'EMAIL', address: 'demo@example.invalid' },
          { channel: 'WHATSAPP', address: 'demo' },
        ],
      },
    },
  });
  tokens[owner] = (await call('', '/auth/login', { id: owner, password })).token;
  assert.equal((await call('supervisor', '/recipients/search', { name }))[0].id, owner);
  const { id, status } = await post('/packages', { name, sticker: 'V105' }, 201);
  assert.equal(status, 'RECEIVED');
  assert.equal((await record(id)).recipientId, owner);
  const contact = directory.contact;
  directory.contact = async (...args) => {
    if (args[0] === owner && args[1] === 'EMAIL')
      throw Error('Contacto temporalmente no disponible');
    return contact(...args);
  };
  try {
    await drain();
  } finally {
    directory.contact = contact;
  }
  const email = await db.notificationOutbox.findFirstOrThrow({
    where: { packageId: id, channel: 'EMAIL' },
  });
  assert.equal(email.status, 'QUEUED');
  assert.match(email.lastError, /Error temporal/);
  const whatsapp = (await call(owner, '/me/notifications')).items;
  assert.deepEqual(
    whatsapp.map(({ channel }) => channel),
    ['WHATSAPP'],
  );
  await db.notificationOutbox.update({
    where: { id: email.id },
    data: { nextAttempt: new Date(0) },
  });
  await drain();
  assert.equal((await call(owner, '/me/notifications')).items.length, 2);
  assert.ok(
    !(await call('lucia', '/me/notifications')).items.some((item) => item.packageId === id),
  );
  const code = (await call(owner, mine(id))).pin;
  const { version, cycle, sticker } = await record(id);
  await post(path(id) + '/pickup', { pin: code, version, cycle, sticker, verified: true });
  await call('admin', '/notification-channels', { channel: 'EMAIL', paused: true, failNext: true });
  const fresh = await post('/packages', { name, sticker: 'V106' }, 201);
  await drain();
  assert.equal((await record(fresh.id)).recipientId, owner);
  const notices = () =>
    db.notificationOutbox.findMany({ where: { packageId: fresh.id }, orderBy: { channel: 'asc' } });
  assert.deepEqual(
    (await notices()).map((n) => n.status),
    ['QUEUED', 'SENT'],
  );
  await call('admin', '/notification-channels', {
    channel: 'EMAIL',
    paused: false,
    failNext: true,
  });
  await drain();
  assert.deepEqual(
    (await notices()).map((n) => n.status),
    ['FAILED', 'SENT'],
  );
  await db.account.update({ where: { id: owner }, data: { enabled: false } });
  await call(owner, '/auth/session', undefined, 401);
});
test('Límite de intentos de recepción', async () => {
  let status;
  for (let i = 0; i < 13; i++) status = await post('/pickups/preview', { pin: '123456' }, 0);
  assert.equal(status, 429);
});

test('Rotar el cifrado conserva el PIN y su huella', async () => {
  const { rotateCipher } = await import('../apps/api/dist/src/services/rotate-cipher.js');
  const { reveal } = await import('../apps/api/dist/src/services/pins.js');
  const old = await db.pickupPin.findFirstOrThrow({ where: { status: 'ACTIVE' } });
  const key = randomBytes(32);
  const { version, updated } = await rotateCipher(key.toString('hex'));
  assert.ok(updated > 0);
  const current = await db.pickupPin.findUniqueOrThrow({ where: { id: old.id } });
  assert.equal(current.keyVersion, version);
  assert.equal(current.fingerprint, old.fingerprint);
  const data = Buffer.from(current.encrypted, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
  decipher.setAAD(Buffer.from(current.packageId));
  decipher.setAuthTag(data.subarray(-16));
  const code = Buffer.concat([
    decipher.update(data.subarray(12, -16)),
    decipher.final(),
  ]).toString();
  assert.equal(code, reveal(old.encrypted, old.packageId));
});
