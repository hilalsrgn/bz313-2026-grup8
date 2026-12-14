import { useState } from 'react';
import { Megaphone, Send } from 'lucide-react';
import { api, useApi } from '../api';
import { Button, Card, Empty, ErrorBox, Field, Input, Spinner, Textarea, fmtDate } from '../components/ui';

function Composer({ course, onPosted }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/courses/${course.id}/announcements`, { method: 'POST', body: { title, body } });
      setTitle('');
      setBody('');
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
        <Field label="Başlık">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} required />
        </Field>
        <Field label="Duyuru">
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={5000} required />
        </Field>
        <ErrorBox error={error} />
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">Tüm öğrencilere anlık bildirim gider. Duyurular yanıta kapalıdır.</span>
          <Button type="submit" loading={busy}>
            <Send className="size-4" /> Yayınla
          </Button>
        </div>
      </form>
    </Card>
  );
}

export default function Announcements({ course }) {
  const { data, error, loading, reload } = useApi(`/courses/${course.id}/announcements`);
  return (
    <div>
      {course.isTeacher && <Composer course={course} onPosted={reload} />}
      {loading ? (
        <Spinner />
      ) : (
        <>
          <ErrorBox error={error} />
          {data?.announcements.length === 0 && <Empty icon={Megaphone} title="Henüz duyuru yok" />}
          <div className="space-y-3">
            {data?.announcements.map((a) => (
              <Card key={a.id}>
                <div className="mb-1 flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>{a.author_name}</span>
                  <span>{fmtDate(a.created_at, true)}</span>
                </div>
                <h3 className="font-semibold">{a.title}</h3>
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{a.body}</p>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
