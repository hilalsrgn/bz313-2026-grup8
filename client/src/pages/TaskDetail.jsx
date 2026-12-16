import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Camera, CheckCircle2, FileText, ImagePlus, Pencil, Trash2, Upload } from 'lucide-react';
import { api, fileUrl, useApi } from '../api';
import { TaskFormModal } from '../components/TaskForms';
import ReviewModal from '../components/ReviewModal';
import SubmissionCard from '../components/SubmissionCard';
import { Button, Card, Empty, ErrorBox, Field, Input, Spinner, cx, fmtDate } from '../components/ui';

/** Telefondaki 5-8 MB fotoğrafı yüklemeden önce küçült (mobil veride hızlı yükleme). Sunucu ayrıca WebP'ye çevirir. */
async function compressImage(file, max = 2000, quality = 0.85) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
    return blob && blob.size < file.size ? new File([blob], 'gorev.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}

function UploadForm({ task, onUploaded }) {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  const pick = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setError(null);
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('photo', await compressImage(file));
      if (note) form.append('note', note);
      await api(`/tasks/${task.id}/submissions`, { method: 'POST', form });
      setFile(null);
      setPreview(null);
      setNote('');
      onUploaded();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-5">
      <h3 className="mb-3 font-semibold">Görevi teslim et</h3>
      {/* capture="environment": telefonda doğrudan arka kamera açılır */}
      <input ref={inputRef} type="file" accept="image/*" capture="environment" onChange={pick} className="hidden" />
      {preview ? (
        <div className="space-y-3">
          <img src={preview} alt="Önizleme" className="max-h-80 w-full rounded-lg bg-slate-100 object-contain" />
          <Field label="Not (isteğe bağlı)">
            <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Öğretim elemanına iletmek istediğin bir not" />
          </Field>
          <ErrorBox error={error} />
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => inputRef.current.click()} disabled={busy}>
              <Camera className="size-4" /> Yeniden çek
            </Button>
            <Button onClick={submit} loading={busy}>
              <Upload className="size-4" /> Gönder
            </Button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => inputRef.current.click()}
          className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-sky-300 bg-sky-50 py-10 text-sky-800 transition hover:bg-sky-100"
        >
          <Camera className="size-10" />
          <span className="font-medium">Fotoğraf çek</span>
          <span className="text-xs text-sky-700">Tamamladığın işi net görünecek şekilde fotoğrafla</span>
        </button>
      )}
    </Card>
  );
}

export default function TaskDetail() {
  const { courseId, taskId } = useParams();
  const { data, error, loading, reload } = useApi(`/tasks/${taskId}`);
  const [filter, setFilter] = useState('pending');
  const [active, setActive] = useState(null);
  const [editing, setEditing] = useState(false);
  const nav = useNavigate();

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const { task, course, isTeacher, submissions } = data;

  const approved = submissions.some((s) => s.status === 'approved');
  const hasPending = submissions.some((s) => s.status === 'pending');

  const withdraw = async (id) => {
    if (!confirm('Bu teslimi geri çekmek istiyor musun?')) return;
    try {
      await api(`/submissions/${id}`, { method: 'DELETE' });
      reload();
    } catch (e) {
      alert(e.message);
    }
  };

  const removeTask = async () => {
    if (!confirm('Bu görev silinsin mi? (Teslim yapılmış görevler arşiv için silinemez.)')) return;
    try {
      await api(`/tasks/${task.id}`, { method: 'DELETE' });
      nav(`/courses/${courseId}`);
    } catch (e) {
      alert(e.message);
    }
  };

  const shown = isTeacher ? submissions.filter((s) => filter === 'all' || s.status === filter) : submissions;
  const counts = { pending: 0, approved: 0, rejected: 0 };
  submissions.forEach((s) => counts[s.status]++);

  return (
    <div>
      <Link to={`/courses/${courseId}`} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        <ArrowLeft className="size-4" /> {course.name}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h1 className="text-xl font-semibold">
          {task.card_no && <span className="mr-2 font-mono text-base text-sky-700">{task.card_no}</span>}
          {task.title}
        </h1>
        {isTeacher && (
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Düzenle
            </Button>
            <Button size="sm" variant="secondary" onClick={removeTask} className="text-red-600" title="Görevi sil">
              <Trash2 className="size-4" />
            </Button>
          </div>
        )}
      </div>
      <p className="mb-1 text-xs text-slate-500">
        Yayın: {fmtDate(task.created_at)}
        {task.updated_at && <> · Güncelleme: {fmtDate(task.updated_at)}</>}
        {task.due_at && <> · Son tarih: {fmtDate(task.due_at)}</>}
      </p>
      {task.description && <p className="mb-3 whitespace-pre-wrap text-sm text-slate-700">{task.description}</p>}
      {task.pdf && (
        <a href={fileUrl(task.pdf)} target="_blank" rel="noreferrer" className="mb-5 inline-flex">
          <Button variant="secondary" size="sm">
            <FileText className="size-4 text-red-600" /> Görev kartını aç (PDF)
          </Button>
        </a>
      )}
      {!task.pdf && <div className="mb-5" />}
      {editing && (
        <TaskFormModal
          course={course}
          task={task}
          open
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            reload();
          }}
        />
      )}

      {!isTeacher && (
        <>
          {approved ? (
            <Card className="mb-5 flex items-center gap-3 bg-emerald-50 ring-emerald-200">
              <CheckCircle2 className="size-8 text-emerald-600" />
              <div>
                <div className="font-semibold text-emerald-800">Görev tamamlandı</div>
                <div className="text-sm text-emerald-700">Teslimin öğretim elemanı tarafından onaylandı ve arşivlendi.</div>
              </div>
            </Card>
          ) : hasPending ? (
            <Card className="mb-5 bg-amber-50 text-sm text-amber-800 ring-amber-200">
              Teslimin öğretim elemanının kontrolünü bekliyor. Sonuç bildirim olarak gelecek.
            </Card>
          ) : (
            <UploadForm task={task} onUploaded={reload} />
          )}
          <h2 className="mb-3 font-semibold">Teslim geçmişim</h2>
          {submissions.length === 0 ? (
            <Empty icon={ImagePlus} title="Henüz teslim yok" />
          ) : (
            <div className="space-y-3">
              {submissions.map((s, i) => (
                <SubmissionCard key={s.id} s={s} title={`Teslim #${submissions.length - i}`}>
                  {s.status === 'pending' && (
                    <button onClick={() => withdraw(s.id)} className="mt-2 text-xs font-medium text-red-600 hover:underline">
                      Geri çek
                    </button>
                  )}
                </SubmissionCard>
              ))}
            </div>
          )}
        </>
      )}

      {isTeacher && (
        <>
          <div className="mb-3 flex gap-1 rounded-xl bg-slate-200/70 p-1 text-sm">
            {[
              ['pending', `Bekleyen (${counts.pending})`],
              ['approved', `Onaylanan (${counts.approved})`],
              ['rejected', `Reddedilen (${counts.rejected})`],
              ['all', 'Tümü'],
            ].map(([k, label]) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={cx('flex-1 rounded-lg px-2 py-1.5 font-medium', filter === k ? 'bg-white text-sky-800 shadow-sm' : 'text-slate-600')}
              >
                {label}
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <Empty icon={ImagePlus} title="Bu filtrede teslim yok" />
          ) : (
            <div className="space-y-3">
              {shown.map((s) => (
                <SubmissionCard key={s.id} s={s} title={`${s.student_name} (${s.student_no})`}>
                  {s.status === 'pending' && (
                    <Button size="sm" className="mt-2" onClick={() => setActive({ ...s, task_title: task.title })}>
                      İncele ve karar ver
                    </Button>
                  )}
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
        </>
      )}
    </div>
  );
}
