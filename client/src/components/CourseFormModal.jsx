import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../auth';
import { Button, ErrorBox, Field, Input, Modal, Select } from './ui';

/** Yeni ders ya da ders düzenleme. teachers verilirse (yönetici) sorumlu öğretim elemanı seçilir. */
export default function CourseFormModal({ course, teachers, onClose, onSaved, onDeleted }) {
  const { user } = useAuth();
  const canDelete = course && onDeleted && (user.role === 'admin' || course.teacher_id === user.id);
  const [form, setForm] = useState({
    name: course?.name ?? '',
    code: course?.code ?? '',
    term: course?.term ?? '',
    weeklyHours: course?.weekly_hours ?? '',
    absenceLimit: course?.absence_limit ?? '',
    teacherId: '',
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { teacherId, ...body } = form;
      const r = course
        ? await api(`/courses/${course.id}`, { method: 'PUT', body })
        : await api('/courses', { method: 'POST', body: { ...body, ...(teacherId && { teacherId: Number(teacherId) }) } });
      onSaved(r.course);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  const remove = async () => {
    const n = course.student_count;
    if (!confirm(`"${course.name}" dersi kalıcı olarak silinsin mi?${n ? ` Derse kayıtlı ${n} öğrenci dersten çıkar (hesapları silinmez).` : ''} Dersin görevleri, duyuruları ve anketleri de silinir. Geri alınamaz.`)) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/courses/${course.id}`, { method: 'DELETE' });
      onDeleted();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={course ? 'Dersi düzenle' : 'Yeni ders'}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Ders adı">
          <Input value={form.name} onChange={set('name')} placeholder="Uçak Bakım Atölyesi I" maxLength={120} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ders kodu">
            <Input value={form.code} onChange={set('code')} placeholder="UBA-201" maxLength={30} />
          </Field>
          <Field label="Dönem">
            <Input value={form.term} onChange={set('term')} placeholder="2026-2027 Güz" maxLength={40} />
          </Field>
        </div>
        {teachers && !course && (
          <Field label="Sorumlu öğretim elemanı">
            <Select value={form.teacherId} onChange={set('teacherId')} required>
              <option value="">Seçin…</option>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Haftalık ders saati" hint="Yoklama başlatırken kaçıncı ders saati seçeneği buna göre listelenir.">
          <Input type="number" min="1" max="40" value={form.weeklyHours} onChange={set('weeklyHours')} placeholder="4" />
        </Field>
        <Field label="Devamsızlık sınırı (yoklama sayısı)" hint="Öğrenci bu sayıya yaklaşınca uyarı görür. Aynı gün alınan her yoklama ayrı sayılır. Boş bırakılabilir.">
          <Input type="number" min="0" max="100" value={form.absenceLimit} onChange={set('absenceLimit')} />
        </Field>
        <ErrorBox error={error} />
        <Button type="submit" loading={busy} className="w-full">{course ? 'Kaydet' : 'Dersi oluştur'}</Button>
        {canDelete && (
          <div className="border-t border-slate-200 pt-3">
            <button type="button" onClick={remove} disabled={busy} className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">
              <Trash2 className="size-4" /> Dersi sil
            </button>
            <p className="mt-1 px-2 text-xs text-slate-500">Yanlışlıkla açılan dersler için. Öğrencilerin yoklama, teslim veya anket kaydı olan ders silinemez.</p>
          </div>
        )}
      </form>
    </Modal>
  );
}
