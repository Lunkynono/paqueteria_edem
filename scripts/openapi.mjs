import { writeFileSync } from 'node:fs';
import { z } from 'zod';
import * as input from '../apps/api/dist/src/schemas/input.js';
const paths = {};
const schema = (value) => {
  const { $schema, ...rest } = z.toJSONSchema(value, { io: 'input' });
  return rest;
};
const json = (value) => ({ 'application/json': { schema: schema(value) } });
const text = z.string(),
  number = z.int(),
  id = z.uuid(),
  date = z.iso.datetime(),
  object = z.strictObject;
const actor = object({
  id: text,
  name: text,
  role: z.enum(['OWNER', 'RECEPTION', 'ADMIN', 'SUPERVISOR']),
});
const person = object({ id: text, name: text, organization: text });
const status = z.enum(['PENDING_ASSOCIATION', 'RECEIVED', 'DELIVERED', 'RETURNED', 'VOIDED']);
const summary = object({ id, version: number, cycle: number, status });
const ticket = object({ createdAt: date, status, held: z.boolean() });
const parcel = summary.extend({
  ...ticket.shape,
  issue: text.nullable(),
  recipient: person.nullable(),
  name: text,
  sticker: text,
  deliveredAt: date.nullable(),
  deliveredBy: text.nullable(),
  folio: text.nullable(),
  pins: z.array(object({ status: z.literal('ACTIVE') })),
  incidents: z.array(object({ id, reason: text })),
});
const page = (item) => object({ items: z.array(item), more: z.boolean(), page: number });
const reception = 'Recepción',
  boss = 'Supervisión',
  admin = 'Administración',
  owner = 'Titular',
  staff = 'Recepción o supervisión';
function route(method, path, role, title, body, response = summary, query = []) {
  const params = [];
  if (path.includes('{id}'))
    params.push({ name: 'id', in: 'path', required: true, schema: schema(id) });
  if (body && !path.startsWith('/auth') && !path.endsWith('/search') && !path.endsWith('/preview'))
    params.push({
      name: 'Idempotency-Key',
      in: 'header',
      required: true,
      schema: schema(text.min(8).max(128)),
    });
  for (const name of query)
    params.push({ name, in: 'query', schema: schema(input.list.shape[name]) });
  const code = method === 'post' && path === '/packages' ? 201 : 200;
  const responses = { [code]: { description: title, content: json(response) } };
  if (path.endsWith('/pickup-pin'))
    responses[code].headers = {
      'Cache-Control': { schema: { type: 'string', const: 'no-store' } },
    };
  for (const [status, description] of Object.entries({
    400: 'JSON incorrecto',
    401: 'Sesión no válida',
    403: 'Acceso denegado',
    404: 'Recurso no disponible',
    409: 'Conflicto de estado o clave',
    422: 'Datos incorrectos',
    429: 'Límite de intentos',
    503: 'Servicio no disponible',
  }))
    responses[status] = {
      description,
      content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
    };
  paths[path] ??= {};
  paths[path][method] = {
    summary: title,
    tags: [role],
    parameters: params,
    responses,
    ...(body ? { requestBody: { required: true, content: json(body) } } : {}),
    ...(path === '/auth/login' ? { security: [] } : {}),
  };
}
const filters = ['page', 'status', 'sticker', 'date', 'held'];
route(
  'post',
  '/auth/login',
  'Sesión',
  'Iniciar sesión de prueba',
  object({ id: text.min(1).max(40), password: text.min(1).max(128) }),
  object({ actor, token: text }),
);
route('get', '/auth/session', 'Sesión', 'Consultar identidad', null, actor);
route('post', '/auth/logout', 'Sesión', 'Cerrar sesión', null, object({ ok: z.boolean() }));
route('post', '/packages', reception, 'Registrar paquete y buscar destinatario', input.create);
route('get', '/packages', staff, 'Listar paquetes', null, page(parcel), filters);
route(
  'get',
  '/packages/{id}/events',
  staff,
  'Consultar historial',
  null,
  page(object({ actor: text, action: text, reason: text.nullable(), createdAt: date })),
  ['page', 'date'],
);
route(
  'post',
  '/recipients/search',
  staff,
  'Buscar hasta cinco candidatos',
  object({ name: text.min(2).max(120) }),
  z.array(person),
);
route('get', '/me/packages', owner, 'Mis paquetes', null, page(ticket.extend({ id })), ['page']);
route('get', '/me/packages/{id}', owner, 'Estado de mi paquete', null, ticket);
route(
  'get',
  '/me/packages/{id}/pickup-pin',
  owner,
  'Consultar mi PIN',
  null,
  object({ pin: input.pin }),
);
route(
  'post',
  '/pickups/preview',
  reception,
  'Cotejar sin consumir',
  object({ pin: input.pin }),
  object({
    id,
    sticker: text,
    version: number,
    cycle: number,
    recipient: person.omit({ id: true }),
  }),
);
route(
  'post',
  '/packages/{id}/pickup',
  reception,
  'Confirmar con PIN o con assisted y motivo',
  input.pickup,
);
for (const action of ['revoke', 'reissue'])
  route(
    'post',
    '/packages/{id}/pickup-pin/' + action,
    boss,
    action === 'revoke' ? 'Revocar PIN' : 'Reemitir PIN',
    input.change,
  );
route('post', '/packages/{id}/incidents', staff, 'Abrir incidencia y retener', input.change);
route(
  'get',
  '/incidents',
  staff,
  'Consultar incidencias abiertas',
  null,
  page(object({ id, reason: text, createdAt: date, parcel })),
  filters,
);
route('post', '/incidents/{id}/resolve', boss, 'Resolver tras cotejo físico', input.resolve);
route('post', '/folios', boss, 'Conciliar folio con avisos en pausa', input.reconcile);
route(
  'get',
  '/notifications',
  admin,
  'Consultar avisos simulados',
  null,
  page(
    object({
      id,
      status: text,
      channel: text,
      attempts: number,
      result: text.nullable(),
      lastError: text.nullable(),
      createdAt: date,
      packageId: id,
      recipientName: text,
      parcel: parcel.pick({ held: true, version: true }),
    }),
  ),
  [...filters, 'channelStatus'],
);
route(
  'post',
  '/notifications/{id}/retry',
  admin,
  'Reintentar un canal',
  object({ version: number.positive(), reviewed: z.literal(true).optional() }),
  object({ id, status: z.literal('QUEUED') }),
);
const channel = z.enum(['EMAIL', 'WHATSAPP']);
const channelSettings = object({ channel, paused: z.boolean(), failNext: z.boolean() });
route(
  'get',
  '/notification-channels',
  admin,
  'Consultar canales simulados',
  null,
  z.array(channelSettings),
);
route(
  'post',
  '/notification-channels',
  admin,
  'Configurar canal simulado',
  channelSettings,
  object({ channel }),
);
route(
  'get',
  '/me/notifications',
  owner,
  'Consultar mis avisos simulados',
  null,
  page(object({ id, channel, result: text, packageId: id, createdAt: date })),
  ['page'],
);
const spec = {
  openapi: '3.1.0',
  info: { title: 'Paquetería EDEM', version: '1.0.0' },
  servers: [{ url: '/api/v1' }],
  security: [{ bearer: [] }],
  components: {
    securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
    schemas: { Error: schema(object({ error: object({ code: text, message: text }) })) },
  },
  paths,
};
writeFileSync('openapi.json', JSON.stringify(spec, null, 2) + '\n');
