import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, BookOpen, ClipboardList, Download, FileText, FileUp, Image, KeyRound, MapPin, Megaphone, Plus, QrCode,
  ShieldAlert, Trash2, UserPlus, Users, X,
} from 'lucide-react';
import { api, fileUrl, useApi } from '../api';
import ReviewModal from '../components/ReviewModal';
import SubmissionCard from '../components/SubmissionCard';
import { ImportTasksModal } from '../components/TaskForms';
import {
  Badge, Button, Card, Empty, ErrorBox, Field, Input, Modal, Select, Spinner, Textarea, cx, fmtDate,
} from '../components/ui';

const TABS = [
  ['genel', 'Genel bakış'],
  ['devamsizlik', 'Devamsızlık'],
  ['teslimler', 'Teslim fotoğrafları'],
  ['kartlar', 'Görev kartı kütüphanesi'],
  ['gorevler', 'Derslerdeki görevler'],
  ['duyurular', 'Duyurular'],
  ['dersler', 'Dersler & öğretim elemanları'],
  ['kullanicilar', 'Kullanıcılar'],
];

export default function Admin() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'genel';
  const courses = useApi('/admin/courses');
  return (
    <div>
      <h1 className="mb-1 text-xl font-semibold">Yönetim paneli</h1>
      <p className="mb-4 text-sm text-slate-500">Tüm dersler, yoklamalar, görevler, teslimler ve duyurular tek yerde.</p>
      <div className="-mx-4 mb-5 overflow-x-auto px-4">
        <div className="flex w-max gap-1 rounded-xl bg-slate-200/70 p-1">
          {TABS.map(([k, label]) => (
            <button
              key={k}
              onClick={() => setParams({ tab: k }, { replace: true })}
              className={cx(
                'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition',
                tab === k ? 'bg-white text-sky-800 shadow-sm' : 'text-slate-600 hover:text-slate-900',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === 'genel' && <Overview />}
      {tab === 'devamsizlik' && <AttendanceTab courses={courses.data?.courses ?? []} />}
      {tab === 'teslimler' && <SubmissionsTab courses={courses.data?.courses ?? []} />}
      {tab === 'kartlar' && <LibraryTab />}
      {tab === 'gorevler' && <TasksTab courses={courses.data?.courses ?? []} />}
      {tab === 'duyurular' && <AnnouncementsTab courses={courses.data?.courses ?? []} />}
      {tab === 'dersler' && <CoursesTab courses={courses} />}
      {tab === 'kullanicilar' && <UsersTab />}
    </div>
  );
}

function CourseFilter({ courses, value, onChange, all = 'Tüm dersler' }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className="sm:w-64">
      <option value="">{all}</option>
      {courses.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </Select>
  );
}

// ---------------- Genel bakış ----------------

function Stat({ label, value, tone = 'text-slate-800', to }) {
  const body = (
    <Card className="text-center transition hover:ring-sky-300">
      <div className={cx('text-3xl font-bold tabular-nums', tone)}>{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </Card>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

function Overview() {
  const { data, error, loading } = useApi('/admin/overview');
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const { counts: c, openSessions, campus } = data;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Öğrenci" value={c.students} to="/admin?tab=kullanicilar" />
        <Stat label="Öğretim elemanı" value={c.teachers} to="/admin?tab=kullanicilar" />
        <Stat label="Ders" value={c.courses} to="/admin?tab=dersler" />
        <Stat label="Görev kartı (kütüphane)" value={c.cards} to="/admin?tab=kartlar" />
        <Stat label="Kontrol bekleyen teslim" value={c.pending} tone="text-amber-700" to="/admin?tab=teslimler" />
        <Stat label="Onaylanan teslim" value={c.approved} tone="text-emerald-700" to="/admin?tab=teslimler" />
        <Stat label="Yoklama oturumu" value={c.sessions} to="/admin?tab=devamsizlik" />
        <Stat label="Reddedilen yoklama denemesi (7 gün)" value={c.rejectedAttempts} tone="text-red-700" to="/admin?tab=devamsizlik" />
      </div>

      <div>
        <h2 className="mb-2 flex items-center gap-2 font-semibold">
          <QrCode className="size-5 text-sky-700" /> Şu an açık yoklamalar ({openSessions.length})
        </h2>
        {openSessions.length === 0 ? (
          <p className="text-sm text-slate-500">Açık yoklama yok.</p>
        ) : (
          <div className="space-y-2">
            {openSessions.map((s) => (
              <Link key={s.id} to={`/attendance/${s.id}`} className="block">
                <Card className="flex items-center gap-3 hover:ring-sky-300">
                  <div className="flex-1">
                    <div className="font-medium">{s.course_name}</div>
                    <div className="text-xs text-slate-500">
                      {s.teacher_name} · {fmtDate(s.started_at)}
                    </div>
                  </div>
                  <Badge tone="blue">
                    {s.attended}/{s.enrolled} katıldı
                  </Badge>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>

      <Card>
        <h2 className="mb-2 flex items-center gap-2 font-semibold">
          <MapPin className="size-5 text-sky-700" /> QR yoklama ayarları
        </h2>
        <ul className="space-y-1 text-sm text-slate-600">
          <li>
            Dinamik QR her <b>{campus.qrStepMs / 1000} saniyede</b> değişir.
          </li>
          <li>
            Kampüs çemberi: merkez {campus.lat.toFixed(6)}, {campus.lng.toFixed(6)} · yarıçap <b>{campus.radiusM} m</b>
          </li>
          {campus.buildings.map((b) => (
            <li key={b.name} className="text-xs text-slate-500">
              {b.name}: {b.lat.toFixed(6)}, {b.lng.toFixed(6)}
            </li>
          ))}
          <li className="text-xs text-slate-500">
            Konumu çemberin dışında olan öğrencinin yoklaması kabul edilmez ve reddedilen denemelere yazılır.
          </li>
        </ul>
      </Card>
    </div>
  );
}

// ---------------- Devamsızlık ----------------

function AttendanceTab({ courses }) {
  const [courseId, setCourseId] = useState('');
  const [q, setQ] = useState('');
  const [onlyRisk, setOnlyRisk] = useState(false);
  const { data, error, loading } = useApi(`/admin/attendance${courseId ? `?courseId=${courseId}` : ''}`);
  const needle = q.trim().toLocaleLowerCase('tr-TR');
  const rows = (data?.rows ?? []).filter(
    (r) =>
      (!needle || `${r.name} ${r.student_no}`.toLocaleLowerCase('tr-TR').includes(needle)) &&
      (!onlyRisk || (r.limit != null && r.absences >= r.limit - 1)),
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <CourseFilter courses={courses} value={courseId} onChange={setCourseId} />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Öğrenci ara" className="sm:w-56" />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyRisk} onChange={(e) => setOnlyRisk(e.target.checked)} /> Sınıra yakın / aşan
        </label>
        {courseId && (
          <a href={`/api/courses/${courseId}/report.csv`} className="sm:ml-auto">
            <Button variant="secondary" size="sm">
              <Download className="size-4" /> Excel (CSV)
            </Button>
          </a>
        )}
      </div>
      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBox error={error} />
      ) : (
        <>
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">Öğrenci</th>
                  <th className="px-3 py-2">Ders</th>
                  <th className="px-3 py-2 text-right">Katıldı</th>
                  <th className="px-3 py-2 text-right">Devamsızlık</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                      Kayıt yok
                    </td>
                  </tr>
                )}
                {rows.map((r) => {
                  const over = r.limit != null && r.absences >= r.limit;
                  const near = r.limit != null && !over && r.absences >= r.limit - 1;
                  return (
                    <tr key={`${r.course_id}-${r.student_id}`} className={over ? 'bg-red-50' : near ? 'bg-amber-50' : ''}>
                      <td className="px-3 py-2">
                        <div className="font-medium">{r.name}</div>
                        <div className="text-xs text-slate-500">
                          {r.student_no}
                          {r.group_name && ` · ${r.group_name}`}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <Link to={`/courses/${r.course_id}?tab=rapor`} className="text-sky-700 hover:underline">
                          {r.course_name}
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {r.attended}/{r.total}
                      </td>
                      <td className={cx('px-3 py-2 text-right font-semibold tabular-nums', over ? 'text-red-700' : near ? 'text-amber-700' : '')}>
                        {r.absences}
                        {r.limit != null && <span className="font-normal text-slate-400">/{r.limit}</span>}
                        {over && <AlertTriangle className="ml-1 inline size-4" />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          <div>
            <h3 className="mb-2 font-semibold">Yoklama oturumları</h3>
            {data.sessions.length === 0 ? (
              <Empty icon={QrCode} title="Henüz yoklama alınmadı" />
            ) : (
              <div className="space-y-2">
                {data.sessions.map((s) => (
                  <Link key={s.id} to={`/attendance/${s.id}`} className="block">
                    <Card className="flex flex-wrap items-center gap-2 hover:ring-sky-300">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">
                          {s.course_name}
                          {s.group_name && <span className="ml-1.5 text-xs font-normal text-sky-700">({s.group_name})</span>}
                        </div>
                        <div className="text-xs text-slate-500">
                          {fmtDate(s.started_at, true)} · {s.teacher_name}
                        </div>
                      </div>
                      {s.open && <Badge tone="blue">Devam ediyor</Badge>}
                      {s.manual > 0 && <Badge tone="amber">{s.manual} manuel</Badge>}
                      {s.rejected > 0 && (
                        <Badge tone="red">
                          <ShieldAlert className="size-3" /> {s.rejected} red
                        </Badge>
                      )}
                      <Badge tone="green">
                        {s.attended}/{s.enrolled}
                      </Badge>
                    </Card>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ---------------- Teslimler ----------------

function SubmissionsTab({ courses }) {
  const [status, setStatus] = useState('');
  const [courseId, setCourseId] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(null);
  const qs = new URLSearchParams({ ...(status && { status }), ...(courseId && { courseId }), ...(search && { q: search }) }).toString();
  const { data, error, loading, reload } = useApi(`/admin/submissions${qs ? `?${qs}` : ''}`);
  return (
    <div>
      <form
        className="mb-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
      >
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="sm:w-48">
          <option value="">Tüm durumlar</option>
          <option value="pending">Kontrol bekleyen</option>
          <option value="approved">Onaylanan</option>
          <option value="rejected">Reddedilen</option>
        </Select>
        <CourseFilter courses={courses} value={courseId} onChange={setCourseId} />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Öğrenci, numara, görev veya TK no" />
        <Button type="submit" variant="secondary">
          Ara
        </Button>
      </form>
      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBox error={error} />
      ) : data.submissions.length === 0 ? (
        <Empty icon={Image} title="Teslim bulunamadı" />
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-slate-500">{data.submissions.length} teslim (en yeni 300)</p>
          {data.submissions.map((s) => (
            <SubmissionCard key={s.id} s={s} title={`${s.student_name} (${s.student_no ?? '-'})`}>
              <div className="mt-1 text-xs text-slate-500">
                <Link to={`/courses/${s.course_id}/tasks/${s.task_id}`} className="text-sky-700 hover:underline">
                  {s.card_no && `${s.card_no} · `}
                  {s.task_title}
                </Link>{' '}
                · {s.course_name}
                {s.reviewer_name && ` · Kontrol: ${s.reviewer_name}`}
              </div>
              <div className="mt-2 flex gap-2">
                <a href={fileUrl(s.photo)} target="_blank" rel="noreferrer" className="text-xs font-medium text-sky-700 hover:underline">
                  Fotoğrafı yeni sekmede aç
                </a>
                {s.status === 'pending' && (
                  <Button size="sm" onClick={() => setActive(s)}>
                    İncele ve karar ver
                  </Button>
                )}
              </div>
            </SubmissionCard>
          ))}
        </div>
      )}
      {active && (
        <ReviewModal
          submission={active}
          onClose={() => setActive(null)}
          onDone={() => {
            setActive(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

// ---------------- Görevler ----------------

function TasksTab({ courses }) {
  const [courseId, setCourseId] = useState('');
  const [q, setQ] = useState('');
  const { data, error, loading } = useApi(`/admin/tasks${courseId ? `?courseId=${courseId}` : ''}`);
  const needle = q.trim().toLocaleLowerCase('tr-TR');
  const tasks = (data?.tasks ?? []).filter(
    (t) => !needle || `${t.card_no ?? ''} ${t.title} ${t.course_name}`.toLocaleLowerCase('tr-TR').includes(needle),
  );
  return (
    <div>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <CourseFilter courses={courses} value={courseId} onChange={setCourseId} />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Görev ara (TK-22, emniyet teli…)" />
      </div>
      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBox error={error} />
      ) : tasks.length === 0 ? (
        <Empty icon={ClipboardList} title="Görev yok">
          Öğretim elemanları görev kartı kütüphanesinden ya da elle kendi derslerine görev ekledikçe burada görünür.
        </Empty>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2">Görev</th>
                <th className="px-3 py-2">Ders</th>
                <th className="px-3 py-2 text-right">Tamamlayan</th>
                <th className="px-3 py-2 text-right">Bekleyen</th>
                <th className="px-3 py-2 text-right">Reddedilen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tasks.map((t) => (
                <tr key={t.id}>
                  <td className="px-3 py-2">
                    <Link to={`/courses/${t.course_id}/tasks/${t.id}`} className="font-medium hover:text-sky-700">
                      {t.card_no && <span className="mr-1.5 font-mono text-xs text-sky-700">{t.card_no}</span>}
                      {t.title}
                    </Link>
                    {t.pdf && (
                      <a href={fileUrl(t.pdf)} target="_blank" rel="noreferrer" className="ml-1.5 inline-flex text-slate-400 hover:text-red-600" title="PDF">
                        <FileText className="size-3.5" />
                      </a>
                    )}
                  </td>
                  <td className="px-3 py-2 text-slate-600">{t.course_name}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-emerald-700">
                    {t.approved_count}/{t.enrolled}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-amber-700">{t.pending_count || ''}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-red-700">{t.rejected_count || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

// ---------------- Görev kartı kütüphanesi ----------------

function LibraryTab() {
  const { data, error, loading, reload } = useApi('/task-cards');
  const [q, setQ] = useState('');
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState(null); // null | 'new' | card
  const needle = q.trim().toLocaleLowerCase('tr-TR');
  const cards = (data?.cards ?? []).filter((c) => !needle || `${c.card_no ?? ''} ${c.title}`.toLocaleLowerCase('tr-TR').includes(needle));
  const remove = async (c) => {
    if (!confirm(`${c.card_no ?? ''} ${c.title} kütüphaneden kaldırılsın mı? Derslere eklenmiş görevler yerinde kalır.`)) return;
    await api(`/admin/task-cards/${c.id}`, { method: 'DELETE' }).catch((e) => alert(e.message));
    reload();
  };
  return (
    <div>
      <p className="mb-3 text-sm text-slate-600">
        Kütüphanedeki kartlar öğrencilere doğrudan görünmez. Öğretim elemanları kartları <b>kendi derslerine</b> ekler; öğrenciler yalnızca
        kayıtlı oldukları derslerdeki görevleri görür.
      </p>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kart ara" />
        <Button variant="secondary" onClick={() => setEditing('new')} className="shrink-0">
          <Plus className="size-4" /> Kart ekle
        </Button>
        <Button onClick={() => setImporting(true)} className="shrink-0">
          <FileUp className="size-4" /> PDF yükle
        </Button>
      </div>
      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBox error={error} />
      ) : cards.length === 0 ? (
        <Empty icon={ClipboardList} title="Kütüphane boş">
          Task kartı PDF’lerini yükleyerek kütüphaneyi doldur.
        </Empty>
      ) : (
        <Card className="divide-y divide-slate-100 p-0">
          <p className="px-4 py-2 text-xs text-slate-500">{cards.length} kart</p>
          {cards.map((c) => (
            <div key={c.id} className="flex items-center gap-3 px-4 py-2 text-sm">
              <span className="w-12 shrink-0 font-mono text-xs font-semibold text-sky-700">{c.card_no}</span>
              <span className="min-w-0 flex-1 truncate">{c.title}</span>
              {c.course_count > 0 && <Badge tone="green">{c.course_count} derste</Badge>}
              {c.pdf && (
                <a href={fileUrl(c.pdf)} target="_blank" rel="noreferrer" className="text-slate-400 hover:text-red-600" title="PDF">
                  <FileText className="size-4" />
                </a>
              )}
              <Button size="sm" variant="ghost" onClick={() => setEditing(c)}>
                Düzenle
              </Button>
              <button onClick={() => remove(c)} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Kaldır">
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </Card>
      )}
      {importing && <ImportTasksModal open onClose={() => setImporting(false)} onDone={reload} />}
      {editing && (
        <CardModal
          card={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function CardModal({ card, onClose, onSaved }) {
  const [form, setForm] = useState({ cardNo: card?.card_no ?? '', title: card?.title ?? '', description: card?.description ?? '' });
  const [pdf, setPdf] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { card: saved } = card
        ? await api(`/admin/task-cards/${card.id}`, { method: 'PUT', body: form })
        : await api('/admin/task-cards', { method: 'POST', body: form });
      if (pdf) {
        const fd = new FormData();
        fd.append('file', pdf);
        await api(`/admin/task-cards/${saved.id}/pdf`, { method: 'POST', form: fd });
      }
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={card ? 'Kartı düzenle' : 'Yeni görev kartı'}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-[7rem_1fr] gap-3">
          <Field label="Kart no">
            <Input value={form.cardNo} onChange={set('cardNo')} placeholder="TK-51" maxLength={20} />
          </Field>
          <Field label="Başlık">
            <Input value={form.title} onChange={set('title')} required maxLength={150} />
          </Field>
        </div>
        <Field label="Açıklama">
          <Textarea value={form.description} onChange={set('description')} rows={6} maxLength={4000} />
        </Field>
        <Field label={card?.pdf ? 'PDF’i değiştir (isteğe bağlı)' : 'PDF (isteğe bağlı)'}>
          <Input type="file" accept="application/pdf,.pdf" onChange={(e) => setPdf(e.target.files?.[0] ?? null)} />
        </Field>
        <p className="text-xs text-slate-500">Kartta yapılan değişiklik, derslere önceden eklenmiş görevleri değiştirmez.</p>
        <ErrorBox error={error} />
        <Button type="submit" loading={busy} className="w-full">
          Kaydet
        </Button>
      </form>
    </Modal>
  );
}

// ---------------- Duyurular ----------------

function AnnouncementsTab({ courses }) {
  const { data, error, loading, reload } = useApi('/admin/announcements');
  const [form, setForm] = useState({ courseIds: [], title: '', body: '' });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState(null);
  const [open, setOpen] = useState(false);

  const toggle = (id) =>
    setForm((f) => ({ ...f, courseIds: f.courseIds.includes(id) ? f.courseIds.filter((x) => x !== id) : [...f.courseIds, id] }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.courseIds.length) return setFormError(new Error('En az bir ders seçin'));
    setBusy(true);
    setFormError(null);
    try {
      for (const id of form.courseIds) {
        await api(`/courses/${id}/announcements`, { method: 'POST', body: { title: form.title, body: form.body } });
      }
      setForm({ courseIds: [], title: '', body: '' });
      setOpen(false);
      reload();
    } catch (err) {
      setFormError(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (a) => {
    if (!confirm(`"${a.title}" duyurusu silinsin mi?`)) return;
    await api(`/admin/announcements/${a.id}`, { method: 'DELETE' }).catch((e) => alert(e.message));
    reload();
  };

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="size-4" /> Duyuru yayınla
        </Button>
      </div>
      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBox error={error} />
      ) : data.announcements.length === 0 ? (
        <Empty icon={Megaphone} title="Henüz duyuru yok" />
      ) : (
        <div className="space-y-3">
          {data.announcements.map((a) => (
            <Card key={a.id}>
              <div className="mb-1 flex items-center justify-between gap-2 text-xs text-slate-500">
                <Link to={`/courses/${a.course_id}?tab=duyurular`} className="font-medium text-sky-700 hover:underline">
                  {a.course_name}
                </Link>
                <span className="flex items-center gap-2">
                  {a.author_name} · {fmtDate(a.created_at)}
                  <button onClick={() => remove(a)} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Sil">
                    <Trash2 className="size-4" />
                  </button>
                </span>
              </div>
              <div className="font-medium">{a.title}</div>
              <p className="whitespace-pre-wrap text-sm text-slate-600">{a.body}</p>
            </Card>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Duyuru yayınla">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Dersler" hint="Seçilen derslerin öğrencilerine bildirim gider.">
            <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={courses.length > 0 && form.courseIds.length === courses.length}
                  onChange={(e) => setForm((f) => ({ ...f, courseIds: e.target.checked ? courses.map((c) => c.id) : [] }))}
                />
                Tümü
              </label>
              {courses.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.courseIds.includes(c.id)} onChange={() => toggle(c.id)} /> {c.name}
                </label>
              ))}
            </div>
          </Field>
          <Field label="Başlık">
            <Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} required maxLength={150} />
          </Field>
          <Field label="Metin">
            <Textarea value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} required maxLength={5000} />
          </Field>
          <ErrorBox error={formError} />
          <Button type="submit" loading={busy} className="w-full">
            Yayınla
          </Button>
        </form>
      </Modal>
    </div>
  );
}

// ---------------- Dersler & hocalar ----------------

function CoursesTab({ courses }) {
  const teachers = useApi('/admin/users?role=teacher');
  const [creating, setCreating] = useState(false);
  const { data, error, loading, reload } = courses;

  const addTeacher = async (c, teacherId) => {
    if (!teacherId) return;
    await api(`/admin/courses/${c.id}/teachers`, { method: 'POST', body: { teacherId: Number(teacherId) } }).catch((e) => alert(e.message));
    reload();
  };
  const removeTeacher = async (c, t) => {
    if (!confirm(`${t.name} bu dersten çıkarılsın mı?`)) return;
    await api(`/admin/courses/${c.id}/teachers/${t.id}`, { method: 'DELETE' }).catch((e) => alert(e.message));
    reload();
  };

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button size="sm" onClick={() => setCreating(true)}>
          <Plus className="size-4" /> Yeni ders
        </Button>
      </div>
      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBox error={error} />
      ) : data.courses.length === 0 ? (
        <Empty icon={BookOpen} title="Henüz ders yok" />
      ) : (
        <div className="space-y-3">
          {data.courses.map((c) => (
            <Card key={c.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <Link to={`/courses/${c.id}`} className="font-semibold hover:text-sky-700">
                    {c.name}
                  </Link>
                  <div className="text-xs text-slate-500">
                    {[c.code, c.term, `Katılım kodu: ${c.join_code}`, c.group_names && `Gruplar: ${c.group_names}`].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Badge>
                    <Users className="size-3" /> {c.student_count}
                  </Badge>
                  <Badge>
                    <ClipboardList className="size-3" /> {c.task_count} görev
                  </Badge>
                  <Badge>
                    <QrCode className="size-3" /> {c.session_count} yoklama
                  </Badge>
                  {c.pending_count > 0 && <Badge tone="amber">{c.pending_count} kontrol</Badge>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-500">Öğretim elemanları:</span>
                {c.teachers.map((t) => (
                  <span key={t.id} className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-sky-800 ring-1 ring-sky-200">
                    {t.name}
                    {t.id === c.teacher_id ? (
                      <span className="text-[10px] text-sky-600">(sorumlu)</span>
                    ) : (
                      <button onClick={() => removeTeacher(c, t)} className="text-sky-400 hover:text-red-600" title="Çıkar">
                        <X className="size-3.5" />
                      </button>
                    )}
                  </span>
                ))}
                <Select value="" onChange={(e) => addTeacher(c, e.target.value)} className="w-auto py-1 text-xs">
                  <option value="">+ Öğretim elemanı ekle…</option>
                  {(teachers.data?.users ?? [])
                    .filter((t) => !c.teachers.some((x) => x.id === t.id))
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </Select>
              </div>
            </Card>
          ))}
        </div>
      )}
      {creating && (
        <CreateCourseModal
          teachers={teachers.data?.users ?? []}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            reload();
          }}
        />
      )}
    </div>
  );
}

function CreateCourseModal({ teachers, onClose, onCreated }) {
  const [form, setForm] = useState({ name: '', code: '', term: '', absenceLimit: '', teacherId: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/courses', { method: 'POST', body: { ...form, teacherId: form.teacherId ? Number(form.teacherId) : undefined } });
      onCreated();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Yeni ders">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Ders adı">
          <Input value={form.name} onChange={set('name')} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ders kodu">
            <Input value={form.code} onChange={set('code')} />
          </Field>
          <Field label="Dönem">
            <Input value={form.term} onChange={set('term')} placeholder="2026-2027 Güz" />
          </Field>
        </div>
        <Field label="Sorumlu öğretim elemanı">
          <Select value={form.teacherId} onChange={set('teacherId')} required>
            <option value="">Seçin…</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Devamsızlık sınırı (ders sayısı)">
          <Input type="number" min="0" max="100" value={form.absenceLimit} onChange={set('absenceLimit')} />
        </Field>
        <ErrorBox error={error} />
        <Button type="submit" loading={busy} className="w-full">
          Dersi oluştur
        </Button>
      </form>
    </Modal>
  );
}

// ---------------- Kullanıcılar ----------------

const ROLE = { admin: ['Yönetici', 'red'], teacher: ['Öğretim elemanı', 'blue'], student: ['Öğrenci', 'gray'] };

function UsersTab() {
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // null | 'new' | user
  const path = useMemo(() => {
    const p = new URLSearchParams({ ...(role && { role }), ...(search && { q: search }) }).toString();
    return `/admin/users${p ? `?${p}` : ''}`;
  }, [role, search]);
  const { data, error, loading, reload } = useApi(path);
  return (
    <div>
      <form
        className="mb-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
      >
        <Select value={role} onChange={(e) => setRole(e.target.value)} className="sm:w-48">
          <option value="">Tüm roller</option>
          <option value="teacher">Öğretim elemanı</option>
          <option value="student">Öğrenci</option>
          <option value="admin">Yönetici</option>
        </Select>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ad, e-posta veya numara" />
        <Button type="submit" variant="secondary">
          Ara
        </Button>
        <Button onClick={() => setEditing('new')} className="shrink-0">
          <UserPlus className="size-4" /> Kullanıcı ekle
        </Button>
      </form>
      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBox error={error} />
      ) : (
        <Card className="divide-y divide-slate-100 p-0">
          {data.users.length === 0 && <p className="px-4 py-6 text-center text-sm text-slate-500">Kullanıcı yok</p>}
          {data.users.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{u.name}</div>
                <div className="truncate text-xs text-slate-500">
                  {u.email}
                  {u.student_no && ` · ${u.student_no}`}
                  {u.role === 'student' && ` · ${u.course_count} ders`}
                  {u.role === 'teacher' && ` · ${u.teaching_count} ders`}
                </div>
              </div>
              <Badge tone={ROLE[u.role][1]}>{ROLE[u.role][0]}</Badge>
              <Button size="sm" variant="ghost" onClick={() => setEditing(u)}>
                <KeyRound className="size-4" /> Düzenle
              </Button>
            </div>
          ))}
        </Card>
      )}
      {editing && (
        <UserModal
          user={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function UserModal({ user, onClose, onSaved }) {
  const [form, setForm] = useState({
    role: user?.role ?? 'teacher',
    name: user?.name ?? '',
    email: user?.email ?? '',
    studentNo: user?.student_no ?? '',
    password: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (user) await api(`/admin/users/${user.id}`, { method: 'PUT', body: form });
      else await api('/admin/users', { method: 'POST', body: form });
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={user ? 'Kullanıcıyı düzenle' : 'Yeni kullanıcı'}>
      <form onSubmit={submit} className="space-y-4">
        {!user && (
          <Field label="Rol">
            <Select value={form.role} onChange={set('role')}>
              <option value="teacher">Öğretim elemanı</option>
              <option value="student">Öğrenci</option>
              <option value="admin">Yönetici</option>
            </Select>
          </Field>
        )}
        <Field label="Ad soyad">
          <Input value={form.name} onChange={set('name')} required />
        </Field>
        <Field label="E-posta">
          <Input type="email" value={form.email} onChange={set('email')} required />
        </Field>
        {!user && form.role === 'student' && (
          <Field label="Öğrenci numarası">
            <Input value={form.studentNo} onChange={set('studentNo')} required />
          </Field>
        )}
        <Field label={user ? 'Yeni şifre (boş bırakılırsa değişmez)' : 'Şifre'}>
          <Input type="text" value={form.password} onChange={set('password')} minLength={6} required={!user} autoComplete="new-password" />
        </Field>
        <ErrorBox error={error} />
        <Button type="submit" loading={busy} className="w-full">
          Kaydet
        </Button>
      </form>
    </Modal>
  );
}

