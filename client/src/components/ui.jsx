import { useEffect } from 'react';
import { Loader2, X } from 'lucide-react';

export const cx = (...a) => a.filter(Boolean).join(' ');

const BTN = {
  primary: 'bg-sky-700 text-white hover:bg-sky-800 shadow-sm',
  secondary: 'bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
  ghost: 'text-sky-700 hover:bg-sky-50',
};

export function Button({ variant = 'primary', size = 'md', className, loading, children, ...p }) {
  return (
    <button
      type="button"
      {...p}
      disabled={loading || p.disabled}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'px-3 py-1.5 text-sm' : size === 'lg' ? 'px-5 py-3 text-base' : 'px-4 py-2.5 text-sm',
        BTN[variant],
        className,
      )}
    >
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({ className, ...p }) {
  return <div className={cx('rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200', className)} {...p} />;
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

const INPUT =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20';
export const Input = ({ className, ...p }) => <input className={cx(INPUT, className)} {...p} />;
export const Textarea = ({ className, ...p }) => <textarea className={cx(INPUT, 'min-h-24', className)} {...p} />;
export const Select = ({ className, ...p }) => <select className={cx(INPUT, className)} {...p} />;

export const CLASS_YEARS = [0, 1, 2, 3, 4];
export const classLabel = (y) => (y === null || y === undefined ? '' : y === 0 ? 'Hazırlık' : `${y}. sınıf`);
export const ClassSelect = ({ value, onChange, ...p }) => (
  <Select value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...p}>
    <option value="">Sınıf seçin…</option>
    {CLASS_YEARS.map((y) => (
      <option key={y} value={y}>{classLabel(y)}</option>
    ))}
  </Select>
);

const TONES = {
  gray: 'bg-slate-100 text-slate-700',
  blue: 'bg-sky-100 text-sky-800',
  green: 'bg-emerald-100 text-emerald-800',
  amber: 'bg-amber-100 text-amber-800',
  red: 'bg-red-100 text-red-800',
};
export const Badge = ({ tone = 'gray', children, className }) => (
  <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', TONES[tone], className)}>{children}</span>
);

export const STATUS = {
  pending: { label: 'Kontrol bekliyor', tone: 'amber' },
  approved: { label: 'Onaylandı', tone: 'green' },
  rejected: { label: 'Reddedildi', tone: 'red' },
};
export const StatusBadge = ({ status }) =>
  status ? <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge> : <Badge>Teslim edilmedi</Badge>;

export const Spinner = ({ className }) => (
  <div className={cx('flex justify-center py-10 text-sky-700', className)}>
    <Loader2 className="size-7 animate-spin" />
  </div>
);

export const ErrorBox = ({ error, className }) =>
  error ? (
    <div className={cx('rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200', className)}>
      {error.message ?? String(error)}
    </div>
  ) : null;

export const Empty = ({ icon: Icon, title, children }) => (
  <div className="flex flex-col items-center rounded-xl border-2 border-dashed border-slate-200 px-4 py-10 text-center">
    {Icon && <Icon className="mb-2 size-8 text-slate-300" />}
    <p className="font-medium text-slate-600">{title}</p>
    {children && <p className="mt-1 text-sm text-slate-500">{children}</p>}
  </div>
);

export function Modal({ open, onClose, title, children, wide }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        className={cx(
          'max-h-[94dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl',
          wide ? 'sm:max-w-4xl' : 'sm:max-w-lg',
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Kapat" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function fmtDate(s, withYear = false) {
  if (!s) return '';
  return new Date(s).toLocaleString('tr-TR', {
    day: '2-digit',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    hour: '2-digit',
    minute: '2-digit',
  });
}
