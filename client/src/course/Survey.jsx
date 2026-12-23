import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, ClipboardCheck, Copy, Download, Lock, Plus, Trash2 } from 'lucide-react';
import { api, useApi } from '../api';
import { createGoogleForm, loadGoogle } from '../google';
import { Badge, Button, Card, ErrorBox, Field, Input, Modal, Select, Textarea, cx, fmtDate } from '../components/ui';

export const SCALE = ['Kesinlikle katılmıyorum', 'Katılmıyorum', 'Kararsızım', 'Katılıyorum', 'Kesinlikle katılıyorum'];
const TYPE_LABEL = { rating: 'Puan (1–5)', choice: 'Çoktan seçmeli', text: 'Açık uçlu' };

const TEMPLATES = {
  ders: {
    title: 'Ders Değerlendirme Anketi',
    description: 'Dersin işlenişini değerlendirmeniz için hazırlanmıştır. Yanıtlarınız öğretim elemanına isimsiz ve toplu olarak iletilir.',
    questions: [
      'Dersin amaç ve kazanımları dönem başında açıkça belirtildi.',
      'Ders içeriği planlandığı şekilde işlendi.',
      'Öğretim elemanı konuları anlaşılır biçimde anlattı.',
      'Uygulamalı görevler (task kartları) mesleki becerilerimi geliştirdi.',
      'Uygulamalarda yeterli ekipman, takım ve malzeme sağlandı.',
      'İş sağlığı ve güvenliği kurallarına uygulamalarda yeterince önem verildi.',
      'Görev teslimlerime zamanında ve yol gösterici geri bildirim aldım.',
      'Öğretim elemanı ders saatleri dışında da ulaşılabilirdi.',
      'Ölçme ve değerlendirme yöntemleri adil ve açıktı.',
      'Genel olarak bu dersten memnunum.',
    ].map((text) => ({ text, type: 'rating', required: true }))
      .concat([{ text: 'Dersin geliştirilmesi için önerileriniz', type: 'text', required: false }]),
  },
  uygulama: {
    title: 'Uygulama (Hangar) Değerlendirmesi',
    description: 'Bu haftaki pratik uygulamayı değerlendiriniz.',
    questions: [
      { text: 'Uygulama öncesi verilen bilgilendirme yeterliydi.', type: 'rating', required: true },
      { text: 'Görev kartındaki adımlar açık ve uygulanabilirdi.', type: 'rating', required: true },
      { text: 'Uygulama süresi yeterliydi.', type: 'rating', required: true },
      { text: 'Eğitmen desteği yeterliydi.', type: 'rating', required: true },
      { text: 'Uygulamada en çok zorlandığınız kısım hangisiydi?', type: 'choice', options: ['Hazırlık', 'Söküm', 'Muayene', 'Takma / test', 'Zorlanmadım'], required: false },
      { text: 'Eklemek istedikleriniz', type: 'text', required: false },
    ],
  },
};

const blank = () => ({ text: '', type: 'rating', required: true, options: ['', ''] });

/** Öğretim elemanının değerlendirme anketi hazırlama ekranı */
export function SurveyBuilder({ course, onClose, onCreated, onLinkForm }) {
  const clientId = useApi('/config').data?.googleClientId;
  const [where, setWhere] = useState('app'); // app | google
  useEffect(() => {
    if (where === 'google' && clientId) loadGoogle().catch(setError);
  }, [where, clientId]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [questions, setQuestions] = useState([blank()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const setQ = (i, patch) => setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const move = (i, d) =>
    setQuestions((qs) => {
      const a = [...qs];
      const j = i + d;
      if (j < 0 || j >= a.length) return a;
      [a[i], a[j]] = [a[j], a[i]];
      return a;
    });
  const applyTemplate = (key) => {
    const t = TEMPLATES[key];
    if (questions.some((q) => q.text.trim()) && !confirm('Mevcut sorular şablonla değiştirilsin mi?')) return;
    setTitle(t.title);
    setDescription(t.description);
    setQuestions(t.questions.map((q) => ({ options: ['', ''], ...q })));
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const head = { title, description, dueAt: dueAt ? new Date(dueAt).toISOString() : null };
      const qs = questions.map((q) => ({
        text: q.text,
        type: q.type,
        required: q.required,
        options: q.type === 'choice' ? q.options.map((o) => o.trim()).filter(Boolean) : undefined,
      }));
      const body = where === 'google'
        ? { kind: 'gform', ...head, ...(await createGoogleForm(clientId, { title, description, questions: qs })) }
        : { kind: 'survey', ...head, questions: qs };
      await api(`/courses/${course.id}/polls`, { method: 'POST', body });
      onCreated();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Değerlendirme anketi oluştur" wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-sky-50 p-3 text-sm">
          <span className="font-medium text-sky-900">Hazır şablon:</span>
          <Button size="sm" variant="secondary" onClick={() => applyTemplate('ders')}>
            <Copy className="size-4" /> Ders değerlendirme
          </Button>
          <Button size="sm" variant="secondary" onClick={() => applyTemplate('uygulama')}>
            <Copy className="size-4" /> Uygulama değerlendirme
          </Button>
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-slate-700">Anket nerede yanıtlansın?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {[['app', 'Uygulama içinde', 'Sonuçlar burada, isimsiz ve toplu görünür.'], ['google', 'Google Forms', 'Form Google hesabında oluşur ve bu derste paylaşılır.']].map(([k, label, hint]) => (
              <label key={k} className={cx('flex cursor-pointer items-start gap-2 rounded-lg p-3 text-sm ring-1', where === k ? 'bg-sky-50 ring-sky-400' : 'ring-slate-200')}>
                <input type="radio" name="where" checked={where === k} onChange={() => setWhere(k)} className="mt-0.5 accent-sky-700" />
                <span><b className="font-medium">{label}</b><span className="block text-xs text-slate-500">{hint}</span></span>
              </label>
            ))}
          </div>
          {where === 'google' && !clientId && (
            <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
              Buradan Google Forms oluşturmak için yöneticinin <b>Yönetim → Ayarlar</b>’dan Google bağlantısını bir kez kurması gerekir.
              O zamana kadar formu Google’da hazırlayıp{' '}
              <button type="button" onClick={onLinkForm} className="font-medium underline">bağlantısını paylaşabilirsin</button>.
            </p>
          )}
        </fieldset>
        <Field label="Anket başlığı">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} placeholder="Ders Değerlendirme Anketi" />
        </Field>
        <Field label="Açıklama (isteğe bağlı)">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={2} />
        </Field>
        <Field label="Son yanıt tarihi (isteğe bağlı)" hint="Bu tarihten sonra yanıt alınmaz.">
          <Input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
        </Field>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700">Sorular ({questions.length})</span>
            <span className="text-xs text-slate-500">Puan soruları 1 (kesinlikle katılmıyorum) – 5 (kesinlikle katılıyorum)</span>
          </div>
          {questions.map((q, i) => (
            <div key={i} className="rounded-xl p-3 ring-1 ring-slate-200">
              <div className="mb-2 flex items-start gap-2">
                <span className="mt-2 w-6 shrink-0 text-sm font-semibold text-slate-500">{i + 1}.</span>
                <Input value={q.text} onChange={(e) => setQ(i, { text: e.target.value })} placeholder="Soru / ifade" required maxLength={300} />
              </div>
              <div className="ml-8 flex flex-wrap items-center gap-2">
                <Select aria-label={`${i + 1}. sorunun türü`} value={q.type} onChange={(e) => setQ(i, { type: e.target.value })} className="w-auto py-1 text-xs">
                  {Object.entries(TYPE_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
                <label className="flex items-center gap-1.5 text-xs text-slate-600">
                  <input type="checkbox" checked={q.required} onChange={(e) => setQ(i, { required: e.target.checked })} /> Zorunlu
                </label>
                <div className="ml-auto flex gap-1">
                  <IconBtn onClick={() => move(i, -1)} disabled={i === 0} label="Yukarı" icon={ArrowUp} />
                  <IconBtn onClick={() => move(i, 1)} disabled={i === questions.length - 1} label="Aşağı" icon={ArrowDown} />
                  <IconBtn onClick={() => setQuestions((qs) => qs.filter((_, j) => j !== i))} disabled={questions.length === 1} label="Sil" icon={Trash2} danger />
                </div>
              </div>
              {q.type === 'choice' && (
                <div className="ml-8 mt-2 space-y-1.5">
                  {q.options.map((o, j) => (
                    <div key={j} className="flex gap-2">
                      <Input
                        value={o}
                        onChange={(e) => setQ(i, { options: q.options.map((x, k) => (k === j ? e.target.value : x)) })}
                        placeholder={`Seçenek ${j + 1}`}
                        className="py-1.5"
                        maxLength={200}
                      />
                      {q.options.length > 2 && (
                        <IconBtn onClick={() => setQ(i, { options: q.options.filter((_, k) => k !== j) })} label="Seçeneği sil" icon={Trash2} danger />
                      )}
                    </div>
                  ))}
                  {q.options.length < 10 && (
                    <Button size="sm" variant="ghost" onClick={() => setQ(i, { options: [...q.options, ''] })}>
                      <Plus className="size-4" /> Seçenek
                    </Button>
                  )}
                </div>
              )}
              {q.type === 'rating' && <ScalePreview />}
            </div>
          ))}
          {questions.length < 40 && (
            <Button variant="secondary" size="sm" onClick={() => setQuestions((qs) => [...qs, blank()])}>
              <Plus className="size-4" /> Soru ekle
            </Button>
          )}
        </div>
        <p className="text-xs text-slate-500">
          {where === 'google'
            ? 'Google kendi penceresinde izin ister. Yanıtları Google Forms’taki “Yanıtlar” sekmesinden görürsün.'
            : 'Yanıtlar isimsizdir: öğretim elemanı yalnızca soru bazında ortalama, dağılım ve isimsiz yorumları görür.'}
        </p>
        <ErrorBox error={error} />
        <Button type="submit" loading={busy} disabled={where === 'google' && !clientId} className="w-full">
          {where === 'google' ? 'Google Forms’ta oluştur ve paylaş' : 'Anketi yayınla'}
        </Button>
      </form>
    </Modal>
  );
}

const IconBtn = ({ onClick, disabled, label, icon: Icon, danger }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    title={label}
    className={cx('rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30', danger ? 'hover:text-red-600' : 'hover:text-slate-700')}
  >
    <Icon className="size-4" />
  </button>
);

const ScalePreview = () => (
  <div className="ml-8 mt-2 flex gap-1">
    {[1, 2, 3, 4, 5].map((n) => (
      <span key={n} className="grid size-7 place-items-center rounded-md bg-slate-100 text-xs text-slate-500">
        {n}
      </span>
    ))}
  </div>
);

/** 1–5 puan seçici (büyük dokunma alanları, telefon için) */
function RatingInput({ value, onChange, name }) {
  return (
    <div role="radiogroup" aria-label={name}>
      <div className="grid grid-cols-5 gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            title={SCALE[n - 1]}
            onClick={() => onChange(n)}
            className={cx(
              'rounded-lg py-2.5 text-base font-semibold ring-1 transition',
              value === n ? 'bg-sky-700 text-white ring-sky-700' : 'bg-white text-slate-700 ring-slate-300 hover:bg-sky-50',
            )}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-slate-500">
        <span>{SCALE[0]}</span>
        <span>{SCALE[4]}</span>
      </div>
      {value && <div className="mt-0.5 text-center text-xs font-medium text-sky-800">{SCALE[value - 1]}</div>}
    </div>
  );
}

export function SurveyCard({ poll, isTeacher, enrolled, onChange }) {
  const [filling, setFilling] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [busy, setBusy] = useState(false);

  const close = async () => {
    if (!confirm('Anket kapatılsın mı? Bundan sonra yanıt alınmaz.')) return;
    setBusy(true);
    await api(`/polls/${poll.id}/close`, { method: 'POST' }).catch((e) => alert(e.message));
    setBusy(false);
    onChange();
  };

  return (
    <Card className="ring-sky-200">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <ClipboardCheck className="size-4 text-sky-700" /> Değerlendirme anketi · {fmtDate(poll.created_at, true)}
        </span>
        {poll.closed ? (
          <Badge>
            <Lock className="size-3" /> Kapandı
          </Badge>
        ) : (
          <Badge tone="blue">Açık{poll.due_at && ` · son: ${fmtDate(poll.due_at)}`}</Badge>
        )}
      </div>
      <h3 className="font-semibold">{poll.question}</h3>
      {poll.description && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{poll.description}</p>}
      <p className="mt-1 text-xs text-slate-500">
        {poll.questions.length} soru{isTeacher && ` · ${poll.responses}/${enrolled} öğrenci yanıtladı`}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {!isTeacher &&
          (poll.answered ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
              <CheckCircle2 className="size-4" /> Yanıtın alındı, teşekkürler
            </span>
          ) : poll.closed ? (
            <span className="text-sm text-slate-500">Bu anket yanıta kapandı.</span>
          ) : (
            <Button size="sm" onClick={() => setFilling(true)}>
              Anketi yanıtla
            </Button>
          ))}
        {isTeacher && (
          <>
            <Button size="sm" variant="secondary" onClick={() => setShowResults((v) => !v)}>
              {showResults ? 'Sonuçları gizle' : 'Sonuçları gör'}
            </Button>
            <a href={`/api/polls/${poll.id}/results.csv`}>
              <Button size="sm" variant="secondary">
                <Download className="size-4" /> Excel (CSV)
              </Button>
            </a>
            {!poll.closed && (
              <Button size="sm" variant="secondary" loading={busy} onClick={close}>
                Anketi kapat
              </Button>
            )}
          </>
        )}
      </div>

      {isTeacher && showResults && <SurveyResults poll={poll} />}
      {filling && (
        <SurveyForm
          poll={poll}
          onClose={() => setFilling(false)}
          onDone={() => {
            setFilling(false);
            onChange();
          }}
        />
      )}
    </Card>
  );
}

function SurveyResults({ poll }) {
  const ratings = poll.questions.filter((q) => q.type === 'rating' && q.result.avg != null);
  const overall = ratings.length ? ratings.reduce((a, q) => a + q.result.avg, 0) / ratings.length : null;
  return (
    <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
      {overall != null && (
        <div className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">
          Genel ortalama (puan soruları): <b className="text-lg tabular-nums">{overall.toFixed(2)}</b> / 5
        </div>
      )}
      {poll.responses === 0 && <p className="text-sm text-slate-500">Henüz yanıt yok.</p>}
      {poll.questions.map((q, i) => (
        <div key={q.id} className="text-sm">
          <div className="mb-1.5 flex justify-between gap-3">
            <span className="font-medium">
              {i + 1}. {q.text}
            </span>
            {q.type === 'rating' && (
              <span className="shrink-0 tabular-nums">
                <b className={cx(q.result.avg >= 4 ? 'text-emerald-700' : q.result.avg >= 3 ? 'text-amber-700' : q.result.avg ? 'text-red-700' : '')}>
                  {q.result.avg?.toFixed(2) ?? '–'}
                </b>
                <span className="text-xs text-slate-500"> / 5 · {q.result.count} yanıt</span>
              </span>
            )}
          </div>
          {q.type === 'rating' && (
            <div className="space-y-0.5">
              {[5, 4, 3, 2, 1].map((n) => {
                const c = q.result.dist[n - 1];
                const pct = q.result.count ? Math.round((c / q.result.count) * 100) : 0;
                return (
                  <div key={n} className="flex items-center gap-2 text-xs">
                    <span className="w-3 text-right tabular-nums text-slate-500">{n}</span>
                    <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100">
                      <div className="h-full bg-sky-600" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-16 tabular-nums text-slate-500">
                      %{pct} ({c})
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          {q.type === 'choice' &&
            q.options.map((o, j) => {
              const c = q.result.counts[j];
              const pct = q.result.count ? Math.round((c / q.result.count) * 100) : 0;
              return (
                <div key={j} className="flex items-center gap-2 text-xs">
                  <span className="w-32 truncate text-slate-600">{o}</span>
                  <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100">
                    <div className="h-full bg-indigo-500" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="w-16 tabular-nums text-slate-500">
                    %{pct} ({c})
                  </span>
                </div>
              );
            })}
          {q.type === 'text' &&
            (q.result.texts.length ? (
              <ul className="max-h-48 space-y-1 overflow-y-auto">
                {q.result.texts.map((t, j) => (
                  <li key={j} className="rounded-md bg-slate-50 px-2 py-1 text-slate-700">
                    “{t}”
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">Yorum yok</p>
            ))}
        </div>
      ))}
    </div>
  );
}

function SurveyForm({ poll, onClose, onDone }) {
  const [answers, setAnswers] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (id, v) => setAnswers((a) => ({ ...a, [id]: v }));
  const missing = poll.questions.filter((q) => q.required && (answers[q.id] === undefined || answers[q.id] === '')).length;

  const submit = async (e) => {
    e.preventDefault();
    if (missing) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/polls/${poll.id}/respond`, { method: 'POST', body: { answers } });
      onDone();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={poll.question} wide>
      <form onSubmit={submit} className="space-y-5">
        {poll.description && <p className="whitespace-pre-wrap text-sm text-slate-600">{poll.description}</p>}
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Yanıtların isimsiz olarak değerlendirilir; öğretim elemanı yalnızca toplu sonuçları görür. Gönderdikten sonra değiştirilemez.
        </p>
        {poll.questions.map((q, i) => (
          <div key={q.id}>
            <div className="mb-2 text-sm font-medium">
              {i + 1}. {q.text} {q.required && <span className="text-red-600">*</span>}
            </div>
            {q.type === 'rating' && <RatingInput value={answers[q.id]} onChange={(v) => set(q.id, v)} name={q.text} />}
            {q.type === 'choice' && (
              <div className="space-y-1.5">
                {q.options.map((o, j) => (
                  <label
                    key={j}
                    className={cx('flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm ring-1', answers[q.id] === j ? 'bg-sky-50 ring-sky-400' : 'ring-slate-200')}
                  >
                    <input type="radio" name={`q-${q.id}`} checked={answers[q.id] === j} onChange={() => set(q.id, j)} className="accent-sky-700" />
                    {o}
                  </label>
                ))}
              </div>
            )}
            {q.type === 'text' && <Textarea value={answers[q.id] ?? ''} onChange={(e) => set(q.id, e.target.value)} maxLength={2000} rows={3} />}
          </div>
        ))}
        <ErrorBox error={error} />
        <Button type="submit" loading={busy} disabled={missing > 0} className="w-full" size="lg">
          {missing > 0 ? `${missing} zorunlu soru kaldı` : 'Yanıtları gönder'}
        </Button>
      </form>
    </Modal>
  );
}
