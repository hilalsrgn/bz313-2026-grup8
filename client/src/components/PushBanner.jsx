import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { enablePush, getSubscription, isIos, isStandalone, pushSupported } from '../push';
import { Button } from './ui';

/** Duyuru bildirimleri için abonelik çağrısı. Abone olunduysa veya kapatıldıysa görünmez. */
export default function PushBanner() {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const iosNeedsInstall = isIos() && !isStandalone();

  useEffect(() => {
    try {
      if (localStorage.getItem('rb_push_dismissed')) return;
    } catch {
      /* depolama yoksa göster */
    }
    if (iosNeedsInstall) return setShow(true);
    if (!pushSupported() || Notification.permission === 'denied') return;
    getSubscription()
      .then((s) => setShow(!s))
      .catch(() => {});
  }, [iosNeedsInstall]);

  if (!show) return null;

  const dismiss = () => {
    try {
      localStorage.setItem('rb_push_dismissed', '1');
    } catch {
      /* yoksay */
    }
    setShow(false);
  };

  const enable = async () => {
    setBusy(true);
    try {
      await enablePush();
      setShow(false);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-5 flex items-start gap-3 rounded-xl bg-sky-50 p-4 ring-1 ring-sky-200">
      <BellRing className="mt-0.5 size-5 shrink-0 text-sky-700" />
      <div className="flex-1 text-sm">
        <p className="font-medium text-sky-900">Duyuruları kaçırma</p>
        <p className="text-sky-800">
          {iosNeedsInstall
            ? 'iPhone’da bildirim almak için Safari’de Paylaş → “Ana Ekrana Ekle” ile uygulamayı yükle, sonra buradan bildirimi aç.'
            : 'Öğretim elemanlarının duyuru, görev ve anketleri telefonuna bildirim olarak gelsin.'}
        </p>
        {msg && <p className="mt-1 text-red-700">{msg}</p>}
        <div className="mt-3 flex gap-2">
          {!iosNeedsInstall && (
            <Button size="sm" onClick={enable} loading={busy}>
              Bildirimleri aç
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={dismiss}>
            Şimdi değil
          </Button>
        </div>
      </div>
    </div>
  );
}
