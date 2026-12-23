import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, CheckCircle2, ChevronRight, ClipboardList, FileText, Library, Plus, Search } from 'lucide-react';
import { fileUrl, useApi } from '../api';
import ReviewModal from '../components/ReviewModal';
import { LibraryPickerModal, TaskFormModal } from '../components/TaskForms';
import { Badge, Button, Card, Empty, ErrorBox, Input, Spinner, StatusBadge, fmtDate } from '../components/ui';

function PendingQueue({ course, onChange }) {
  const { data, reload } = useApi(`/courses/${course.id}/submissions?status=pending`);
  const [active, setActive] = useState(null);
  if (!data?.submissions.length) return null;
  return (
    <Card className="mb-5 ring-amber-200">
      <h3 className="mb-3 font-semibold text-amber-800">Kontrol bekleyen teslimler ({data.submissions.length})</h3>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {data.submissions.map((s) => (
          <button key={s.id} onClick={() => setActive(s)} className="w-32 shrink-0 text-left">
            <img src={fileUrl(s.thumb)} alt="" className="mb-1 aspect-square w-full rounded-lg object-cover ring-1 ring-slate-200" loading="lazy" />
            <div className="truncate text-sm font-medium">{s.student_name}</div>
            <div className="truncate text-xs text-slate-500">{s.task_title}</div>
          </button>
        ))}
      </div>
      {active && (
        <ReviewModal
          submission={active}
          onClose={() => setActive(null)}
          onDone={() => {
            setActive(null);
            reload();
            onChange();
          }}
        />
      )}
    </Card>
  );
}

export default function Tasks({ course }) {
  const { data, error, loading, reload } = useApi(`/courses/${course.id}/tasks`);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [q, setQ] = useState('');
  const needle = q.trim().toLocaleLowerCase('tr-TR');
  const tasks = (data?.tasks ?? []).filter(
    (t) => !needle || `${t.card_no ?? ''} ${t.title}`.toLocaleLowerCase('tr-TR').includes(needle),
  );
  const done = data?.tasks.filter((t) => t.approved).length ?? 0;

  return (
    <div>
      {course.isTeacher && <PendingQueue course={course} onChange={reload} />}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-40 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Görev ara (ör. TK-22, emniyet teli)" className="pl-9" />
        </div>
        {course.isTeacher ? (
          <>
            <Button size="sm" variant="secondary" onClick={() => setImporting(true)}>
              <Library className="size-4" /> Kütüphaneden ekle
            </Button>
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus className="size-4" /> Manuel görev kartı ekle
            </Button>
          </>
        ) : (
          data?.tasks.length > 0 && (
            <Badge tone="green" className="py-1">
              {done}/{data.tasks.length} görev tamamlandı
            </Badge>
          )
        )}
      </div>
      {loading ? (
        <Spinner />
      ) : (
        <>
          <ErrorBox error={error} />
          {data?.tasks.length > 0 && tasks.length === 0 && <p className="py-6 text-center text-sm text-slate-500">Aramaya uyan görev yok.</p>}
          {data?.tasks.length === 0 && (
            <Empty icon={ClipboardList} title="Henüz görev yok">
              {course.isTeacher ? '“Kütüphaneden ekle” ile task kartlarını seç ya da “Manuel görev kartı ekle” ile kendi görevini tanımla; öğrenciler fotoğrafla teslim eder.' : 'Öğretim elemanın görev eklediğinde burada görünecek.'}
            </Empty>
          )}
          <div className="space-y-2">
            {tasks.map((t) => (
              <Link key={t.id} to={`/courses/${course.id}/tasks/${t.id}`} className="block">
                <Card className="flex items-center gap-3 transition hover:ring-sky-300">
                  {!course.isTeacher && t.approved ? (
                    <CheckCircle2 className="size-6 shrink-0 text-emerald-600" />
                  ) : (
                    <ClipboardList className="size-6 shrink-0 text-slate-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">
                      {t.card_no && <span className="mr-1.5 font-mono text-xs font-semibold text-sky-700">{t.card_no}</span>}
                      {t.title}
                      {t.pdf && <FileText className="ml-1.5 inline size-3.5 text-slate-400" aria-label="PDF var" />}
                    </div>
                    {t.due_at && (
                      <div className="flex items-center gap-1 text-xs text-slate-500">
                        <CalendarClock className="size-3" /> Son tarih: {fmtDate(t.due_at)}
                      </div>
                    )}
                  </div>
                  {course.isTeacher ? (
                    <div className="flex flex-col items-end gap-1">
                      {t.pending_count > 0 && <Badge tone="amber">{t.pending_count} bekliyor</Badge>}
                      <Badge tone="green">
                        {t.approved_count}/{course.student_count} tamamladı
                      </Badge>
                    </div>
                  ) : (
                    <StatusBadge status={t.approved ? 'approved' : t.last_status} />
                  )}
                  <ChevronRight className="size-5 shrink-0 text-slate-400" />
                </Card>
              </Link>
            ))}
          </div>
        </>
      )}
      {creating && (
        <TaskFormModal
          course={course}
          open
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            reload();
          }}
        />
      )}
      {importing && (
        <LibraryPickerModal
          course={course}
          onClose={() => setImporting(false)}
          onDone={() => {
            setImporting(false);
            reload();
          }}
        />
      )}
    </div>
  );
}
