import { useState } from 'react';
import { FileSpreadsheet, Layers, Pencil, Plus, Search, Trash2, UserMinus, Users } from 'lucide-react';
import { api, useApi } from '../api';
import StudentImportModal from '../components/StudentImportModal';
import SubmissionCard from '../components/SubmissionCard';
import { AttendanceExcelLink } from './Attendance';
import { Button, Card, Empty, ErrorBox, Input, Modal, Select, Spinner, classLabel, cx } from '../components/ui';

function StudentDetail({ course, student, onClose }) {
  const { data, loading, error } = useApi(`/courses/${course.id}/students/${student.id}/submissions`);
  return (
    <Modal open onClose={onClose} title={`${student.name} · ${student.student_no}`} wide>
      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBox error={error} />
      ) : data.submissions.length === 0 ? (
        <Empty title="Bu öğrencinin teslimi yok" />
      ) : (
        <div className="space-y-3">
          {data.submissions.map((s) => (
            <SubmissionCard key={s.id} s={s} title={s.task_title} />
          ))}
        </div>
      )}
    </Modal>
  );
}

/** Ders grupları (şubeler): her grubun kendi katılım kodu var; yoklama gruba özel açılabilir */
function GroupsManager({ course, groups, onChange }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (fn) => {
    setBusy(true);
    try {
      await fn();
      onChange();
    } catch (e) {
      alert(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="mb-5">
      <h3 className="mb-1 flex items-center gap-2 font-semibold">
        <Layers className="size-5 text-sky-700" /> Gruplar (şubeler)
      </h3>
      <p className="mb-3 text-sm text-slate-600">
        Aynı dersi farklı gruplar halinde alan öğrenciler varsa grup oluştur. Her grubun <b>kendi katılım kodu</b> olur; öğrenci o kodla
        katılınca otomatik olarak o gruba yerleşir. Yoklamayı tek bir gruba açarsan yalnızca o grubun öğrencileri etkilenir, diğer
        gruba devamsızlık yazılmaz. Grup oluşturmazsan yoklamalar dersin tüm öğrencileri için geçerlidir.
      </p>
      {groups.length > 0 && (
        <div className="mb-3 divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
          {groups.map((g) => (
            <div key={g.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              <span className="font-medium">{g.name}</span>
              <span className="text-xs text-slate-500">{g.student_count} öğrenci</span>
              <span className="ml-auto rounded bg-slate-100 px-2 py-0.5 font-mono text-xs tracking-widest">{g.join_code}</span>
              <button
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                title="Yeniden adlandır"
                onClick={() => {
                  const n = prompt('Yeni grup adı', g.name);
                  if (n && n.trim() !== g.name) act(() => api(`/courses/${course.id}/groups/${g.id}`, { method: 'PUT', body: { name: n } }));
                }}
              >
                <Pencil className="size-4" />
              </button>
              <button
                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                title="Grubu sil"
                onClick={() => confirm(`${g.name} silinsin mi? Öğrencileri grupsuz kalır.`) && act(() => api(`/courses/${course.id}/groups/${g.id}`, { method: 'DELETE' }))}
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          act(async () => {
            await api(`/courses/${course.id}/groups`, { method: 'POST', body: { name } });
            setName('');
          });
        }}
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Grup adı (ör. A Grubu, 1. Şube)" maxLength={40} />
        <Button type="submit" variant="secondary" loading={busy} className="shrink-0">
          <Plus className="size-4" /> Grup ekle
        </Button>
      </form>
    </Card>
  );
}

export default function Report({ course }) {
  const { data, error, loading, reload } = useApi(`/courses/${course.id}/report`);
  const info = useApi(`/courses/${course.id}`);
  const groups = info.data?.course.groups ?? [];
  const reloadAll = () => {
    info.reload();
    reload();
  };
  const setGroup = async (s, groupId) => {
    await api(`/courses/${course.id}/students/${s.id}/group`, { method: 'PUT', body: { groupId: groupId ? Number(groupId) : null } }).catch((e) => alert(e.message));
    reloadAll();
  };
  const [importing, setImporting] = useState(false);
  const [q, setQ] = useState('');
  const [detail, setDetail] = useState(null);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;

  const { students, totalTasks, closedSessions } = data;
  const limit = data.course.absence_limit;
  const needle = q.trim().toLocaleLowerCase('tr');
  const rows = students.filter((s) => !needle || s.name.toLocaleLowerCase('tr').includes(needle) || s.student_no?.includes(needle));

  const remove = async (s) => {
    if (!confirm(`${s.name} dersten çıkarılsın mı? Teslim ve yoklama kayıtları arşivde kalır.`)) return;
    await api(`/courses/${course.id}/students/${s.id}`, { method: 'DELETE' }).catch((e) => alert(e.message));
    reload();
  };

  return (
    <div>
      <GroupsManager course={course} groups={groups} onChange={reloadAll} />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Öğrenci ara (ad veya numara)" className="pl-9" />
        </div>
        <Button size="sm" onClick={() => setImporting(true)}>
          <FileSpreadsheet className="size-4" /> Excel’den öğrenci ekle
        </Button>
        <AttendanceExcelLink courseId={course.id} />
      </div>
      <p className="mb-3 text-sm text-slate-500">
        Toplam {totalTasks} görev · {closedSessions} tamamlanmış yoklama · {students.length} öğrenci. Devamsızlık, öğrencinin kendi grubuna açılan yoklamalara göre hesaplanır. Detay ve fotoğraflar için öğrenciye tıkla.
      </p>
      {students.length === 0 ? (
        <Empty icon={Users} title="Derse kayıtlı öğrenci yok">
          “Excel’den öğrenci ekle” ile listeni yükle ya da öğrencilere katılım kodunu paylaş: <b className="font-mono">{course.join_code}</b>
        </Empty>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2">Öğrenci</th>
                {groups.length > 0 && <th className="px-3 py-2">Grup</th>}
                <th className="px-3 py-2 text-center">Tamamlanan görev</th>
                <th className="px-3 py-2 text-center">Bekleyen</th>
                <th className="px-3 py-2 text-center">Reddedilen</th>
                <th className="px-3 py-2 text-center">Devamsızlık</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((s) => {
                const pct = totalTasks ? Math.round((s.approved_tasks / totalTasks) * 100) : 0;
                const overLimit = limit != null && s.absences >= limit;
                return (
                  <tr key={s.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setDetail(s)}>
                    <td className="px-4 py-2.5">
                      <div className="font-medium">{s.name}</div>
                      <div className="text-xs text-slate-500">{[s.student_no, classLabel(s.class_year)].filter(Boolean).join(' · ')}</div>
                    </td>
                    {groups.length > 0 && (
                      <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <Select aria-label={`${s.name}: grup`} value={s.group_id ?? ''} onChange={(e) => setGroup(s, e.target.value)} className={cx('w-auto py-1 text-xs', !s.group_id && 'text-amber-700')}>
                          <option value="">Grupsuz</option>
                          {groups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                        </Select>
                      </td>
                    )}
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="w-12 text-right tabular-nums">
                          {s.approved_tasks}/{totalTasks}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-center tabular-nums">{s.pending_submissions}</td>
                    <td className="px-3 py-2.5 text-center tabular-nums">{s.rejected_submissions}</td>
                    <td className={cx('px-3 py-2.5 text-center font-medium tabular-nums', overLimit && 'text-red-600')}>
                      {s.absences}
                      {limit != null && <span className="text-xs font-normal text-slate-500">/{limit}</span>}
                      <div className="text-[10px] font-normal text-slate-500">{s.total_sessions} yoklamadan</div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          remove(s);
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        title="Dersten çıkar"
                      >
                        <UserMinus className="size-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      {importing && <StudentImportModal course={{ ...course, groups }} onClose={() => setImporting(false)} onDone={reloadAll} />}
      {detail && <StudentDetail course={course} student={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}
