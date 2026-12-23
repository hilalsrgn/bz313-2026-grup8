import { useState } from 'react';
import { ExternalLink, FileText, Lock } from 'lucide-react';
import { api } from '../api';
import { Badge, Button, Card, ErrorBox, Field, Input, Modal, Textarea, fmtDate } from '../components/ui';

/** Google'da hazırlanmış formun bağlantısını derste paylaşma */
export function LinkGoogleForm({ course, onClose, onCreated }) {
  const [form, setForm] = useState({ formUrl: '', title: '', description: '', dueAt: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/courses/${course.id}/polls`, {
        method: 'POST',
        body: { ...form, kind: 'gform', dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : null },
      });
      onCreated();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Google Forms anketi paylaş">
      <form onSubmit={submit} className="space-y-4">
        <ol className="list-decimal space-y-1 rounded-lg bg-sky-50 p-3 pl-8 text-sm text-sky-950">
          <li>
            <a href="https://forms.new" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-sky-700 underline">
              Google Forms’ta yeni form aç <ExternalLink className="size-3.5" />
            </a>{' '}
            ya da hazır formunu aç.
          </li>
          <li>Sorularını ekle, sağ üstten <b>Yayınla</b>’ya bas ve yanıtlayabilecek kişileri <b>bağlantıya sahip olan herkes</b> yap.</li>
          <li>Bağlantıyı kopyalayıp buraya yapıştır.</li>
        </ol>
        <Field label="Google Forms bağlantısı">
          <Input type="url" value={form.formUrl} onChange={set('formUrl')} placeholder="https://forms.gle/…" required />
        </Field>
        <Field label="Anket başlığı">
          <Input value={form.title} onChange={set('title')} maxLength={200} required />
        </Field>
        <Field label="Açıklama (isteğe bağlı)">
          <Textarea value={form.description} onChange={set('description')} maxLength={2000} rows={2} />
        </Field>
        <Field label="Son tarih (isteğe bağlı)" hint="Bu tarihten sonra bağlantı öğrencilere gösterilmez.">
          <Input type="datetime-local" value={form.dueAt} onChange={set('dueAt')} />
        </Field>
        <ErrorBox error={error} />
        <Button type="submit" loading={busy} className="w-full">Öğrencilerle paylaş</Button>
      </form>
    </Modal>
  );
}

const linkCls = 'inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium';

export function GoogleFormCard({ poll, isTeacher, onChange }) {
  const [busy, setBusy] = useState(false);
  const close = async () => {
    if (!confirm('Anket öğrencilere kapatılsın mı? Google’daki form açık kalır; yanıt almayı oradan da durdurabilirsin.')) return;
    setBusy(true);
    await api(`/polls/${poll.id}/close`, { method: 'POST' }).catch((e) => alert(e.message));
    setBusy(false);
    onChange();
  };
  return (
    <Card className="ring-violet-200">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <FileText className="size-4 text-violet-700" /> Google Forms · {fmtDate(poll.created_at, true)}
        </span>
        {poll.closed ? <Badge><Lock className="size-3" /> Kapandı</Badge> : <Badge tone="blue">Açık{poll.due_at && ` · son: ${fmtDate(poll.due_at)}`}</Badge>}
      </div>
      <h3 className="font-semibold">{poll.question}</h3>
      {poll.description && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{poll.description}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {poll.formUrl ? (
          <a href={poll.formUrl} target="_blank" rel="noreferrer" className={`${linkCls} bg-sky-700 text-white hover:bg-sky-800`}>
            <ExternalLink className="size-4" /> {isTeacher ? 'Formu aç' : 'Google Forms’ta yanıtla'}
          </a>
        ) : (
          <span className="text-sm text-slate-500">Bu anket yanıta kapandı.</span>
        )}
        {isTeacher && poll.formEditUrl && (
          <a href={`${poll.formEditUrl}#responses`} target="_blank" rel="noreferrer" className={`${linkCls} bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50`}>
            Yanıtları gör
          </a>
        )}
        {isTeacher && !poll.closed && <Button size="sm" variant="secondary" loading={busy} onClick={close}>Anketi kapat</Button>}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {isTeacher
          ? poll.formEditUrl ? 'Yanıtlar formun sahibi olan Google hesabında görünür.' : 'Yanıtları Google Forms’ta, formun “Yanıtlar” sekmesinde görürsün.'
          : 'Yanıtların Google’a gider; form Google hesabınla giriş isteyebilir.'}
      </p>
    </Card>
  );
}
