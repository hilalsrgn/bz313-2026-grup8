import { useApi } from '../api';
import { ErrorBox, Spinner, cx } from './ui';

/** "# başlık", "## alt başlık", "- madde" ve paragraflardan oluşan metni gösterir (HTML yorumlanmaz) */
export function PlainDoc({ text }) {
  const blocks = text.replace(/\r/g, '').split(/\n{2,}|\n(?=#)/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="space-y-3 text-sm leading-relaxed text-slate-700">
      {blocks.map((b, i) => {
        if (b.startsWith('## ')) return <h3 key={i} className="pt-2 text-base font-semibold text-slate-900">{b.slice(3)}</h3>;
        if (b.startsWith('# ')) return <h2 key={i} className="text-lg font-semibold text-slate-900">{b.slice(2)}</h2>;
        const lines = b.split('\n');
        if (lines.every((l) => l.startsWith('- '))) {
          return (
            <ul key={i} className="list-disc space-y-1 pl-5">
              {lines.map((l, j) => <li key={j}>{l.slice(2)}</li>)}
            </ul>
          );
        }
        return <p key={i} className="whitespace-pre-line">{b}</p>;
      })}
    </div>
  );
}

export const useKvkk = () => useApi('/auth/kvkk');

/** Aydınlatma metni + "okudum" kutusu (kayıt ve ilk giriş ekranı) */
export function KvkkAck({ kvkk, checked, onChange, className }) {
  if (kvkk.loading) return <Spinner />;
  if (kvkk.error) return <ErrorBox error={kvkk.error} />;
  return (
    <div className={className}>
      <div className="max-h-56 overflow-y-auto rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200" tabIndex={0} role="region" aria-label="KVKK Aydınlatma Metni">
        <PlainDoc text={kvkk.data.text} />
      </div>
      <label className={cx('mt-3 flex items-start gap-2 text-sm text-slate-700')}>
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} required className="mt-0.5 size-4 shrink-0 accent-sky-700" />
        <span>KVKK Aydınlatma Metni’ni okudum, kişisel verilerimin işlenmesi hakkında bilgilendirildim.</span>
      </label>
    </div>
  );
}
