import { useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { KvkkAck, useKvkk } from '../components/Kvkk';
import { Button, ClassSelect, ErrorBox, Field, Input } from '../components/ui';
import { AuthShell } from './Login';

export const needsOnboarding = (u) => Boolean(u && (u.needsKvkk || u.needsClass || u.needsPassword));

/** İlk girişte (ya da KVKK metni değişince) tamamlanması gereken adımlar */
export default function Onboarding() {
  const { user, setUser, logout } = useAuth();
  const kvkk = useKvkk();
  const [ack, setAck] = useState(false);
  const [year, setYear] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (user.needsPassword && password !== again) return setError(new Error('Şifreler aynı değil'));
    setBusy(true);
    setError(null);
    try {
      const d = await api('/account/complete', {
        method: 'POST',
        body: {
          ...(user.needsKvkk && { kvkkVersion: kvkk.data?.version }),
          ...(user.needsClass && { classYear: Number(year) }),
          ...(user.needsPassword && { password }),
        },
      });
      setUser(d.user);
    } catch (err) {
      setError(err);
      if (err.status === 409) {
        setAck(false);
        kvkk.reload();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title={`Hoş geldin, ${user.name}`} wide={user.needsKvkk}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600">Devam etmeden önce aşağıdaki bilgileri tamamla.</p>
        {user.needsPassword && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Yeni şifre" hint="Geçici şifrenin yerine geçer, en az 6 karakter">
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={6} required />
            </Field>
            <Field label="Yeni şifre (tekrar)">
              <Input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" minLength={6} required />
            </Field>
          </div>
        )}
        {user.needsClass && (
          <Field label="Sınıfın" hint="Sınıfına özel duyuruları görebilmen için gerekli. Her yıl kendiliğinden güncellenir.">
            <ClassSelect value={year} onChange={setYear} required />
          </Field>
        )}
        {user.needsKvkk && <KvkkAck kvkk={kvkk} checked={ack} onChange={setAck} />}
        <ErrorBox error={error} />
        <Button type="submit" loading={busy} disabled={user.needsKvkk && !ack} className="w-full">
          Devam et
        </Button>
        <Button variant="ghost" onClick={logout} className="w-full">
          Çıkış yap
        </Button>
      </form>
    </AuthShell>
  );
}
