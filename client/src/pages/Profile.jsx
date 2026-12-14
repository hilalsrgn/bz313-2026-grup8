import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellOff, LogOut, Smartphone } from 'lucide-react';
import { useAuth } from '../auth';
import { disablePush, enablePush, getSubscription, isIos, isStandalone, pushSupported } from '../push';
import { Button, Card, ErrorBox } from '../components/ui';

export default function Profile() {
  const { user, logout } = useAuth();
  const [subscribed, setSubscribed] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const nav = useNavigate();

  const doLogout = async () => {
    setLeaving(true);
    await logout();
    nav('/login', { replace: true });
  };

  useEffect(() => {
    getSubscription()
      .then((s) => setSubscribed(!!s))
      .catch(() => setSubscribed(false));
  }, []);

  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      if (subscribed) {
        await disablePush();
        setSubscribed(false);
      } else {
        await enablePush();
        setSubscribed(true);
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-4">
      <Card>
        <div className="text-lg font-semibold">{user.name}</div>
        <div className="text-sm text-slate-500">{user.email}</div>
        {user.studentNo && <div className="text-sm text-slate-500">Öğrenci no: {user.studentNo}</div>}
      </Card>

      <Card>
        <h3 className="mb-1 flex items-center gap-2 font-semibold">
          <Bell className="size-5 text-sky-700" /> Bildirimler
        </h3>
        <p className="mb-3 text-sm text-slate-600">
          {user.role === 'student'
            ? 'Yeni duyuru, görev, anket ve görev kontrol sonuçların bu cihaza bildirim olarak gelir.'
            : 'Bu cihaza bildirim gönderilmesini açıp kapatabilirsin.'}
        </p>
        {!pushSupported() && !(isIos() && !isStandalone()) && (
          <p className="mb-3 text-sm text-amber-700">Bu tarayıcı anlık bildirimleri desteklemiyor.</p>
        )}
        <ErrorBox error={error} className="mb-3" />
        <Button variant={subscribed ? 'secondary' : 'primary'} onClick={toggle} loading={busy} disabled={subscribed === null} className="w-full">
          {subscribed ? (
            <>
              <BellOff className="size-4" /> Bildirimleri kapat
            </>
          ) : (
            <>
              <Bell className="size-4" /> Bildirimleri aç
            </>
          )}
        </Button>
      </Card>

      {!isStandalone() && (
        <Card>
          <h3 className="mb-1 flex items-center gap-2 font-semibold">
            <Smartphone className="size-5 text-sky-700" /> Uygulamayı yükle
          </h3>
          <p className="text-sm text-slate-600">
            {isIos()
              ? 'Safari’de alttaki Paylaş düğmesine dokun → “Ana Ekrana Ekle”. iPhone’da bildirimler yalnızca bu şekilde çalışır.'
              : 'Tarayıcı menüsünden “Uygulamayı yükle” / “Ana ekrana ekle” seçeneğiyle uygulamayı telefonuna kurabilirsin.'}
          </p>
        </Card>
      )}

      <Button variant="secondary" onClick={doLogout} loading={leaving} className="w-full">
        <LogOut className="size-4" /> Çıkış yap
      </Button>
    </div>
  );
}
