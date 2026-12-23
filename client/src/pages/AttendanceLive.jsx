import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { ArrowLeft, Expand, MapPin, ShieldAlert, Square, UserPlus, X } from 'lucide-react';
import { api, useApi } from '../api';
import { Badge, Button, Card, ErrorBox, Select, Spinner, fmtDate } from '../components/ui';

/** Hocanın ekranı: 15 sn'de yenilenen dinamik QR + canlı katılım listesi (süre sunucudan gelir) */
export default function AttendanceLive() {
  const { sessionId } = useParams();
  const { data, error, loading, reload } = useApi(`/attendance/sessions/${sessionId}`);
  const [qr, setQr] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [manual, setManual] = useState('');
  const qrBox = useRef(null);
  const live = data && !data.session.ended_at && !data.session.expired;

  // Katılım listesini canlı tut
  useEffect(() => {
    if (!live) return;
    const t = setInterval(reload, 3000);
    return () => clearInterval(t);
  }, [live, reload]);

  // QR'ı her pencere bitiminde yenile (token sunucuda üretilir)
  useEffect(() => {
    if (!live) return;
    let timer;
    let cancelled = false;
    const fetchQr = async () => {
      try {
        const q = await api(`/attendance/sessions/${sessionId}/qr`);
        const url = `${location.origin}/scan?s=${sessionId}&t=${encodeURIComponent(q.token)}`;
        const dataUrl = await QRCode.toDataURL(url, { width: 720, margin: 1, errorCorrectionLevel: 'M' });
        if (cancelled) return;
        setQr({ dataUrl, expiresAt: Date.now() + q.expiresInMs, stepMs: q.stepMs ?? 15000 });
        timer = setTimeout(fetchQr, q.expiresInMs + 60);
      } catch (e) {
        if (e.status === 410) return reload();
        timer = setTimeout(fetchQr, 1500);
      }
    };
    fetchQr();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [live, sessionId, reload]);

  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [live]);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const { session, course, group, records, absent, attempts } = data;
  const total = records.length + absent.length;
  const remaining = qr ? Math.max(0, qr.expiresAt - now) : 0;

  const end = async () => {
    if (!confirm('Yoklamayı bitirmek istiyor musun? Okutmayan öğrenciler devamsız sayılır.')) return;
    await api(`/attendance/sessions/${session.id}/end`, { method: 'POST' }).catch((e) => alert(e.message));
    reload();
  };
  const addManual = async () => {
    if (!manual) return;
    await api(`/attendance/sessions/${session.id}/manual`, { method: 'POST', body: { studentId: Number(manual) } }).catch((e) => alert(e.message));
    setManual('');
    reload();
  };
  const setLessonNo = async (e) => {
    await api(`/attendance/sessions/${session.id}`, { method: 'PUT', body: { lessonNo: Number(e.target.value) } }).catch((err) => alert(err.message));
    reload();
  };
  const removeRecord = async (r) => {
    if (!confirm(`${r.name} yoklamadan çıkarılsın mı?`)) return;
    await api(`/attendance/sessions/${session.id}/records/${r.student_id}`, { method: 'DELETE' }).catch((e) => alert(e.message));
    reload();
  };

  return (
    <div>
      <Link to={`/courses/${course.id}?tab=yoklama`} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        <ArrowLeft className="size-4" /> {course.name}
      </Link>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">
            Yoklama · {fmtDate(session.started_at, true)}
            {group && <span className="ml-2 rounded-full bg-sky-100 px-2 py-0.5 align-middle text-sm font-medium text-sky-800">Yalnızca {group.name}</span>}
          </h1>
          <label className="my-1 flex items-center gap-2 whitespace-nowrap text-sm text-slate-600">
            Bu günün
            <Select aria-label="Bu günün kaçıncı yoklaması" value={session.lesson_no ?? 1} onChange={setLessonNo} className="!w-auto py-1">
              {Array.from({ length: Math.max(session.lesson_no ?? 1, Math.min(12, Math.max(2, course.weekly_hours ?? 4))) }, (_, i) => (
                <option key={i} value={i + 1}>{i + 1}. yoklaması</option>
              ))}
            </Select>
          </label>
          <p className="flex items-center gap-1 text-sm text-slate-500">
            {session.lat != null ? (
              <>
                <MapPin className="size-4" /> Konum doğrulaması açık · 3 binayı kapsayan kampüs çemberi ({session.radius_m} m)
              </>
            ) : (
              'Konum doğrulaması kapalı (yalnızca dinamik QR)'
            )}
          </p>
        </div>
        {live ? (
          <Button variant="danger" onClick={end}>
            <Square className="size-4" /> Yoklamayı bitir
          </Button>
        ) : (
          <Badge>Kapandı{session.ended_at ? ` · ${fmtDate(session.ended_at)}` : ' (süre doldu)'}</Badge>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {live && (
          <Card className="flex flex-col items-center">
            <div ref={qrBox} className="flex w-full flex-col items-center justify-center bg-white p-2">
              {qr ? <img src={qr.dataUrl} alt="Yoklama QR kodu" className="aspect-square w-full max-w-[min(80vh,640px)]" /> : <Spinner />}
              <div className="mt-3 h-2 w-full max-w-md overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-sky-600 transition-[width] duration-200 ease-linear" style={{ width: `${(remaining / (qr?.stepMs ?? 15000)) * 100}%` }} />
              </div>
              <p className="mt-2 text-sm text-slate-500">Kod {Math.ceil(remaining / 1000)} sn içinde yenilenecek</p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-sky-800">
                {records.length} / {total}
              </p>
            </div>
            <Button variant="secondary" size="sm" className="mt-3" onClick={() => qrBox.current?.requestFullscreen?.()}>
              <Expand className="size-4" /> Tam ekran (projeksiyon)
            </Button>
          </Card>
        )}

        <div className="space-y-5">
          <Card className="p-0">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <h3 className="font-semibold">Katılanlar ({records.length})</h3>
            </div>
            <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {records.length === 0 && <p className="px-4 py-6 text-center text-sm text-slate-500">Henüz kimse okutmadı</p>}
              {records.map((r) => (
                <div key={r.student_id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <div className="flex-1">
                    <div className="font-medium">{r.name}</div>
                    <div className="text-xs text-slate-500">
                      {r.student_no} · {fmtDate(r.created_at)}
                    </div>
                  </div>
                  {r.method === 'manual' ? (
                    <Badge tone="amber">Manuel</Badge>
                  ) : r.distance_m != null ? (
                    <Badge tone="green">{r.distance_m} m</Badge>
                  ) : (
                    <Badge tone="green">QR</Badge>
                  )}
                  <button onClick={() => removeRecord(r)} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Çıkar">
                    <X className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          </Card>

          {absent.length > 0 && (
            <Card>
              <h3 className="mb-2 font-semibold">Gelmeyenler ({absent.length})</h3>
              <p className="mb-3 text-sm text-slate-600">{absent.map((a) => a.name).join(', ')}</p>
              <div className="flex gap-2">
                <Select aria-label="Elle eklenecek öğrenci" value={manual} onChange={(e) => setManual(e.target.value)}>
                  <option value="">GPS sorunu yaşayanı elle ekle…</option>
                  {absent.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.student_no})
                    </option>
                  ))}
                </Select>
                <Button variant="secondary" onClick={addManual} disabled={!manual}>
                  <UserPlus className="size-4" />
                </Button>
              </div>
            </Card>
          )}

          {attempts.length > 0 && (
            <Card className="ring-red-200">
              <h3 className="mb-2 flex items-center gap-2 font-semibold text-red-700">
                <ShieldAlert className="size-5" /> Reddedilen denemeler ({attempts.length})
              </h3>
              <div className="divide-y divide-slate-100 text-sm">
                {attempts.map((a) => (
                  <div key={a.id} className="flex justify-between gap-2 py-1.5">
                    <span>
                      {a.name} <span className="text-xs text-slate-500">{a.student_no}</span>
                    </span>
                    <span className="text-xs text-red-700">
                      {a.reason}
                      {a.distance_m != null && ` (${a.distance_m} m)`} · {fmtDate(a.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
