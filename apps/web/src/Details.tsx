import { useState } from 'react';
import {
  Badge,
  Modal,
  Pager,
  Reason,
  Verify,
  api,
  date,
  state,
  useAction,
  useLoad,
  type Page,
  type Parcel,
  type Person,
} from './ui';
const actions: Record<string, string> = {
  assist: 'Recogida asistida',
  hold: 'Abrir incidencia y retener',
  revoke: 'Revocar PIN',
  reissue: 'Reemitir PIN',
  release: 'Levantar retención',
  sticker: 'Cambiar pegatina',
  reassign: 'Reasignar destinatario',
  correct: 'Rectificar entrega y recuperar custodia',
  return: 'Registrar devolución',
  void: 'Anular alta',
};
export function Details({
  p,
  supervisor,
  close,
  finish,
}: {
  p: Parcel;
  supervisor: boolean;
  close: () => void;
  finish: () => void;
}) {
  const path = '/packages/' + p.id;
  const [action, choose] = useState(''),
    [page, go] = useState(1),
    [day, setDay] = useState(''),
    [q, set] = useState(p.name),
    [people, candidates] = useState<Person[]>(),
    [selected, select] = useState('');
  const { data, placeholder } = useLoad<
    Page<{ action: string; reason: string; actor: string; createdAt: string }>
  >(path + '/events?page=' + page + (day ? '&date=' + day : ''));
  const { error, busy, run, reset } = useAction();
  const pending = p.status === 'PENDING_ASSOCIATION',
    received = p.status === 'RECEIVED';
  const options: string[] = [];
  if (!p.held) {
    if (received) {
      if (supervisor) {
        if (p.pins.length) options.push('revoke');
        options.push('reissue');
      } else if (p.pins.length) options.push('assist');
    }
    if (pending || received || p.status === 'DELIVERED') options.push('hold');
  } else if (supervisor) {
    options.push('release');
    if (p.status === 'DELIVERED') options.push('correct');
    else options.push('reassign', 'sticker', 'return', 'void');
  }
  const reassigning = action === 'reassign';
  return (
    <Modal title={'Ficha · ' + p.sticker} close={close}>
      <div className="line">
        <h3>{p.recipient?.name ?? p.name}</h3>
        <Badge value={state(p)} />
      </div>
      <small>
        {p.recipient?.organization} · {date(p.createdAt)} · {p.id.slice(0, 8)}
      </small>
      {p.recipient && p.recipient.name !== p.name && <p>Nombre capturado · {p.name}</p>}
      {p.issue && <p className="warning">{p.issue}.</p>}
      {p.held && (
        <p className="warning">
          {p.incidents[0].reason}. Recogida y avisos en pausa hasta que lo resuelva supervisión.
        </p>
      )}
      {!action ? (
        <>
          <div className="choices">
            {options.map((a) => (
              <button
                key={a}
                className={a === 'release' ? '' : 'secondary'}
                onClick={() => choose(a)}
              >
                {actions[a]}
              </button>
            ))}
          </div>
          <h3>Historial</h3>
          <label>
            Fecha del evento (UTC)
            <input
              type="date"
              value={day}
              onChange={(e) => {
                go(1);
                setDay(e.target.value);
              }}
            />
          </label>
          {!data
            ? placeholder
            : data.items.map((e, i) => (
                <p key={i}>
                  {e.action}
                  {e.reason && ' · ' + e.reason}
                  <small>
                    {date(e.createdAt)} · {e.actor}
                  </small>
                </p>
              ))}
          <Pager page={page} set={go} more={!!data?.more} />
        </>
      ) : (
        <>
          <h3>{actions[action]}</h3>
          {reassigning && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  select('');
                  candidates(await api<Person[]>('/recipients/search', { name: q }));
                });
              }}
            >
              <label>
                Buscar en el directorio
                <input
                  required
                  minLength={2}
                  value={q}
                  onChange={(e) => {
                    set(e.target.value);
                    select('');
                    candidates(undefined);
                  }}
                />
              </label>
              <button className="secondary" disabled={busy}>
                Buscar personas
              </button>
            </form>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const inputs = Object.fromEntries(new FormData(e.currentTarget));
              run(async (send) => {
                const payload = { version: p.version, ...inputs };
                if (action === 'assist')
                  await send(path + '/pickup', {
                    ...payload,
                    assisted: true,
                    verified: true,
                    sticker: p.sticker,
                    cycle: p.cycle,
                  });
                else if (action === 'hold') await send(path + '/incidents', payload);
                else if (action === 'revoke' || action === 'reissue')
                  await send(path + '/pickup-pin/' + action, payload);
                else
                  await send('/incidents/' + p.incidents[0].id + '/resolve', {
                    ...payload,
                    action,
                    verified: true,
                    ...(reassigning ? { recipientId: selected } : {}),
                  });
                finish();
              });
            }}
          >
            {reassigning &&
              people &&
              (people.length ? (
                people.map((person) => (
                  <label key={person.id} className="verify">
                    <input
                      type="radio"
                      name="recipientId"
                      required
                      value={person.id}
                      checked={selected === person.id}
                      onChange={() => select(person.id)}
                    />
                    {person.name} · {person.organization}
                  </label>
                ))
              ) : (
                <p>No hay coincidencias. Revisa el nombre.</p>
              ))}
            {action === 'sticker' && (
              <label>
                Nueva pegatina
                <input name="sticker" required pattern="[A-Za-z][0-9]{3}" />
              </label>
            )}
            <Reason />
            {['revoke', 'reissue', 'reassign', 'return', 'void'].includes(action) && (
              <p>El PIN anterior dejará de funcionar.</p>
            )}
            {action !== 'hold' && <Verify />}
            {error}
            <button disabled={busy || (reassigning && !selected)}>
              Confirmar · {actions[action]}
            </button>
            <button
              type="button"
              className="link"
              onClick={() => {
                reset();
                choose('');
              }}
            >
              Cancelar
            </button>
          </form>
        </>
      )}
    </Modal>
  );
}
