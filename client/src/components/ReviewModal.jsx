import { useRef, useState } from 'react';
import { Check, Lock, X } from 'lucide-react';
import { api, fileUrl } from '../api';
import MarkupCanvas from './MarkupCanvas';
import { Button, ErrorBox, Field, Modal, Textarea, fmtDate } from './ui';

/** Öğretim elemanının teslimi onaylama / reddetme ekranı */
export default function ReviewModal({ submission: s, onClose, onDone }) {
  const markupRef = useRef(null);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  if (!s) return null;

  const decide = async (status) => {
    setBusy(status);
    setError(null);
    try {
      await api(`/submissions/${s.id}/review`, {
        method: 'POST',
        body: { status, feedback, markup: markupRef.current?.getDataUrl() ?? undefined },
      });
      onDone();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal open onClose={onClose} title={`${s.student_name} · ${s.task_title ?? 'Teslim'}`} wide>
      <div className="mb-3 text-sm text-slate-500">
        {s.student_no} · {fmtDate(s.created_at)}
        {s.note && <p className="mt-1 rounded-lg bg-slate-50 p-2 text-slate-700">“{s.note}”</p>}
      </div>
      <MarkupCanvas ref={markupRef} src={fileUrl(s.photo)} />
      <div className="mt-4">
        <Field label="Geri bildirim" hint="Reddederken zorunlu. Öğrenci bunu bildirim olarak görür.">
          <Textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Örn. Emniyet teli büküm yönü ters, tekrar uygula." />
        </Field>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
        <Lock className="size-3.5" /> Karar verildikten sonra kayıt ve fotoğraf arşivlenir; değiştirilemez ve silinemez.
      </p>
      <ErrorBox error={error} className="mt-3" />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button variant="danger" size="lg" loading={busy === 'rejected'} disabled={!!busy} onClick={() => decide('rejected')}>
          <X className="size-5" /> Reddet
        </Button>
        <Button variant="success" size="lg" loading={busy === 'approved'} disabled={!!busy} onClick={() => decide('approved')}>
          <Check className="size-5" /> Onayla
        </Button>
      </div>
    </Modal>
  );
}
