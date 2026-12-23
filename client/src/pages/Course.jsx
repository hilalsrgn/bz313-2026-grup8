import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Copy, Pencil } from 'lucide-react';
import { useState } from 'react';
import { useApi } from '../api';
import { useAuth } from '../auth';
import CourseFormModal from '../components/CourseFormModal';
import { cx, ErrorBox, Spinner } from '../components/ui';
import Tasks from '../course/Tasks';
import Announcements from '../course/Announcements';
import Polls from '../course/Polls';
import Attendance from '../course/Attendance';
import Report from '../course/Report';

export default function Course() {
  const { courseId } = useParams();
  const [params, setParams] = useSearchParams();
  const { data, error, loading, reload } = useApi(`/courses/${courseId}`);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const { user } = useAuth();
  const nav = useNavigate();

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const course = data.course;

  const tabs = [
    ['gorevler', 'Görevler'],
    ['yoklama', 'Yoklama'],
    ['duyurular', 'Duyurular'],
    ['anketler', 'Anketler'],
    ...(course.isTeacher ? [['rapor', 'Öğrenciler & Rapor']] : []),
  ];
  const tab = tabs.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'gorevler';

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(course.join_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* pano erişimi yok */
    }
  };

  return (
    <div>
      <Link to={user.role === 'admin' ? '/courses' : '/'} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        <ArrowLeft className="size-4" /> Derslerim
      </Link>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">
            {course.name}
            {course.isTeacher && (
              <button onClick={() => setEditing(true)} className="ml-1 rounded p-1 align-middle text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Dersi düzenle" aria-label="Dersi düzenle">
                <Pencil className="size-4" />
              </button>
            )}
          </h1>
          <p className="text-sm text-slate-500">
            {[course.code, course.term, course.weekly_hours && `Haftada ${course.weekly_hours} saat`, course.teacher_names || course.teacher_name].filter(Boolean).join(' · ')}
          </p>
          {course.my_group && <p className="text-sm text-sky-800">Grubun: {course.my_group.name}</p>}
        </div>
        {course.isTeacher && (
          <button onClick={copyCode} className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-slate-200 hover:bg-slate-50">
            <span className="text-slate-500">Katılım kodu</span>
            <span className="font-mono font-semibold tracking-widest">{course.join_code}</span>
            <Copy className="size-4 text-slate-400" />
            {copied && <span className="text-xs text-emerald-600">Kopyalandı</span>}
          </button>
        )}
        {course.isTeacher && course.groups?.length > 0 && (
          <div className="w-full text-xs text-slate-500 sm:w-auto sm:text-right">
            Grup kodları:{' '}
            {course.groups.map((g) => (
              <span key={g.id} className="ml-2 whitespace-nowrap">
                {g.name} <b className="font-mono tracking-widest text-slate-700">{g.join_code}</b>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="-mx-4 mb-5 overflow-x-auto px-4">
        <div className="flex w-max gap-1 rounded-xl bg-slate-200/70 p-1">
          {tabs.map(([k, label]) => (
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

      {editing && (
        <CourseFormModal
          course={course}
          onClose={() => setEditing(false)}
          onDeleted={() => nav(user.role === 'admin' ? '/courses' : '/', { replace: true })}
          onSaved={() => {
            setEditing(false);
            reload();
          }}
        />
      )}
      {tab === 'gorevler' && <Tasks course={course} />}
      {tab === 'yoklama' && <Attendance course={course} />}
      {tab === 'duyurular' && <Announcements course={course} />}
      {tab === 'anketler' && <Polls course={course} />}
      {tab === 'rapor' && <Report course={course} />}
    </div>
  );
}
