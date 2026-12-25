import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  variant = 'secondary',
  busy = false,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; busy?: boolean }) {
  return (
    <button type="button" className={`btn btn-${variant}`} disabled={disabled || busy} aria-busy={busy} {...rest}>
      {busy ? <Spinner /> : null}
      {children}
    </button>
  );
}

export function Icon({ name, size = 16, className = '', ariaHidden = true }: { name: string; size?: number; className?: string; ariaHidden?: boolean }) {
  const icons: Record<string, string> = {
    play: '<path d="M8 5v14l11-7z" stroke="none" fill="currentColor" stroke-linecap="round" stroke-linejoin="round"/>',
    pause: '<path d="M6 4h3v16H6zM15 4h3v16h-3z" stroke="none" fill="currentColor" stroke-linecap="round" stroke-linejoin="round"/>',
    stop: '<path d="M5 5h14v14H5z" stroke="none" fill="currentColor" stroke-linecap="round" stroke-linejoin="round"/>',
    plus: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    minus: '<path d="M5 12h14" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    times: '<path d="M6 6l12 12M18 6l-12 12" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    undo: '<path d="M3 7v4a4 4 0 0 0 4 4h4" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><path d="M7 11l-4 4 4 4" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    redo: '<path d="M21 7v4a4 4 0 0 1-4 4h-4" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><path d="M17 11l4 4-4 4" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    scissors: '<path d="M14 4l-2 8h-2l-2-8M6 8h6M10 4v10M8 8l2 2M12 8l-2 2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    link: '<path d="M13 2L9 6l2 2 4-4M17 2l4 4-4 4-2-2M13 18l-4-4-2 2 4 4M17 18l-4-4 4-4 2 2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    unlink: '<path d="M13 2L9 6l2 2 4-4M17 2l4 4-4 4-2-2M13 18l-4-4-2 2 4 4M17 18l-4-4 4-4 2 2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    'trim-in': '<path d="M5 8h8M5 12h8M5 16h8M13 8h6M13 12h6M13 16h6" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    'trim-out': '<path d="M5 8h8M5 12h8M5 16h6M13 8h8M13 12h8M13 16h8" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    split: '<path d="M5 8h14M5 12h14M5 16h14" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    delete: '<path d="M19 7l-8 6 8 6M10 13H7V7h3zM16 13h-3V7h3z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    settings: '<path d="M12.1 17.3l-3-1.3c-.4-.2-.6-.6-.6-1.1 0-.5.2-1 .6-1.3l3-1.3c.4-.2.6-.6.6-1.1 0-.5-.2-1-.6-1.3l-3-1.3c-.4-.2-.6-.6-.6-1.1 0-.5.2-1 .6-1.3l3-1.3c.4-.2.6-.6.6-1.1 0-.5-.2-1-.6-1.3l3-1.3c.4-.2.6-.6.6-1.1 0-.5-.2-1-.6-1.3" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    audio: '<path d="M1 9l2 2c4 4 12.8 4 16.8 0l2-2M12 18l2-2M8 12l2-2M3 16l2-2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    video: '<path d="M21 12a9 9 0 0 1-9 9m9-9a9 9 0 0 0-9-9" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><polyline points="21 12 16 12 16 17 21 17" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><polyline points="3 12 8 12 8 7 3 7" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2" ry="2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><circle cx="8.5" cy="8.5" r="1.5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><polyline points="21 15 16 10 5 21" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 2h5a2 2 0 0 1 2 2z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    trash: '<polyline points="3 6 5 6 21 6" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><path d="M19 6v14c0 1 0 2-1 3H6c-1 0-1-2-1-3V6M10 11v6M14 11v6" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    check: '<path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    x: '<path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    more: '<path d="M12 6h.01M12 12h.01M12 18h.01M12 6h.01M12 12h.01M12 18h.01" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    zoomIn: '<circle cx="11" cy="11" r="8" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><path d="M21 21l-4.3-4.3M11 8v3M8 11h3" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    zoomOut: '<circle cx="11" cy="11" r="8" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><path d="M21 21l-4.3-4.3M8 11h3" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    playhead: '<path d="M8 4v16M8 4l3-3M8 20l3 3" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    snap: '<path d="M6 2l6 6M12 2l-6 6M6 22l6-6M12 22l-6-6" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    cloud: '<path d="M17.5 18.5c1.1-1.2 1.8-2.8 1.8-4.5 0-2.5-2-4.5-4.5-4.5S8 13 8 15.5c0 .7.1 1.4.3 2M18.1 18.1c-1.2-.5-2.4-1-3.7-1.4h-1.8c-1.3 0-2.4.5-3.3 1.4M4.6 12.2c-.5-1.3-.8-2.7-.8-4.2 0-2.5 2-4.5 4.5-4.5 1.8 0 3.3 1.1 4 2.8M16.4 7.5c-1.3-1-3-1.5-4.7-1.5S6.2 6.5 4.9 7.5M18.1 20c-.5-.8-.9-1.7-1.2-2.6" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    refresh: '<path d="M1 4v4a8 8 0 0 0 8 8h4M23 20v-4a8 8 0 0 0-8-8h-4" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    import: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    export: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M12 3v12M7 7l5 5 5-5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    menu3: '<path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    chevronUp: '<path d="M7 11l3-3 3 3" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    chevronDown: '<path d="M7 13l3 3 3-3" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    chevronLeft: '<path d="M11 7l-3 3-3-3" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    chevronRight: '<path d="M13 7l3-3-3-3" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    expand: '<path d="M21 21V15a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    collapse: '<path d="M21 3v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    wand: '<path d="M12 2l-2 8M2 12l8-2M12 2l-8 8M2 12l8-8M12 2l8 8M2 12l-8 8M12 22l-8-8M2 12l8-8M12 22l8-8M2 12l8 8M12 22l-8-8M12 2l-8 8M12 2l8 8" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1" fill="none"/>',
    magic: '<path d="M3 3l12 12M3 15l12-12M15 3l-3 9M9 15l3-9M12 12l-3-3 3-3 3 3-3 3z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    sparkles: '<path d="M17.5 18.5c1.1-1.2 1.8-2.8 1.8-4.5 0-2.5-2-4.5-4.5-4.5S8 13 8 15.5c0 .7.1 1.4.3 2M18.1 18.1c-1.2-.5-2.4-1-3.7-1.4h-1.8c-1.3 0-2.4.5-3.3 1.4M4.6 12.2c-.5-1.3-.8-2.7-.8-4.2 0-2.5 2-4.5 4.5-4.5 1.8 0 3.3 1.1 4 2.8M16.4 7.5c-1.3-1-3-1.5-4.7-1.5S6.2 6.5 4.9 7.5M18.1 20c-.5-.8-.9-1.7-1.2-2.6" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    mic: '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v2M12 13v2M9.5 13.5c0 .3.1.5.3.7M14.5 13.5c0 .3.1.5.3.7M9.5 10.5c0 .3.1.5.3.7M14.5 10.5c0 .3.1.5.3.7" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    send: '<path d="M6 4L12 12M6 12L18 6M18 6v6l-6 6" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    'eye-off': '<path d="M10.73 10.73c-.3-.3-.6-.7-.84-1.07-.24-.4-.4-.85-.49-1.32-.1-.5-.1-1-.1-1.5s0-1 .1-1.5c.09-.47.25-.92.49-1.32.24-.37.54-.77.84-1.07M13.27 13.27c.3.3.6.7.84 1.07.24.4.4.85.49 1.32.1.5.1 1 .1 1.5s0 1-.1 1.5c-.09.47-.25.92-.49 1.32-.24.37-.54.77-.84 1.07M3 3l18 18" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><path d="M7 11V7a5 5 0 0 1 10 0v4" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    unlock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><path d="M7 11V7a5 5 0 0 1 10 0v4M8 21h8" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    timer: '<path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zM12 18V8M12 8l2 2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    waveform: '<path d="M3 12s1 2 2 2 2-4 4-4 2 4 4-4 2 4 4-4 2 4 4-4 2 4 4-4" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    film: '<rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><path d="M12 2v20M2 12h20M7.5 4h-.01M7.5 16h-.01M16.5 4h-.01M16.5 16h-.01M4 7.5v-.01M16 7.5v-.01M4 16.5v-.01M16 16.5v-.01" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    layers: '<path d="M12 2l7 7-7 7-7-7 7-7zM12 12l7 7-7 7-7-7 7-7zM12 22l7 7-7 7-7-7 7-7z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    grid: '<path d="M3 7h18M3 13h18M3 19h18M7 3v18M13 3v18M19 3v18" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    target: '<circle cx="12" cy="12" r="10" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="6" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    alertCircle: '<circle cx="12" cy="12" r="10" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><path d="M12 16v4M12 8h.01" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    alertTriangle: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    info: '<path d="M12 16v-4M12 8h.01" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
    helpCircle: '<circle cx="12" cy="12" r="10" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17V19M12 15h.01" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none"/>',
  };
  const d = icons[name];
  if (!d) return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden={ariaHidden}
      dangerouslySetInnerHTML={{ __html: d }}
    />
  );
}

export function Tooltip({
  children,
  label,
  disabled = false,
}: {
  children: ReactNode;
  label: string;
  disabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = () => {
    if (disabled) return;
    timerRef.current = setTimeout(() => setVisible(true), 300);
  };
  const hide = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setVisible(false);
  };

  return (
    <span
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      style={{ display: 'inline-flex', position: 'relative' }}
    >
      {children}
      {visible && (
        <span
          className="tooltip"
          role="tooltip"
          style={{
            position: 'absolute',
            bottom: 'calc(100% + 6px)',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 50,
          }}
        >
          {label}
        </span>
      )}
    </span>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="spinner" role="status" aria-label={label ?? 'Loading'}>
      <span aria-hidden="true" />
    </span>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className={`field${error ? ' field-invalid' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint ? <p className="field-hint">{hint}</p> : null}
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export const TextInput = (props: InputHTMLAttributes<HTMLInputElement>) => <input className="input" {...props} />;
export const TextArea = (props: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className="input textarea" {...props} />;
export const Select = (props: SelectHTMLAttributes<HTMLSelectElement>) => <select className="input select" {...props} />;

export function Notice({ tone, children, action }: { tone: 'info' | 'warning' | 'error' | 'success'; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <div className="notice-body">{children}</div>
      {action ? <div className="notice-action">{action}</div> : null}
    </div>
  );
}

export function Badge({ tone = 'neutral', children, title }: { tone?: 'neutral' | 'accent' | 'warning' | 'danger' | 'success'; children: ReactNode; title?: string }) {
  return (
    <span className={`badge badge-${tone}`} title={title}>
      {children}
    </span>
  );
}

/** Clearly visible label for anything produced by a mock provider. */
export function MockBadge() {
  return (
    <Badge tone="warning" title="Produced by a mock provider for development. Not a real AI result.">
      Mock output
    </Badge>
  );
}

export function Modal({ title, children, onClose, footer }: { title: string; children: ReactNode; onClose: () => void; footer: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} className="modal" onCancel={(e) => (e.preventDefault(), onClose())} aria-labelledby="modal-title">
      <h2 id="modal-title">{title}</h2>
      <div className="modal-body">{children}</div>
      <div className="modal-footer">{footer}</div>
    </dialog>
  );
}

/** Editable list of short strings (e.g. "must include" items), entered one at a time. */
export function TagListInput({ id, value, onChange, disabled, placeholder }: { id: string; value: string[]; onChange: (v: string[]) => void; disabled?: boolean; placeholder?: string }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const item = draft.trim();
    if (item && !value.includes(item)) onChange([...value, item]);
    setDraft('');
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add();
    } else if (e.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  };
  return (
    <div className="tag-input">
      {value.map((item) => (
        <span key={item} className="tag">
          {item}
          {!disabled ? (
            <button type="button" aria-label={`Remove ${item}`} onClick={() => onChange(value.filter((v) => v !== item))}>
              ×
            </button>
          ) : null}
        </span>
      ))}
      {!disabled ? (
        <input id={id} className="tag-input-field" value={draft} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKeyDown} onBlur={add} />
      ) : null}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <h3>{title}</h3>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  );
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
