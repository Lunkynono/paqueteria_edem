import { useEffect, useRef, useState, type ReactNode } from 'react';
export type Actor = { name: string; id: string; role: 'OWNER' | 'RECEPTION' | 'SUPERVISOR' | 'ADMIN' };
export type Person = { name: string; id: string; organization: string };
export type Parcel = {
  id: string;
  name: string;
  status: string;
  sticker: string;
  issue: string | null;
  held: boolean;
  version: number;
  cycle: number;
  createdAt: string;
  recipient: Person | null;
  incidents: { id: string; reason: string }[];
  pins: { status: string }[];
  folio: string | null;
};
export type Page<T> = { items: T[]; more: boolean; page: number };
export const roles = {
  OWNER: 'Destinatario',
  RECEPTION: 'Recepción',
  SUPERVISOR: 'Supervisión',
  ADMIN: 'Administración',
};
export const date = (v: string) =>
  new Date(v).toLocaleString('es-ES', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
export const status: Record<string, string> = {
  PENDING_ASSOCIATION: 'Por asociar',
  RECEIVED: 'Por recoger',
  DELIVERED: 'Recogido',
  RETURNED: 'Devuelto',
  VOIDED: 'Anulado',
  SENT: 'Enviado',
  QUEUED: 'En cola',
  FAILED: 'Fallido',
  CANCELLED: 'Cancelado',
  SENDING: 'Por comprobar',
  MISSING: 'Sin contacto',
  HELD: 'Retenido',
  REVOKED: 'PIN revocado',
};
export const state = (p: Parcel) =>
  p.held ? 'HELD' : p.status === 'RECEIVED' && !p.pins.length ? 'REVOKED' : p.status;
export function Badge({ value }: { value: string }) {
  return <span className={'badge ' + value}>{status[value]}</span>;
}
const paths = {
  box: 'M12 2 2 7v10l10 5 10-5V7L12 2ZM2 7l10 5 10-5M12 12v10M7 4.5l10 5v4',
  plus: 'M12 4v16M4 12h16',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  next: 'm9 6 6 6-6 6',
  exit: 'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  check: 'm4 12 5 5L20 6',
  key: 'M14 13a6 6 0 1 0-3-3L2 19v3h4v-3h3v-3h2l3-3Zm3-6h.01',
  close: 'M6 6l12 12M18 6 6 18',
  mail: 'M2 5h20v14H2zM2 5l10 8L22 5',
  phone: 'M5 18a9 9 0 1 1 4 2l-6 2 2-4ZM8 9h8M8 13h5',
  refresh: 'M20 5v5h-5M4 19v-5h5m11-4a8 8 0 0 0-15-2m-1 6a8 8 0 0 0 15 2',
  filter: 'M3 7h6m4 0h8M3 17h12m4 0h2M9 5h4v4H9zM15 15h4v4h-4z',
  down: 'm6 9 6 6 6-6',
  user: 'M16 8a4 4 0 1 0-8 0 4 4 0 0 0 8 0ZM4 21a8 7 0 0 1 16 0',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
};
export function Icon({ i }: { i: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[i]} />
    </svg>
  );
}
export function Brand({ login = false }: { login?: boolean }) {
  return (
    <div className="brand">
      <img src="/edem.png" width="132" height="31" alt="EDEM" />
      <span>{login ? 'Escuela de Empresarios' : 'Paquetería'}</span>
    </div>
  );
}
export async function api<T>(
  url: string,
  body?: unknown,
  key = crypto.randomUUID() as string,
): Promise<T> {
  const token = sessionStorage.getItem('session');
  const res = await fetch('/api/v1' + url, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + token,
      'Idempotency-Key': key,
    },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw Error('Sin conexión. Consulta el estado antes de repetir la operación.');
  });
  const result = await res.json();
  if (!res.ok) {
    if (
      res.status === 401 &&
      token &&
      url !== '/auth/login' &&
      sessionStorage.getItem('session') === token
    ) {
      sessionStorage.removeItem('session');
      location.reload();
    }
    throw Error(result.error?.message ?? 'No se pudo completar la operación');
  }
  return result;
}
export function useLoad<T>(path: string, revision = 0, interval = 0) {
  const [state, set] = useState<{ data?: T; error?: string; route: string }>({ route: '' });
  const [n, bump] = useState(0);
  useEffect(() => {
    let live = true,
      timer: number;
    async function load() {
      try {
        const data = await api<T>(path);
        if (live) set({ data, route: path });
      } catch (e) {
        if (live) set({ error: (e as Error).message, route: path });
      }
      if (live && interval) timer = window.setTimeout(load, interval);
    }
    load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, revision, n, interval]);
  const retry = () => bump((n) => n + 1);
  const value = path === state.route ? state : undefined;
  return {
    data: value?.data,
    retry,
    placeholder: value?.error ? (
      <div className="error" role="alert">
        {value.error}{' '}
        <button className="link" onClick={retry}>
          Volver a consultar
        </button>
      </div>
    ) : (
      <p role="status">Cargando…</p>
    ),
  };
}
export function useAction() {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const key = useRef({ data: '', key: '' });
  async function run(fn: (send: <T>(path: string, data: unknown) => Promise<T>) => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn((path, data) => {
        const body = JSON.stringify([path, data]);
        if (body !== key.current.data) key.current = { data: body, key: crypto.randomUUID() };
        return api(path, data, key.current.key);
      });
      key.current = { data: '', key: '' };
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return {
    run,
    busy,
    reset: () => setError(''),
    error: error && (
      <div role="alert" className="error">
        {error}
      </div>
    ),
  };
}
export function Modal({
  close,
  children,
  title,
}: {
  close: () => void;
  children: ReactNode;
  title: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <div className="line">
        <h2>{title}</h2>
        <button className="icon" aria-label="Cerrar" onClick={close}>
          <Icon i="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Pager({ page, more, set }: { page: number; more: boolean; set: (n: number) => void }) {
  return (
    (more || page > 1) && (
      <div className="line pager">
        <button className="link" disabled={page === 1} onClick={() => set(page - 1)}>
          Anterior
        </button>
        {page}
        <button className="link" disabled={!more} onClick={() => set(page + 1)}>
          Siguiente
        </button>
      </div>
    )
  );
}
export function Verify() {
  return (
    <label className="verify">
      <input type="checkbox" required />
      He comprobado la identidad y el bulto en persona.
    </label>
  );
}
export function Fields({
  folio = false,
  errors,
}: {
  folio?: boolean;
  errors: { name: string; sticker: string };
}) {
  return (
    <>
      {folio && (
        <label>
          Folio único
          <input required name="folio" pattern="[A-Z0-9\-]{2,30}" placeholder="F-101" />
        </label>
      )}
      <label>
        Nombre completo
        <input
          name="name"
          required
          maxLength={120}
          placeholder="Ej. Lucía Torres"
          autoComplete="off"
          aria-invalid={!!errors.name}
        />
        {errors.name && <small role="alert">{errors.name}</small>}
      </label>
      <label>
        Pegatina
        <input
          name="sticker"
          className="sticker"
          required
          maxLength={4}
          autoComplete="off"
          placeholder="Ej. A123"
          aria-invalid={!!errors.sticker}
        />
        {errors.sticker && <small role="alert">{errors.sticker}</small>}
      </label>
    </>
  );
}
export function Reason() {
  return (
    <label>
      Motivo
      <input
        required
        minLength={4}
        maxLength={240}
        name="reason"
        placeholder="Explica el motivo sin incluir el PIN"
      />
    </label>
  );
}
