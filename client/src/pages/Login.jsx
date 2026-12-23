import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Plane } from 'lucide-react';
import { safeNext } from '../api';
import { useAuth } from '../auth';
import { Button, ErrorBox, Field, Input, cx } from '../components/ui';

export function AuthShell({ title, children, wide }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-sky-900 to-sky-700 px-4 py-10">
      <div className="mb-6 flex flex-col items-center text-white">
        <div className="mb-3 grid size-14 place-items-center rounded-2xl bg-white/15">
          <Plane className="size-8" />
        </div>
        <h1 className="text-2xl font-semibold">ERÜ Havacılık Fakültesi</h1>
        <p className="text-xs text-sky-200">Erciyes Üniversitesi · Havacılık ve Uzay Bilimleri Fakültesi</p>
      </div>
      <div className={cx('w-full rounded-2xl bg-white p-6 shadow-xl', wide ? 'max-w-xl' : 'max-w-sm')}>
        <h2 className="mb-4 text-lg font-semibold">{title}</h2>
        {children}
      </div>
      <p className="mt-5 flex gap-4 text-sm text-sky-100">
        <Link to="/kilavuz" className="hover:underline">Kullanım kılavuzu</Link>
        <Link to="/kvkk" className="hover:underline">KVKK Aydınlatma Metni</Link>
      </p>
    </div>
  );
}

export default function Login() {
  const { user, login } = useAuth();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const next = safeNext(params.get('next'));

  if (user) return <Navigate to={next} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      nav(next, { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Giriş yap">
      <form onSubmit={submit} className="space-y-4">
        <Field label="E-posta veya öğrenci numarası">
          <Input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        </Field>
        <Field label="Şifre">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        <ErrorBox error={error} />
        <Button type="submit" loading={busy} className="w-full">
          Giriş yap
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-slate-600">
        Öğrenci misin?{' '}
        <Link to={`/register${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-medium text-sky-700">
          Hesap oluştur
        </Link>
      </p>
    </AuthShell>
  );
}
