import { useState } from 'react';
import { Badge, Icon, Modal, Pager, date, useAction, useLoad, type Page } from './ui';
type Notice = {
  id: string;
  status: string;
  channel: string;
  attempts: number;
  result: string | null;
  lastError: string | null;
  createdAt: string;
  packageId: string;
  recipientName: string;
  parcel: { held: boolean; version: number };
};
type ChannelSetting = { channel: string; paused: boolean; failNext: boolean };
function ChannelSettings() {
  const { data, placeholder, retry } = useLoad<ChannelSetting[]>('/notification-channels', 0, 3000);
  const { run, busy, error } = useAction();
  return (
    <section className="panel">
      <h2>Canales simulados</h2>
      {!data
        ? placeholder
        : data.map((item) => (
            <div className="row" key={item.channel}>
              <strong>{item.channel === 'EMAIL' ? 'Correo' : 'WhatsApp'}</strong>
              <button
                className="secondary"
                disabled={busy}
                onClick={() =>
                  run(async (send) => {
                    await send('/notification-channels', { ...item, paused: !item.paused });
                    retry();
                  })
                }
              >
                {item.paused ? 'Reanudar' : 'Pausar'}
              </button>
              <button
                className="secondary"
                disabled={busy}
                onClick={() =>
                  run(async (send) => {
                    await send('/notification-channels', { ...item, failNext: !item.failNext });
                    retry();
                  })
                }
              >
                {item.failNext ? 'Cancelar fallo programado' : 'Simular el próximo fallo'}
              </button>
            </div>
          ))}
      {error}
    </section>
  );
}
export function Notifications() {
  const [filter, set] = useState(''),
    [page, go] = useState(1),
    [active, open] = useState<Notice>(),
    [done, info] = useState('');
  const { data, placeholder, retry } = useLoad<Page<Notice>>(
    '/notifications?page=' + page + (filter ? '&channelStatus=' + filter : ''),
    0,
    3000,
  );
  const { run, error, busy, reset } = useAction();
  return (
    <>
      <div className="heading">
        <span className="eyebrow">Administración</span>
        <h1>Avisos e incidencias</h1>
        <p>Correo y WhatsApp simulados. Cada envío se gestiona por separado.</p>
      </div>
      <ChannelSettings />
      <section className="panel">
        <div className="line">
          <h2>Buzón de prueba</h2>
          <select
            aria-label="Filtrar avisos"
            value={filter}
            onChange={(e) => {
              set(e.target.value);
              go(1);
            }}
          >
            <option value="">Todos los avisos</option>
            <option value="FAILED">Fallidos</option>
            <option value="SENT">Enviados</option>
            <option value="MISSING">Sin contacto</option>
            <option value="SENDING">Por comprobar</option>
          </select>
        </div>
        {done && <p role="status">{done}</p>}
        {!data ? (
          placeholder
        ) : !data.items.length ? (
          <p>No hay avisos para este filtro.</p>
        ) : (
          data.items.map((n) => {
            const email = n.channel === 'EMAIL',
              channel = email ? 'correo' : 'WhatsApp';
            return (
              <div key={n.id} className="row notice">
                <div className="tile">
                  <Icon i={email ? 'mail' : 'phone'} />
                </div>
                <div className="grow">
                  <strong>
                    {n.status === 'FAILED'
                      ? 'Falló el aviso por ' + channel
                      : n.status === 'MISSING'
                        ? 'Falta el contacto de ' + channel
                        : email
                          ? 'Correo institucional'
                          : 'WhatsApp'}
                  </strong>
                  <small>
                    {n.recipientName} · {date(n.createdAt)} · {n.attempts}{' '}
                    {n.attempts === 1 ? 'intento' : 'intentos'}
                  </small>
                  {n.status === 'SENT' && <small>{n.result?.split('/recogida/')[0]}</small>}
                  {n.lastError && <small>{n.lastError}</small>}
                  {n.status === 'SENDING' && (
                    <small>Aviso pendiente de revisar de una versión anterior.</small>
                  )}
                </div>
                <Badge value={n.status} />
                {n.status === 'SENT' ? (
                  <a
                    className="link"
                    href={n.result?.slice(n.result.indexOf('/recogida/'))}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Abrir enlace <Icon i="arrow" />
                  </a>
                ) : (
                  ['FAILED', 'MISSING', 'SENDING'].includes(n.status) && (
                    <button
                      className="secondary"
                      disabled={n.parcel.held}
                      onClick={() => {
                        reset();
                        open(n);
                      }}
                    >
                      {n.parcel.held
                        ? 'En retención'
                        : n.status === 'SENDING'
                          ? 'Revisar'
                          : 'Reintentar'}
                    </button>
                  )
                )}
              </div>
            );
          })
        )}
        <Pager page={page} set={go} more={!!data?.more} />
      </section>
      <p className="foot">
        Pendiente con EDEM · Organización física del almacén, archivo y plazos de conservación.
      </p>
      {active && (
        <Modal
          title={active.status === 'SENDING' ? 'Revisar aviso simulado' : 'Reintentar aviso'}
          close={() => open(undefined)}
        >
          <p>
            Solo se repetirá el envío por {active.channel === 'EMAIL' ? 'correo' : 'WhatsApp'} para{' '}
            {active.recipientName}.
          </p>
          {active.status === 'SENDING' && (
            <p>Comprueba el buzón antes de volver a poner el aviso en cola.</p>
          )}
          {error}
          <button
            disabled={busy}
            onClick={() =>
              run(async (send) => {
                await send('/notifications/' + active.id + '/retry', {
                  version: active.parcel.version,
                  ...(active.status === 'SENDING' ? { reviewed: true } : {}),
                });
                open(undefined);
                info('Reintento programado.');
                retry();
              })
            }
          >
            Confirmar reintento
          </button>
        </Modal>
      )}
    </>
  );
}
