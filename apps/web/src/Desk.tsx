import { useState, type FormEvent } from 'react';
import {
  Badge,
  Fields,
  Icon,
  Modal,
  Pager,
  Reason,
  Verify,
  date,
  state,
  status,
  useAction,
  useLoad,
  type Page,
  type Parcel,
} from './ui';
import { Details } from './Details';

type Preview = Pick<Parcel, 'id' | 'version' | 'recipient' | 'sticker' | 'cycle'>;
function Operation({ update, supervisor }: { update: () => void; supervisor: boolean }) {
  const [pickup, toggle] = useState(false),
    [preview, set] = useState<Preview>(),
    [pin, code] = useState(''),
    [success, done] = useState(''),
    [fieldErrors, errors] = useState({ name: '', sticker: '', pin: '' });
  const { run, error, busy, reset } = useAction();
  function complete(message: string) {
    set(undefined);
    code('');
    done(message);
    update();
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const fields = {
      name:
        !pickup && !/^(?!.*\d)\S+\s+.+$/.test(values.name.trim())
          ? 'Escribe nombre y apellidos.'
          : '',
      sticker:
        !pickup && !/^[a-z]\d{3}$/i.test(values.sticker)
          ? 'Usa una letra y tres cifras, como A123.'
          : '',
      pin: pickup && pin.length !== 6 ? 'Introduce los seis dígitos.' : '',
    };
    errors(fields);
    const invalid = Object.entries(fields).find(([, v]) => v);
    if (invalid) {
      form.querySelector<HTMLInputElement>('[name=' + invalid[0] + ']')?.focus();
      return;
    }
    run(async (send) => {
      if (pickup) {
        set(await send<Preview>('/pickups/preview', { pin }));
        return;
      }
      const { status } = await send<Pick<Parcel, 'status'>>(
        supervisor ? '/folios' : '/packages',
        supervisor ? { ...values, verified: true } : values,
      );
      complete(
        supervisor
          ? 'Folio registrado con avisos en pausa.'
          : values.sticker.toUpperCase() +
              (status === 'RECEIVED'
                ? ' · Paquete registrado y asociado al destinatario.'
                : ' · Paquete registrado sin destinatario. Consulta el motivo en la ficha.'),
      );
      form.reset();
    });
  }
  return (
    <section className="panel operation">
      {supervisor ? (
        <h2>Conciliar folio</h2>
      ) : (
        <div className="tabs">
          {['Registrar paquete', 'Entregar paquete'].map((label, i) => (
            <button
              key={i}
              aria-pressed={pickup === !!i}
              disabled={busy}
              onClick={() => {
                reset();
                toggle(!!i);
                done('');
                errors({ pin: '', name: '', sticker: '' });
                code('');
              }}
            >
              <Icon i={i ? 'key' : 'plus'} />
              {label}
            </button>
          ))}
        </div>
      )}
      {success ? (
        <div className="success" role="status">
          <div className="stamp">
            <Icon i="check" />
          </div>
          <h2>{success}</h2>
          <button onClick={() => done('')}>
            {pickup
              ? 'Entregar otro paquete'
              : supervisor
                ? 'Otro folio'
                : 'Registrar otro paquete'}
          </button>
        </div>
      ) : (
        <form key={String(pickup)} onSubmit={submit} noValidate={!supervisor}>
          {pickup ? (
            <>
              <h2>Buscar por PIN</h2>
              <label>
                PIN de recogida
                <input
                  name="pin"
                  autoFocus
                  className="digits"
                  placeholder="000000"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => code(e.target.value.replace(/\D/g, ''))}
                  aria-invalid={!!fieldErrors.pin}
                />
                {fieldErrors.pin && <small role="alert">{fieldErrors.pin}</small>}
              </label>
              <p>El destinatario encontrará el PIN en su ficha.</p>
            </>
          ) : (
            <>
              {!supervisor && <h2>Nuevo paquete</h2>}
              <Fields folio={supervisor} errors={fieldErrors} />
              {supervisor ? (
                <>
                  <Reason />
                  <Verify />
                </>
              ) : (
                <small>Una letra y tres cifras. Puedes reutilizar la pegatina.</small>
              )}
            </>
          )}
          {!preview && error}
          <button disabled={busy}>
            {busy
              ? 'Procesando…'
              : pickup
                ? 'Consultar PIN'
                : supervisor
                  ? 'Registrar y retener'
                  : 'Guardar paquete'}{' '}
            <Icon i="arrow" />
          </button>
        </form>
      )}
      {preview && (
        <Modal
          title="Confirmar entrega"
          close={() => {
            set(undefined);
            reset();
          }}
        >
          <div className="check">
            <span className="tag">{preview.sticker}</span>
            <div>
              <h3>{preview.recipient?.name}</h3>
              {preview.recipient?.organization}
            </div>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async (send) => {
                await send('/packages/' + preview.id + '/pickup', {
                  version: preview.version,
                  cycle: preview.cycle,
                  sticker: preview.sticker,
                  pin,
                  verified: true,
                });
                complete('Entrega confirmada · ' + preview.sticker);
              });
            }}
          >
            <Verify />
            {error}
            <button disabled={busy}>
              <Icon i="check" />
              Confirmar entrega
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
export function Desk({ supervisor }: { supervisor: boolean }) {
  const [revision, bump] = useState(0),
    [filter, setFilter] = useState(supervisor ? 'HELD' : ''),
    [page, go] = useState(1),
    [sticker, setSticker] = useState(''),
    [day, setDay] = useState(''),
    [active, open] = useState<Parcel>(),
    [search, show] = useState(false),
    [notice, announce] = useState('');
  const params = new URLSearchParams({ page: String(page) });
  if (day) params.set('date', day);
  if (filter === 'HELD') params.set('held', 'true');
  else if (filter) params.set('status', filter);
  if (/^[A-Z]\d{3}$/.test(sticker)) params.set('sticker', sticker);
  const { data, placeholder, retry } = useLoad<Page<Parcel>>('/packages?' + params, revision, 3000);
  function update() {
    bump((n) => n + 1);
    go(1);
    open(undefined);
  }
  return (
    <>
      <div className="heading line">
        <div>
          <h1>{supervisor ? 'Supervisión' : 'Recepción'}</h1>
        </div>
        <div className="today">
          {new Date().toLocaleDateString('es-ES', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </div>
      </div>
      <div className="workspace">
        <Operation
          supervisor={supervisor}
          update={() => {
            update();
            setFilter(supervisor ? 'HELD' : '');
            setSticker('');
            setDay('');
            announce('');
          }}
        />
        <section className="panel list">
          <div className="line">
            <h2>{filter === 'HELD' ? 'Incidencias' : 'Paquetes'}</h2>
            <div className="tools">
              <button className="icon" aria-label="Actualizar paquetes" onClick={retry}>
                <Icon i="refresh" />
              </button>
              <button
                className="secondary"
                aria-expanded={search}
                onClick={() => {
                  show(!search);
                  go(1);
                  setSticker('');
                  setDay('');
                }}
              >
                <Icon i="filter" />
                Filtrar
              </button>
            </div>
          </div>
          <div className="filters">
            <select
              aria-label="Estado"
              value={filter}
              onChange={(e) => {
                go(1);
                setFilter(e.target.value);
              }}
            >
              <option value="">Todos los estados</option>
              {['PENDING_ASSOCIATION', 'RECEIVED', 'DELIVERED', 'HELD', 'VOIDED', 'RETURNED'].map(
                (s) => (
                  <option key={s} value={s}>
                    {status[s]}
                  </option>
                ),
              )}
            </select>
            {search && (
              <input
                type="date"
                aria-label="Fecha de alta (UTC)"
                value={day}
                onChange={(e) => {
                  go(1);
                  setDay(e.target.value);
                }}
              />
            )}
            {search && (
              <input
                autoFocus
                aria-label="Buscar pegatina"
                placeholder="Pegatina A123"
                maxLength={4}
                value={sticker}
                onChange={(e) => {
                  go(1);
                  setSticker(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                }}
              />
            )}
          </div>
          {sticker.length === 4 && !/^[A-Z]\d{3}$/.test(sticker) && (
            <small role="alert">Usa una letra y tres cifras.</small>
          )}
          {notice && <p role="status">{notice}</p>}
          {!data ? (
            placeholder
          ) : !data.items.length ? (
            <div className="empty">
              <Icon i="box" />
              <p>No hay paquetes para este filtro.</p>
            </div>
          ) : (
            data.items.map((p) => (
              <button
                key={p.id}
                className="row"
                onClick={() => {
                  open(p);
                  announce('');
                }}
              >
                <span className="tag">{p.sticker}</span>
                <div className="grow">
                  <strong>{p.recipient?.name ?? p.name}</strong>
                  <small>{p.incidents[0]?.reason ?? p.issue ?? date(p.createdAt)}</small>
                </div>
                <Badge value={state(p)} />
                <Icon i="next" />
              </button>
            ))
          )}
          <Pager page={page} set={go} more={!!data?.more} />
        </section>
      </div>
      {active && (
        <Details
          p={active}
          supervisor={supervisor}
          close={() => open(undefined)}
          finish={() => {
            announce('Ficha actualizada · ' + active.sticker);
            update();
          }}
        />
      )}
      <p className="foot">
        Pendiente con EDEM · Organización del almacén y política de archivo y retención.
      </p>
    </>
  );
}
