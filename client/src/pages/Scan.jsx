import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import jsQR from 'jsqr';
import { CameraOff, CheckCircle2, Loader2, MapPin, XCircle } from 'lucide-react';
import { api, getDeviceId } from '../api';
import { Button, Card, cx } from '../components/ui';

/** QR içeriğinden oturum ve token'ı çıkarır: https://.../scan?s=12&t=abc */
function parseQr(text) {
  try {
    const u = new URL(text);
    const s = u.searchParams.get('s');
    const t = u.searchParams.get('t');
    return s && t ? { s, t } : null;
  } catch {
    return null;
  }
}

export default function Scan() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const fromLink = params.get('s') && params.get('t');
  const [phase, setPhase] = useState(fromLink ? 'submitting' : 'scanning'); // scanning | submitting | success | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [camError, setCamError] = useState('');
  const [geo, setGeo] = useState({ state: 'waiting' });
  const posRef = useRef(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const started = useRef(false);

  // Konumu sayfa açılır açılmaz almaya başla (QR token'ı ~15-30 sn geçerli, GPS'i beklememek için)
  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setGeo({ state: 'error', message: 'Cihaz konum desteklemiyor' });
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (p) => {
        posRef.current = p;
        setGeo({ state: 'ok', accuracy: Math.round(p.coords.accuracy) });
      },
      (err) =>
        setGeo({
          state: 'error',
          message: err.code === 1 ? 'Konum izni verilmedi. Tarayıcı ayarlarından konuma izin ver.' : 'Konum alınamadı',
        }),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  const waitForPosition = (ms) =>
    new Promise((resolve) => {
      const t0 = Date.now();
      const check = () => {
        if (posRef.current || Date.now() - t0 > ms) resolve(posRef.current);
        else setTimeout(check, 200);
      };
      check();
    });

  const submit = useCallback(async (sessionId, token) => {
    setPhase('submitting');
    const p = await waitForPosition(8000);
    try {
      const r = await api('/attendance/check-in', {
        method: 'POST',
        body: {
          sessionId: Number(sessionId),
          token,
          lat: p?.coords.latitude,
          lng: p?.coords.longitude,
          accuracy: p?.coords.accuracy,
          deviceId: getDeviceId(),
        },
      });
      setResult(r);
      setPhase('success');
      navigator.vibrate?.(150);
    } catch (e) {
      setError(e.message);
      setPhase('error');
    }
  }, []);

  // Telefonun kendi kamerasıyla okutulan bağlantıdan gelindiyse doğrudan gönder
  useEffect(() => {
    if (fromLink && !started.current) {
      started.current = true;
      submit(params.get('s'), params.get('t'));
    }
  }, [fromLink, params, submit]);

  // Uygulama içi QR okuyucu
  useEffect(() => {
    if (phase !== 'scanning') return;
    let stream;
    let timer;
    let stopped = false;
    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    const tick = () => {
      if (stopped) return;
      const v = videoRef.current;
      if (v && v.readyState >= 2 && v.videoWidth) {
        const c = canvasRef.current;
        const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
        c.width = Math.round(v.videoWidth * scale);
        c.height = Math.round(v.videoHeight * scale);
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(v, 0, 0, c.width, c.height);
        const img = ctx.getImageData(0, 0, c.width, c.height);
        const code = jsQR(img.data, c.width, c.height, { inversionAttempts: 'dontInvert' });
        const parsed = code && parseQr(code.data);
        if (parsed) {
          stop();
          submit(parsed.s, parsed.t);
          return;
        }
      }
      timer = setTimeout(tick, 120);
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('insecure');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        tick();
      } catch (e) {
        setCamError(
          e.message === 'insecure'
            ? 'Kamera yalnızca güvenli bağlantıda (HTTPS) çalışır.'
            : 'Kameraya erişilemedi. Tarayıcı ayarlarından kamera izni ver veya QR’ı telefonun kamera uygulamasıyla okut.',
        );
      }
    })();
    return stop;
  }, [phase, submit]);

  const retry = () => {
    setError('');
    setResult(null);
    setCamError('');
    nav('/scan', { replace: true });
    setPhase('scanning');
  };

  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-1 text-xl font-semibold">QR ile yoklama</h1>
      <p className="mb-4 text-sm text-slate-500">Öğretim elemanının ekranındaki QR kodu kameraya göster.</p>

      <div
        className={cx(
          'mb-4 flex items-center gap-2 rounded-lg px-3 py-2 text-sm',
          geo.state === 'ok' ? 'bg-emerald-50 text-emerald-800' : geo.state === 'error' ? 'bg-red-50 text-red-800' : 'bg-slate-100 text-slate-600',
        )}
      >
        <MapPin className="size-4 shrink-0" />
        {geo.state === 'ok' && `Konum alındı (±${geo.accuracy} m)`}
        {geo.state === 'waiting' && 'Konum alınıyor…'}
        {geo.state === 'error' && geo.message}
      </div>

      {phase === 'scanning' &&
        (camError ? (
          <Card className="flex flex-col items-center gap-2 py-10 text-center text-sm text-slate-600">
            <CameraOff className="size-10 text-slate-400" />
            {camError}
          </Card>
        ) : (
          <div className="relative overflow-hidden rounded-2xl bg-black">
            <video ref={videoRef} playsInline muted className="aspect-square w-full object-cover" />
            <div className="pointer-events-none absolute inset-[15%] rounded-2xl border-4 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,.35)]" />
          </div>
        ))}
      <canvas ref={canvasRef} className="hidden" />

      {phase === 'submitting' && (
        <Card className="flex flex-col items-center gap-3 py-12">
          <Loader2 className="size-10 animate-spin text-sky-700" />
          <p className="font-medium">Yoklama doğrulanıyor…</p>
          <p className="text-sm text-slate-500">QR kod ve konum kontrol ediliyor</p>
        </Card>
      )}

      {phase === 'success' && (
        <Card className="flex flex-col items-center gap-2 bg-emerald-50 py-12 text-center ring-emerald-200">
          <CheckCircle2 className="size-16 text-emerald-600" />
          <p className="text-lg font-semibold text-emerald-800">{result?.already ? 'Yoklaman zaten alınmış' : 'Yoklaman alındı'}</p>
          <p className="text-sm text-emerald-700">{result?.courseName}</p>
          <p className="text-xs text-emerald-700">Konumun kampüs alanı içinde doğrulandı. Katılımın devam takibine işlendi.</p>
          <div className="mt-4 flex gap-2">
            {result?.courseId && (
              <Link to={`/courses/${result.courseId}?tab=yoklama`}>
                <Button>Devam durumum</Button>
              </Link>
            )}
            <Link to="/">
              <Button variant="secondary">Ana sayfa</Button>
            </Link>
          </div>
        </Card>
      )}

      {phase === 'error' && (
        <Card className="flex flex-col items-center gap-2 bg-red-50 py-10 text-center ring-red-200">
          <XCircle className="size-14 text-red-600" />
          <p className="text-lg font-semibold text-red-800">Yoklama alınamadı</p>
          <p className="text-sm text-red-700">{error}</p>
          <Button className="mt-4" onClick={retry}>
            Tekrar okut
          </Button>
        </Card>
      )}
    </div>
  );
}
