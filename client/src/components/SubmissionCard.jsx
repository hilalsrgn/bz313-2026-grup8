import { useState } from 'react';
import { fileUrl } from '../api';
import { Card, Modal, StatusBadge, cx, fmtDate } from './ui';

/** Teslim kartı: küçük resim, durum, geri bildirim. Tıklayınca büyük fotoğraf (işaretli/orijinal). */
export default function SubmissionCard({ s, title, children }) {
  const [open, setOpen] = useState(false);
  const [showMarkup, setShowMarkup] = useState(true);
  return (
    <Card className="flex gap-3">
      <button onClick={() => setOpen(true)} className="shrink-0" aria-label={`Fotoğrafı büyüt: ${title}`}>
        <img src={fileUrl(s.thumb)} alt="" className="size-20 rounded-lg object-cover ring-1 ring-slate-200" loading="lazy" />
      </button>
      <div className="min-w-0 flex-1 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">{title}</span>
          <StatusBadge status={s.status} />
        </div>
        <div className="text-xs text-slate-500">
          Gönderim: {fmtDate(s.created_at)}
          {s.reviewed_at && <> · Kontrol: {fmtDate(s.reviewed_at)}</>}
        </div>
        {s.note && <p className="mt-1 text-slate-600">Not: {s.note}</p>}
        {s.feedback && (
          <p className={cx('mt-1 rounded-md px-2 py-1', s.status === 'rejected' ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800')}>
            Öğretim elemanı: {s.feedback}
          </p>
        )}
        {children}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={title} wide>
        {s.markup && (
          <div className="mb-3 flex gap-2 text-sm">
            <button onClick={() => setShowMarkup(true)} className={cx('rounded-lg px-3 py-1', showMarkup ? 'bg-sky-700 text-white' : 'bg-slate-100')}>
              İşaretli
            </button>
            <button onClick={() => setShowMarkup(false)} className={cx('rounded-lg px-3 py-1', !showMarkup ? 'bg-sky-700 text-white' : 'bg-slate-100')}>
              Orijinal
            </button>
          </div>
        )}
        <img src={fileUrl(s.markup && showMarkup ? s.markup : s.photo)} alt="" className="mx-auto max-h-[75dvh] rounded-lg" />
      </Modal>
    </Card>
  );
}
