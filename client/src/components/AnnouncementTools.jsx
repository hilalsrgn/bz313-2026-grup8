import { useState } from 'react';
import { Send, Trash2, Users } from 'lucide-react';
import { api } from '../api';
import { Badge, Button, CLASS_YEARS, Card, ErrorBox, Field, Input, Textarea, classLabel, cx, fmtDate } from './ui';

export const audienceText = (a) =>
  a.courses.length ? a.courses.map((c) => c.name).join(', ') : a.years ? a.years.map(classLabel).join(', ') : 'Herkes';

const Chip = ({ on, onClick, children }) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={onClick}
    className={cx('rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition', on ? 'bg-sky-700 text-white ring-sky-700' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50')}
  >
    {children}
  </button>
);

const AUDIENCE = [['courses', 'Dersi alanlar'], ['years', 'Sınıf'], ['all', 'Herkes']];

/** Duyuru yazma formu. course verilirse yalnızca o derse; verilmezse herkes / sınıf / ders seçilir. */
export function AnnouncementComposer({ course, courses = [], onPosted }) {
  const [audience, setAudience] = useState('courses');
  const [years, setYears] = useState([]);
  const [courseIds, setCourseIds] = useState([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(null);
  const toggle = (list, set) => (v) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const allCourses = courses.length > 0 && courseIds.length === courses.length;

  const submit = async (e) => {
    e.preventDefault();
    if (!course && audience === 'all' && !confirm('Bu duyuru sistemdeki tüm öğrencilere gidecek. Yayınlansın mı?')) return;
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      const r = course
        ? await api(`/courses/${course.id}/announcements`, { method: 'POST', body: { title, body } })
        : await api('/announcements', { method: 'POST', body: { title, body, audience, years, courseIds } });
      setSent(r.recipients);
      setTitle('');
      setBody('');
      setYears([]);
      setCourseIds([]);
      onPosted();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-5">
      <form onSubmit={submit} className="space-y-3">
        {!course && (
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-slate-700">Kimler görsün?</legend>
            <div className="flex flex-wrap gap-2">
              {AUDIENCE.map(([k, label]) => (
                <Chip key={k} on={audience === k} onClick={() => setAudience(k)}>{label}</Chip>
              ))}
            </div>
            {audience === 'courses' && (
              <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-lg p-2 ring-1 ring-slate-200">
                {courses.length === 0 && <p className="text-sm text-slate-500">Ders yok.</p>}
                {courses.length > 1 && (
                  <label className="flex items-center gap-2 py-0.5 text-sm font-medium">
                    <input type="checkbox" className="accent-sky-700" checked={allCourses} onChange={() => setCourseIds(allCourses ? [] : courses.map((c) => c.id))} /> Derslerin tümü
                  </label>
                )}
                {courses.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 py-0.5 text-sm">
                    <input type="checkbox" className="accent-sky-700" checked={courseIds.includes(c.id)} onChange={() => toggle(courseIds, setCourseIds)(c.id)} />
                    {c.name} <span className="text-xs text-slate-500">({c.student_count} öğrenci)</span>
                  </label>
                ))}
              </div>
            )}
            {audience === 'years' && (
              <div className="mt-2 flex flex-wrap gap-2 rounded-lg p-2 ring-1 ring-slate-200">
                {CLASS_YEARS.map((y) => (
                  <Chip key={y} on={years.includes(y)} onClick={() => toggle(years, setYears)(y)}>{classLabel(y)}</Chip>
                ))}
              </div>
            )}
          </fieldset>
        )}
        <Field label="Başlık">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} required />
        </Field>
        <Field label="Duyuru">
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={5000} required />
        </Field>
        <ErrorBox error={error} />
        {sent !== null && (
          <p role="status" className={cx('rounded-lg px-3 py-2 text-sm ring-1', sent ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-amber-200')}>
            {sent ? `Yayınlandı: ${sent} öğrenci görecek.` : 'Yayınlandı, ancak seçtiğin hedefte henüz öğrenci yok.'}
          </p>
        )}
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            {course ? 'Yalnızca bu dersi alan öğrenciler görür.' : 'Yalnızca seçilen öğrenciler görür.'} Bildirimi açık olanlara anlık bildirim gider.
          </span>
          <Button type="submit" loading={busy} disabled={!course && ((audience === 'courses' && !courseIds.length) || (audience === 'years' && !years.length))}>
            <Send className="size-4" /> Yayınla
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function AnnouncementCard({ a, onDeleted, showAudience = true }) {
  const remove = async () => {
    if (!confirm(`"${a.title}" duyurusu silinsin mi?`)) return;
    await api(`/announcements/${a.id}`, { method: 'DELETE' }).then(onDeleted, (e) => alert(e.message));
  };
  return (
    <Card>
      <div className="mb-1 flex items-center justify-between gap-2 text-xs text-slate-500">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          {showAudience && (
            <Badge tone={a.courses.length ? 'blue' : a.years ? 'amber' : 'gray'}>
              <Users className="size-3 shrink-0" /> {audienceText(a)}
            </Badge>
          )}
          {a.author_name}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {fmtDate(a.created_at, true)}
          {a.canDelete && (
            <button onClick={remove} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Sil" aria-label="Duyuruyu sil">
              <Trash2 className="size-4" />
            </button>
          )}
        </span>
      </div>
      <h3 className="font-semibold">{a.title}</h3>
      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{a.body}</p>
    </Card>
  );
}
