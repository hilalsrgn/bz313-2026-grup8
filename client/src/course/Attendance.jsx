import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ChevronRight, Download, MapPin, QrCode, XCircle } from 'lucide-react';
import { api, useApi } from '../api';
import { Badge, Button, Card, Empty, ErrorBox, Field, Select, Spinner, cx, fmtDate } from '../components/ui';

export const AttendanceExcelLink = ({ courseId, className }) => (
  <a
    href={`/api/courses/${courseId}/attendance.xlsx`}
    download
    className={cx('inline-flex items-center justify-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50', className)}
  >
    <Download className="size-4" /> Yoklamayı Excel’e aktar
  </a>
);

function TeacherAttendance({ course }) {
  const nav = useNavigate();
  const { data, error, loading } = useApi(`/courses/${course.id}/attendance`);
  const [busy, setBusy] = useState(false);
  const [startError, setStartError] = useState(null);
  const groups = course.groups ?? [];
  const [groupId, setGroupId] = useState('');
  const [lessonNo, setLessonNo] = useState('');

  const start = async () => {
    setBusy(true);
    setStartError(null);
    try {
      const { session } = await api(`/courses/${course.id}/attendance/sessions`, {
        method: 'POST',
        body: { groupId: groupId ? Number(groupId) : null, lessonNo: lessonNo ? Number(lessonNo) : null },
      });
      nav(`/attendance/${session.id}`);
    } catch (err) {
      setStartError(err);
      setBusy(false);
    }
  };

  return (
    <div>
      <Card className="mb-5">
        <h3 className="mb-1 font-semibold">Yoklama başlat</h3>
        <p className="mb-4 text-sm text-slate-600">
          Ekranda her <b>15 saniyede</b> değişen dinamik bir QR kod gösterilir. Öğrenci okuttuğunda konumu, fakültenin
          <b> 3 binasını kapsayan ortak kampüs çemberiyle</b> karşılaştırılır; çemberin dışındaysa yoklama kabul edilmez.
          Aynı telefondan ikinci öğrenci yoklama veremez. GPS sorunu yaşayanı canlı ekrandan elle ekleyebilirsin.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          {groups.length > 0 && (
            <Field label="Yoklama kimin için?" hint="Grup seçersen yalnızca o grubun öğrencileri yoklamaya dahil edilir.">
              <Select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                <option value="">Dersin tüm öğrencileri</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    Yalnızca {g.name} ({g.student_count} öğrenci)
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Kaçıncı yoklama?" hint="Aynı derste ikinci kez alıyorsan otomatik olarak 2. yoklama olur.">
            <Select value={lessonNo} onChange={(e) => setLessonNo(e.target.value)}>
              <option value="">Otomatik (bugünün sıradaki yoklaması)</option>
              {Array.from({ length: Math.min(12, Math.max(2, course.weekly_hours ?? 4)) }, (_, i) => (
                <option key={i} value={i + 1}>{i + 1}. yoklama</option>
              ))}
            </Select>
          </Field>
          <Button onClick={start} loading={busy} size="lg" className="shrink-0 sm:mb-5">
            <QrCode className="size-5" /> Yoklamayı başlat
          </Button>
        </div>
        <ErrorBox error={startError} className="mt-3" />
      </Card>

      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="font-semibold">Geçmiş yoklamalar</h3>
        {data?.sessions.length > 0 && <AttendanceExcelLink courseId={course.id} />}
      </div>
      {loading ? (
        <Spinner />
      ) : (
        <>
          <ErrorBox error={error} />
          {data?.sessions.length === 0 && <Empty icon={QrCode} title="Henüz yoklama alınmadı" />}
          <div className="space-y-2">
            {data?.sessions.map((s) => {
              const open = !s.ended_at && !s.expired;
              return (
                <Link key={s.id} to={`/attendance/${s.id}`} className="block">
                  <Card className="flex items-center gap-3 transition hover:ring-sky-300">
                    <div className="flex-1">
                      <div className="font-medium">
                        {fmtDate(s.started_at, true)}
                        <span className="ml-2 text-xs font-normal text-slate-500">{s.lesson_no}. yoklama</span>
                        {s.group_name && <span className="ml-2 text-xs font-normal text-sky-700">{s.group_name}</span>}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        {s.has_location ? (
                          <span className="inline-flex items-center gap-1"><MapPin className="size-3" /> Kampüs çemberi · {s.radius_m} m</span>
                        ) : (
                          <span>Konumsuz</span>
                        )}
                      </div>
                    </div>
                    {open && <Badge tone="blue">Devam ediyor</Badge>}
                    <Badge tone="green">
                      {s.attended}/{s.enrolled}
                    </Badge>
                    <ChevronRight className="size-5 text-slate-400" />
                  </Card>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function StudentAttendance({ course }) {
  const { data, error, loading } = useApi(`/courses/${course.id}/attendance`);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const { absences, attended, total, limit, sessions } = data;
  const danger = limit != null && absences >= limit;
  const warn = limit != null && !danger && absences >= limit - 1;

  return (
    <div>
      <div className="mb-5 grid grid-cols-3 gap-3">
        <Card className={cx('text-center', danger ? 'bg-red-50 ring-red-200' : warn ? 'bg-amber-50 ring-amber-200' : '')}>
          <div className={cx('text-3xl font-bold tabular-nums', danger ? 'text-red-700' : warn ? 'text-amber-700' : 'text-slate-800')}>
            {absences}
            {limit != null && <span className="text-base font-medium text-slate-500">/{limit}</span>}
          </div>
          <div className="text-xs text-slate-500">Devamsızlık</div>
        </Card>
        <Card className="text-center">
          <div className="text-3xl font-bold tabular-nums text-emerald-700">{attended}</div>
          <div className="text-xs text-slate-500">Katıldığın</div>
        </Card>
        <Card className="text-center">
          <div className="text-3xl font-bold tabular-nums text-slate-800">{total}</div>
          <div className="text-xs text-slate-500">Toplam yoklama</div>
        </Card>
      </div>
      {(danger || warn) && (
        <div className={cx('mb-5 flex items-center gap-2 rounded-lg px-3 py-2 text-sm', danger ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-800')}>
          <AlertTriangle className="size-4 shrink-0" />
          {danger ? 'Devamsızlık sınırına ulaştın.' : 'Devamsızlık sınırına 1 yoklama kaldı.'}
        </div>
      )}
      {course.my_group && (
        <p className="mb-3 text-sm text-slate-600">
          Grubun: <b>{course.my_group.name}</b>. Yalnızca dersin tümüne ve kendi grubuna açılan yoklamalar devamına sayılır.
        </p>
      )}
      <Link to="/scan">
        <Button size="lg" className="mb-5 w-full">
          <QrCode className="size-5" /> QR ile yoklama ver
        </Button>
      </Link>
      <h3 className="mb-3 font-semibold">Yoklama geçmişi</h3>
      {sessions.length === 0 ? (
        <Empty icon={QrCode} title="Henüz yoklama alınmadı" />
      ) : (
        <Card className="divide-y divide-slate-100 p-0">
          {sessions.map((s) => (
            <div key={s.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              {s.attended ? (
                <CheckCircle2 className="size-5 text-emerald-600" />
              ) : s.closed ? (
                <XCircle className="size-5 text-red-500" />
              ) : (
                <QrCode className="size-5 text-sky-600" />
              )}
              <span className="flex-1">
                {fmtDate(s.started_at, true)}
                <span className="ml-2 text-xs text-slate-500">{s.lesson_no}. yoklama</span>
                {s.group_name && <span className="ml-2 text-xs text-sky-700">{s.group_name}</span>}
              </span>
              <span className="text-xs text-slate-500">
                {s.attended ? (s.method === 'manual' ? 'Katıldı (öğretim elemanı ekledi)' : 'Katıldı') : s.closed ? 'Devamsız' : 'Devam ediyor'}
              </span>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

export default function Attendance({ course }) {
  return course.isTeacher ? <TeacherAttendance course={course} /> : <StudentAttendance course={course} />;
}
