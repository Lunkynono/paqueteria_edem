import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import {
  api,
  Badge,
  Brand,
  date,
  Icon,
  Pager,
  roles,
  useAction,
  useLoad,
  type Actor,
  type Page,
  type Parcel,
} from './ui';
import { Desk } from './Desk';
import { Notifications } from './Notifications';
import './style.css';

const parcelId = location.pathname.match(/^\/recogida\/([a-f0-9-]+)$/)?.[1];
function Login() {
  const { run, error, busy } = useAction();
  return (
    <>
      <header className="login-header">
        <div className="wrap line">
          <Brand login />
          <span className="demo">Demo</span>
        </div>
      </header>
      <main className="login">
        <section className="intro">
          <div>
            <h1>{parcelId ? 'Tu paquete en EDEM' : 'Paquetería'}</h1>
            <p>
              {parcelId
                ? 'Accede con tu cuenta para consultar la recogida.'
                : 'Registra, localiza y entrega cada paquete desde recepción.'}
            </p>
          </div>
        </section>
        <section className="access">
          <div>
            <span className="eyebrow">Acceso a paquetería</span>
            <h2>Iniciar sesión</h2>
            <p>Introduce el usuario de tu cuenta de paquetería.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const { id, password } = Object.fromEntries(new FormData(e.currentTarget));
                run(async () => {
                  const { token } = await api<{ token: string }>('/auth/login', { id, password });
                  sessionStorage.setItem('session', token);
                  location.reload();
                });
              }}
            >
              <label>
                Cuenta
                <input name="id" required maxLength={40} autoComplete="username" />
              </label>
              <label>
                Contraseña
                <input
                  name="password"
                  type="password"
                  placeholder="Introduce la contraseña"
                  required
                  autoComplete="current-password"
                />
              </label>
              {error}
              <button disabled={busy}>
                {busy ? 'Entrando…' : 'Entrar'} <Icon i="arrow" />
              </button>
            </form>
          </div>
        </section>
      </main>
    </>
  );
}
function Code({ id }: { id: string }) {
  const { data, placeholder } = useLoad<{ pin: string }>(
    '/me/packages/' + id + '/pickup-pin',
    0,
    8000,
  );
  return data ? (
    <>
      <div className="pin" aria-label="PIN de recogida">
        {data.pin}
      </div>
      <p>Enseña este PIN en recepción para recoger tu paquete.</p>
    </>
  ) : (
    placeholder
  );
}
function Inbox() {
  const [page, set] = useState(1);
  const { data, placeholder } = useLoad<
    Page<{ id: string; channel: string; packageId: string; createdAt: string }>
  >('/me/notifications?page=' + page, 0, 5000);
  return (
    <section>
      <h2>Avisos simulados</h2>
      {!data ? (
        placeholder
      ) : !data.items.length ? (
        <p>Todavía no hay avisos.</p>
      ) : (
        data.items.map((notice) => (
          <a className="row" key={notice.id} href={'/recogida/' + notice.packageId}>
            {notice.channel === 'EMAIL' ? 'Correo' : 'WhatsApp'} · {date(notice.createdAt)}
            <Icon i="next" />
          </a>
        ))
      )}
      <Pager page={page} set={set} more={!!data?.more} />
    </section>
  );
}
function Owner() {
  const [page, set] = useState(1);
  const { data, placeholder } = useLoad<Page<Parcel>>('/me/packages?page=' + page, 0, 5000);
  return (
    <section className="narrow">
      <h1>Mis paquetes</h1>
      <div className="panel">
        {!data ? (
          placeholder
        ) : !data.items.length ? (
          <p>No tienes paquetes.</p>
        ) : (
          data.items.map((p) => (
            <a key={p.id} className="row" href={'/recogida/' + p.id}>
              <Icon i="box" />
              <span className="grow">{date(p.createdAt)}</span>
              <Badge value={p.held ? 'HELD' : p.status} />
              <Icon i="next" />
            </a>
          ))
        )}
        <Pager page={page} set={set} more={!!data?.more} />
      </div>
      <Inbox />
    </section>
  );
}
function Ticket({ id }: { id: string }) {
  const { data: p, placeholder } = useLoad<Parcel>('/me/packages/' + id, 0, 4000);
  return (
    <section className="narrow">
      <div className="panel ticket">
        <div className="stamp">
          <Icon i={p?.status === 'DELIVERED' ? 'check' : 'box'} />
        </div>
        {!p ? (
          placeholder
        ) : p.held ? (
          <h1>Consulta en recepción</h1>
        ) : p.status === 'RECEIVED' ? (
          <>
            <h1>PIN de recogida</h1>
            <Code id={id} />
          </>
        ) : (
          <h1>{p.status === 'DELIVERED' ? 'Paquete recogido' : 'Recogida no disponible'}</h1>
        )}
      </div>
      <a className="back" href="/">
        Mis paquetes <Icon i="arrow" />
      </a>
    </section>
  );
}
function App() {
  const { data: user, placeholder } = useLoad<Actor>('/auth/session');
  if (!user) return <main>{placeholder}</main>;
  return (
    <>
      <header>
        <div className="wrap line">
          <Brand />
          <div className="account">
            <span className="demo">Demo</span>
            <span className="avatar">
              {user.name
                .split(' ')
                .map((s) => s[0])
                .join('')}
            </span>
            <div>
              <strong>{user.name}</strong>
              <small>{roles[user.role]}</small>
            </div>
            <button
              className="icon"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              onClick={async () => {
                try {
                  await api('/auth/logout', {});
                } finally {
                  sessionStorage.removeItem('session');
                  location.reload();
                }
              }}
            >
              <Icon i="exit" />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {user.role === 'OWNER' ? (
          parcelId ? (
            <Ticket id={parcelId} />
          ) : (
            <Owner />
          )
        ) : user.role === 'ADMIN' ? (
          <Notifications />
        ) : (
          <Desk supervisor={user.role === 'SUPERVISOR'} />
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById('root')!).render(
  sessionStorage.getItem('session') ? <App /> : <Login />,
);
