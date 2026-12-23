import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { safeNext } from '../api';
import { useAuth } from '../auth';
import { KvkkAck, useKvkk } from '../components/Kvkk';
import { Button, ClassSelect, ErrorBox, Field, Input } from '../components/ui';
import { AuthShell } from './Login';

export default function Register() {
  const { user, register } = useAuth();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ name: '', studentNo: '', classYear: '', email: '', password: '' });
  const kvkk = useKvkk();
  const [ack, setAck] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  if (user) return <Navigate to={safeNext(params.get('next'))} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register({ ...form, classYear: Number(form.classYear), kvkkVersion: ack ? kvkk.data?.version : undefined });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Öğrenci hesabı oluştur" wide>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Ad soyad">
          <Input value={form.name} onChange={set('name')} autoComplete="name" required />
        </Field>
        <Field label="Öğrenci numarası">
          <Input value={form.studentNo} onChange={set('studentNo')} inputMode="numeric" required />
        </Field>
        <Field label="Sınıf" hint="Sınıfına yapılan duyuruları görmen için">
          <ClassSelect value={form.classYear} onChange={(classYear) => setForm((f) => ({ ...f, classYear }))} required />
        </Field>
        <Field label="Okul e-postası">
          <Input type="email" value={form.email} onChange={set('email')} placeholder="1030...@erciyes.edu.tr" autoComplete="email" required />
        </Field>
        <Field label="Şifre" hint="En az 6 karakter">
          <Input type="password" value={form.password} onChange={set('password')} autoComplete="new-password" minLength={6} required />
        </Field>
        <KvkkAck kvkk={kvkk} checked={ack} onChange={setAck} />
        <ErrorBox error={error} />
        <Button type="submit" loading={busy} disabled={!ack} className="w-full">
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
