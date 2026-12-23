import { useRef, useState } from 'react';
import { CheckSquare, FileText, FileUp, Search, Square } from 'lucide-react';
import { api, fileUrl, useApi } from '../api';
import { Badge, Button, ErrorBox, Field, Input, Modal, Select, Textarea } from './ui';

const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

/** Görev ekleme (task yoksa) veya düzenleme (task varsa) */
export function TaskFormModal({ course, courses, task, open, onClose, onSaved }) {
  const [courseId, setCourseId] = useState(course?.id ?? '');
  const [toLibrary, setToLibrary] = useState(false);
  const [form, setForm] = useState(() => ({
    cardNo: task?.card_no ?? '',
    title: task?.title ?? '',
    description: task?.description ?? '',
    dueAt: toLocalInput(task?.due_at),
  }));
  const [pdf, setPdf] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { ...form, dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : null };
      const { task: saved } = task
        ? await api(`/tasks/${task.id}`, { method: 'PUT', body })
        : await api(`/courses/${courseId}/tasks`, { method: 'POST', body });
      if (pdf) {
        const fd = new FormData();
        fd.append('file', pdf);
        await api(`/tasks/${saved.id}/pdf`, { method: 'POST', form: fd });
      }
      if (toLibrary) {
        // Görev artık yayında; kütüphane adımı başarısız olursa formu açık tutup görevi ikinci kez eklettirme
        await api(`/tasks/${saved.id}/to-library`, { method: 'POST' }).catch((err) => alert(`Görev derse eklendi, ancak kütüphaneye eklenemedi: ${err.message}`));
      }
      if (!task) setForm({ cardNo: '', title: '', description: '', dueAt: '' });
      setPdf(null);
      onSaved(saved);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={task ? 'Görevi düzenle' : 'Manuel görev kartı ekle'}>
      <form onSubmit={submit} className="space-y-4">
        {courses && (
          <Field label="Ders">
            <Select value={courseId} onChange={(e) => setCourseId(e.target.value)} required>
              <option value="">Ders seçin…</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
        )}
        <div className="grid grid-cols-[7rem_1fr] gap-3">
          <Field label="Kart no">
            <Input value={form.cardNo} onChange={set('cardNo')} placeholder="TK-51" maxLength={20} />
          </Field>
          <Field label="Görev başlığı">
            <Input value={form.title} onChange={set('title')} placeholder="Emniyet teli uygulaması" required maxLength={150} />
          </Field>
        </div>
        <Field label="Açıklama / fotoğraf talimatı" hint="Öğrencinin fotoğrafta neyi göstermesi gerektiğini yaz.">
          <Textarea value={form.description} onChange={set('description')} rows={6} maxLength={4000} />
        </Field>
        <Field label="Son tarih (isteğe bağlı)">
          <Input type="datetime-local" value={form.dueAt} onChange={set('dueAt')} />
        </Field>
        <Field label={task?.pdf ? 'Görev kartı PDF’ini değiştir (isteğe bağlı)' : 'Görev kartı PDF’i (isteğe bağlı)'}>
          <Input type="file" accept="application/pdf,.pdf" onChange={(e) => setPdf(e.target.files?.[0] ?? null)} />
        </Field>
        {!task && (
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={toLibrary} onChange={(e) => setToLibrary(e.target.checked)} className="mt-0.5 size-4 accent-sky-700" />
            Görev kartı kütüphanesine de kaydet (diğer öğretim elemanları da derslerine ekleyebilir)
          </label>
        )}
        <ErrorBox error={error} />
        <Button type="submit" loading={busy} className="w-full">
          {task ? 'Kaydet' : 'Görevi yayınla'}
        </Button>
      </form>
    </Modal>
  );
}

const STATUS_TEXT = { added: ['Eklendi', 'green'], exists: ['Zaten vardı', 'gray'], invalid: ['PDF değil', 'red'] };

/** Yönetici: task kartı PDF'lerini site geneli görev kartı kütüphanesine yükler. Aynı kart numarası tekrar eklenmez. */
export function ImportTasksModal({ open, onClose, onDone }) {
  const inputRef = useRef(null);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const close = () => {
    setFiles([]);
    setResult(null);
    setError(null);
    onClose();
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      // Büyük klasörlerde tek istek çok uzun sürmesin diye 10'arlı gruplar halinde gönder
      const all = { added: 0, existing: 0, invalid: 0, results: [] };
      for (let i = 0; i < files.length; i += 10) {
        const fd = new FormData();
        files.slice(i, i + 10).forEach((f) => fd.append('files', f));
        const r = await api('/admin/task-cards/import', { method: 'POST', form: fd });
        all.added += r.added;
        all.existing += r.existing;
        all.invalid += r.invalid;
        all.results.push(...r.results);
        setResult({ ...all, progress: Math.min(i + 10, files.length) });
      }
      onDone?.();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title="Görev kartı kütüphanesine PDF yükle" wide>
      <p className="mb-3 text-sm text-slate-600">
        Task kartı PDF’lerini (ör. <b>TK-01 … TK-50</b>) seç. Her PDF’ten kart numarası, başlık, amaç, ATA, süre ve personel bilgisi
        okunur ve kart <b>kütüphaneye</b> eklenir. Öğretim elemanları kartları kütüphaneden seçerek kendi derslerine ekler; öğrenciler
        yalnızca derslerine eklenen görevleri görür. Kütüphanede aynı kart numarası varsa tekrar eklenmez.
      </p>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          setFiles(Array.from(e.target.files ?? []));
          setResult(null);
        }}
      />
      <button
        onClick={() => inputRef.current.click()}
        className="mb-3 flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-sky-300 bg-sky-50 py-8 text-sky-800 hover:bg-sky-100"
      >
        <FileUp className="size-8" />
        <span className="font-medium">{files.length ? `${files.length} PDF seçildi` : 'PDF dosyalarını seç (çoklu seçim)'}</span>
        <span className="text-xs text-sky-700">Klasördeki tüm dosyaları Ctrl+A ile seçebilirsin</span>
      </button>
      <ErrorBox error={error} className="mb-3" />
      {result && (
        <div className="mb-3 rounded-lg bg-slate-50 p-3 text-sm">
          <div className="mb-2 font-medium">
            {busy ? `İşleniyor… ${result.progress}/${files.length}` : 'Tamamlandı'} · {result.added} eklendi, {result.existing} zaten vardı
            {result.invalid > 0 && `, ${result.invalid} geçersiz`}
          </div>
          <div className="max-h-60 divide-y divide-slate-200 overflow-y-auto">
            {result.results.map((x, i) => (
              <div key={i} className="flex items-center gap-2 py-1">
                <span className="w-14 shrink-0 font-mono text-xs">{x.cardNo}</span>
                <span className="flex-1 truncate">{x.title ?? x.file}</span>
                <Badge tone={STATUS_TEXT[x.status][1]}>{STATUS_TEXT[x.status][0]}</Badge>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={close}>
          Kapat
        </Button>
        <Button onClick={submit} loading={busy} disabled={!files.length || (result && !busy && result.progress === files.length)}>
          İçe aktar
        </Button>
      </div>
    </Modal>
  );
}

/** Öğretim elemanı: kütüphaneden kart seçip kendi dersine görev olarak ekler */
export function LibraryPickerModal({ course, onClose, onDone }) {
  const { data, error, loading } = useApi(`/task-cards?courseId=${course.id}`);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState([]);
  const [dueAt, setDueAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const needle = q.trim().toLocaleLowerCase('tr-TR');
  const cards = (data?.cards ?? []).filter(
    (c) => !needle || `${c.card_no ?? ''} ${c.title}`.toLocaleLowerCase('tr-TR').includes(needle),
  );
  const selectable = cards.filter((c) => !c.in_course);
  const toggle = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const allSelected = selectable.length > 0 && selectable.every((c) => sel.includes(c.id));

  const submit = async () => {
    setBusy(true);
    setSaveError(null);
    try {
      const r = await api(`/courses/${course.id}/tasks/from-cards`, {
        method: 'POST',
        body: { cardIds: sel, dueAt: dueAt ? new Date(dueAt).toISOString() : null },
      });
      onDone(r);
    } catch (err) {
      setSaveError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={`Görev kartı kütüphanesi · ${course.name}`} wide>
      <p className="mb-3 text-sm text-slate-600">
        Dersine eklemek istediğin görev kartlarını seç. Eklenen görevleri sonradan dersine özel olarak düzenleyebilirsin;
        derse kayıtlı öğrenciler yalnızca senin eklediğin görevleri görür.
      </p>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kart ara (TK-22, emniyet teli…)" className="pl-9" />
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setSel(allSelected ? sel.filter((id) => !selectable.some((c) => c.id === id)) : [...new Set([...sel, ...selectable.map((c) => c.id)])])}
          disabled={!selectable.length}
        >
          {allSelected ? 'Seçimi kaldır' : 'Listelenenlerin tümünü seç'}
        </Button>
      </div>
      <ErrorBox error={error} />
      {loading ? (
        <p className="py-6 text-center text-sm text-slate-500">Yükleniyor…</p>
      ) : data?.cards.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">Kütüphane boş. Yönetici task kartı PDF’lerini yükleyince burada görünür.</p>
      ) : (
        <div className="mb-3 max-h-[45dvh] divide-y divide-slate-100 overflow-y-auto rounded-lg ring-1 ring-slate-200">
          {cards.map((c) => {
            const on = sel.includes(c.id);
            return (
              <div key={c.id} className={c.in_course ? 'flex items-center gap-3 bg-slate-50 px-3 py-2 opacity-60' : 'flex items-center gap-3 px-3 py-2'}>
                <button type="button" disabled={Boolean(c.in_course)} onClick={() => toggle(c.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  {on ? <CheckSquare className="size-5 shrink-0 text-sky-700" /> : <Square className="size-5 shrink-0 text-slate-300" />}
                  <span className="w-12 shrink-0 font-mono text-xs font-semibold text-sky-700">{c.card_no}</span>
                  <span className="truncate text-sm">{c.title}</span>
                </button>
                {c.in_course ? <Badge tone="green">Derste var</Badge> : null}
                {c.pdf && (
                  <a href={fileUrl(c.pdf)} target="_blank" rel="noreferrer" className="shrink-0 text-slate-400 hover:text-red-600" title="PDF’i aç">
                    <FileText className="size-4" />
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}
      <Field label="Son tarih (isteğe bağlı, seçilen tüm görevler için)">
        <Input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
      </Field>
      <ErrorBox error={saveError} className="mt-3" />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={onClose}>
          Vazgeç
        </Button>
        <Button onClick={submit} loading={busy} disabled={!sel.length}>
          {sel.length ? `${sel.length} görevi derse ekle` : 'Kart seç'}
        </Button>
      </div>
    </Modal>
  );
}
