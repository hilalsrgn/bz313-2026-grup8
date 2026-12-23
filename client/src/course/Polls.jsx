import { useState } from 'react';
import { BarChart3, ClipboardCheck, Link2, Lock, Plus, Trash2 } from 'lucide-react';
import { api, useApi } from '../api';
import { GoogleFormCard, LinkGoogleForm } from './GoogleForm';
import { SurveyBuilder, SurveyCard } from './Survey';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Modal, Spinner, cx, fmtDate } from '../components/ui';

function NewPoll({ course, open, onClose, onCreated }) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/courses/${course.id}/polls`, { method: 'POST', body: { question, options } });
      setQuestion('');
      setOptions(['', '']);
      onCreated();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Hızlı oylama (tek soru)">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Soru">
          <Input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} required />
        </Field>
        <div className="space-y-2">
          <span className="block text-sm font-medium text-slate-700">Seçenekler</span>
          {options.map((o, i) => (
            <div key={i} className="flex gap-2">
              <Input value={o} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`Seçenek ${i + 1}`} maxLength={200} />
              {options.length > 2 && (
                <button type="button" onClick={() => setOptions(options.filter((_, j) => j !== i))} className="rounded-lg px-2 text-slate-400 hover:bg-slate-100 hover:text-red-600" aria-label="Sil">
                  <Trash2 className="size-4" />
                </button>
              )}
            </div>
          ))}
          {options.length < 10 && (
            <Button size="sm" variant="ghost" onClick={() => setOptions([...options, ''])}>
              <Plus className="size-4" /> Seçenek ekle
            </Button>
          )}
        </div>
        <ErrorBox error={error} />
        <Button type="submit" loading={busy} className="w-full">
          Anketi yayınla
        </Button>
      </form>
    </Modal>
  );
}

function PollCard({ poll, isTeacher, enrolled, onChange }) {
  const [choice, setChoice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const showResults = poll.totalVotes !== null;
  const canVote = !isTeacher && poll.myVote === null && !poll.closed;

  const act = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChange();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <div className="mb-1 flex items-center justify-between gap-2 text-xs text-slate-500">
        <span>{fmtDate(poll.created_at, true)}</span>
        {poll.closed ? <Badge><Lock className="size-3" /> Kapandı</Badge> : <Badge tone="blue">Açık</Badge>}
      </div>
      <h3 className="mb-3 font-semibold">{poll.question}</h3>
      <div className="space-y-2">
        {poll.options.map((o) => {
          const pct = showResults && poll.totalVotes ? Math.round((o.votes / poll.totalVotes) * 100) : 0;
          if (canVote) {
            return (
              <label key={o.id} className={cx('flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ring-1', choice === o.id ? 'bg-sky-50 ring-sky-400' : 'ring-slate-200')}>
                <input type="radio" name={`poll-${poll.id}`} checked={choice === o.id} onChange={() => setChoice(o.id)} className="accent-sky-700" />
                <span className="text-sm">{o.text}</span>
              </label>
            );
          }
          return (
            <div key={o.id} className="relative overflow-hidden rounded-lg px-3 py-2 ring-1 ring-slate-200">
              <div className={cx('absolute inset-y-0 left-0', poll.myVote === o.id ? 'bg-sky-200' : 'bg-slate-100')} style={{ width: `${pct}%` }} />
              <div className="relative flex justify-between gap-2 text-sm">
                <span>
                  {o.text} {poll.myVote === o.id && <span className="text-xs text-sky-700">(senin oyun)</span>}
                </span>
                {showResults && (
                  <span className="font-medium tabular-nums">
                    %{pct} <span className="text-xs text-slate-500">({o.votes})</span>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <ErrorBox error={error} className="mt-3" />
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="text-xs text-slate-500">
          {showResults ? `${poll.totalVotes}${isTeacher ? ` / ${enrolled}` : ''} oy` : 'Sonuçlar oy verdikten sonra görünür'}
        </span>
        {canVote && (
          <Button size="sm" disabled={!choice} loading={busy} onClick={() => act(() => api(`/polls/${poll.id}/vote`, { method: 'POST', body: { optionId: choice } }))}>
            Oy ver
          </Button>
        )}
        {isTeacher && !poll.closed && (
          <Button size="sm" variant="secondary" loading={busy} onClick={() => act(() => api(`/polls/${poll.id}/close`, { method: 'POST' }))}>
            Anketi kapat
          </Button>
        )}
      </div>
    </Card>
  );
}

export default function Polls({ course }) {
  const { data, error, loading, reload } = useApi(`/courses/${course.id}/polls`);
  const [creating, setCreating] = useState(false);
  const [surveying, setSurveying] = useState(false);
  const [linking, setLinking] = useState(false);
  return (
    <div>
      {course.isTeacher && (
        <div className="mb-3 flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> Hızlı oylama
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setLinking(true)}>
            <Link2 className="size-4" /> Google Forms bağlantısı ekle
          </Button>
          <Button size="sm" onClick={() => setSurveying(true)}>
            <ClipboardCheck className="size-4" /> Değerlendirme anketi oluştur
          </Button>
        </div>
      )}
      {loading ? (
        <Spinner />
      ) : (
        <>
          <ErrorBox error={error} />
          {data?.polls.length === 0 && <Empty icon={BarChart3} title="Henüz anket yok" />}
          <div className="space-y-3">
            {data?.polls.map((p) =>
              p.kind === 'gform' ? (
                <GoogleFormCard key={p.id} poll={p} isTeacher={course.isTeacher} onChange={reload} />
              ) : p.kind === 'survey' ? (
                <SurveyCard key={p.id} poll={p} isTeacher={course.isTeacher} enrolled={data.enrolled} onChange={reload} />
              ) : (
                <PollCard key={p.id} poll={p} isTeacher={course.isTeacher} enrolled={data.enrolled} onChange={reload} />
              ),
            )}
          </div>
        </>
      )}
      {surveying && (
        <SurveyBuilder
          course={course}
          onClose={() => setSurveying(false)}
          onLinkForm={() => {
            setSurveying(false);
            setLinking(true);
          }}
          onCreated={() => {
            setSurveying(false);
            reload();
          }}
        />
      )}
      {linking && (
        <LinkGoogleForm
          course={course}
          onClose={() => setLinking(false)}
          onCreated={() => {
            setLinking(false);
            reload();
          }}
        />
      )}
      <NewPoll course={course} open={creating} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); reload(); }} />
    </div>
  );
}
