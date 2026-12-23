import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, ChevronRight, Megaphone, Plus, Users } from 'lucide-react';
import { api, useApi } from '../api';
import { useAuth } from '../auth';
import { audienceText } from '../components/AnnouncementTools';
import CourseFormModal from '../components/CourseFormModal';
import PushBanner from '../components/PushBanner';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Spinner, fmtDate } from '../components/ui';

function JoinCourse({ onJoined }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { course } = await api('/courses/join', { method: 'POST', body: { joinCode: code } });
      setCode('');
      onJoined(course);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="mb-5">
      <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field label="Derse katıl" hint="Öğretim elemanının paylaştığı 6 haneli ders ya da grup kodunu gir">
          <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Örn. DEMO01" maxLength={10} className="uppercase tracking-widest" required />
        </Field>
        <Button type="submit" loading={busy} className="sm:mb-5">
          Katıl
        </Button>
      </form>
      <ErrorBox error={error} className="mt-2" />
    </Card>
  );
}

export default function Home() {
  const { user } = useAuth();
  const nav = useNavigate();
  const courses = useApi('/courses');
  const feed = useApi('/feed');
  const [creating, setCreating] = useState(false);
  const isStudent = user.role === 'student';

  return (
    <div>
      <PushBanner />
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Derslerim</h1>
        {!isStudent && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> Yeni ders
          </Button>
        )}
      </div>

      {isStudent && <JoinCourse onJoined={(c) => nav(`/courses/${c.id}`)} />}

      {courses.loading ? (
        <Spinner />
      ) : (
        <>
          <ErrorBox error={courses.error} />
          {courses.data?.courses.length === 0 && (
            <Empty icon={BookOpen} title="Henüz ders yok">
              {isStudent ? 'Öğretim elemanının verdiği katılım koduyla derse katıl.' : 'Yeni ders oluşturup öğrencilere katılım kodunu paylaş.'}
            </Empty>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {courses.data?.courses.map((c) => (
              <Link key={c.id} to={`/courses/${c.id}`}>
                <Card className="flex items-center gap-3 transition hover:ring-sky-300">
                  <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-sky-100 font-semibold text-sky-800">
                    {(c.code || c.name).slice(0, 3).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{c.name}</div>
                    <div className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                      {c.code && <span>{c.code}</span>}
                      {c.term && <span>{c.term}</span>}
                      {isStudent ? (
                        <>
                          <span>{c.teacher_names || c.teacher_name}</span>
                          {c.group_name && <span className="text-sky-700">{c.group_name}</span>}
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Users className="size-3" /> {c.student_count} öğrenci
                        </span>
                      )}
                    </div>
                  </div>
                  {!isStudent && c.pending_count > 0 && <Badge tone="amber">{c.pending_count} kontrol</Badge>}
                  {isStudent && c.attendance && (
                    <div className="flex flex-col items-end gap-1">
                      <Badge tone="green">
                        Devam {c.attendance.attended}/{c.attendance.total}
                      </Badge>
                      <Badge
                        tone={
                          c.absence_limit != null && c.attendance.absences >= c.absence_limit
                            ? 'red'
                            : c.absence_limit != null && c.attendance.absences >= c.absence_limit - 1
                              ? 'amber'
                              : 'gray'
                        }
                      >
                        Devamsızlık {c.attendance.absences}
                        {c.absence_limit != null && `/${c.absence_limit}`}
                      </Badge>
                    </div>
                  )}
                  <ChevronRight className="size-5 text-slate-400" />
                </Card>
              </Link>
            ))}
          </div>
        </>
      )}

      <h2 className="mb-3 mt-8 flex items-center gap-2 text-lg font-semibold">
        <Megaphone className="size-5 text-sky-700" /> Son duyurular
      </h2>
      {feed.loading ? (
        <Spinner />
      ) : feed.data?.announcements.length ? (
        <div className="space-y-3">
          {feed.data.announcements.map((a) => (
            <Link key={a.id} to="/announcements" className="block">
              <Card>
                <div className="mb-1 flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-medium text-sky-700">{audienceText(a)}</span>
                  <span>{fmtDate(a.created_at)}</span>
                </div>
                <div className="font-medium">{a.title}</div>
                <p className="line-clamp-2 text-sm text-slate-600">{a.body}</p>
              </Card>
            </Link>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-500">Henüz duyuru yok.</p>
      )}

      {creating && <CourseFormModal onClose={() => setCreating(false)} onSaved={(c) => nav(`/courses/${c.id}`)} />}
    </div>
  );
}
