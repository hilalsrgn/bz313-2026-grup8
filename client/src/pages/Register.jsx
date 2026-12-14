import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { Button, ErrorBox, Field, Input } from '../components/ui';
import { AuthShell } from './Login';

export default function Register() {
  const { user, register } = useAuth();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ name: '', studentNo: '', email: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  if (user) return <Navigate to={params.get('next') || '/'} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register(form);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Öğrenci hesabı oluştur">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Ad soyad">
          <Input value={form.name} onChange={set('name')} autoComplete="name" required />
        </Field>
        <Field label="Öğrenci numarası">
          <Input value={form.studentNo} onChange={set('studentNo')} inputMode="numeric" required />
        </Field>
        <Field label="Okul e-postası">
          <Input type="email" value={form.email} onChange={set('email')} placeholder="1030...@erciyes.edu.tr" autoComplete="email" required />
        </Field>
        <Field label="Şifre" hint="En az 6 karakter">
          <Input type="password" value={form.password} onChange={set('password')} autoComplete="new-password" minLength={6} required />
        </Field>
        <ErrorBox error={error} />
        <Button type="submit" loading={busy} className="w-full">
          Kayıt ol
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-slate-600">
        Hesabın var mı?{' '}
        <Link to="/login" className="font-medium text-sky-700">
          Giriş yap
        </Link>
      </p>
    </AuthShell>
  );
}
