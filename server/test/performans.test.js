// Performans testi: kalabalık bir derste herkesin aynı anda QR okutması gibi gerçek yoğunluk anları.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { client, startServer } from './yardimci.js';

const N = 150;
let srv, admin, hoca, students;
const p95 = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.95)];
const timed = async (f) => {
  const t = performance.now();
  const r = await f();
  return { r, ms: performance.now() - t };
};
const note = (t, text) => t.diagnostic(text);

before(async () => {
  srv = await startServer(3996);
  admin = client(srv.origin);
  hoca = client(srv.origin);
  await admin('POST', '/auth/login', { email: 'admin@erciyes.edu.tr', password: 'admin123' });
  await hoca('POST', '/auth/login', { email: 'hoca@erciyes.edu.tr', password: 'hoca123' });
});
after(() => srv?.stop());

test(`PT-01 ${N} öğrenci Excel’den tek seferde eklenir (20 sn altında)`, async (t) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Öğrenci No', 'Ad Soyad', 'Sınıf'], ...Array.from({ length: N }, (_, i) => [String(1050000000 + i), `Öğrenci ${i}`, 2])]), 'L');
  const form = new FormData();
  form.append('file', new Blob([XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })]), 'liste.xlsx');
  form.append('courseId', '1');
  const { r, ms } = await timed(() => admin('POST', '/students/import', undefined, { form }));
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.counts.new, N);
  note(t, `${N} hesap ${(ms / 1000).toFixed(1)} sn`);
  assert.ok(ms < 20_000);
  const creds = XLSX.read(Buffer.from(r.body.credentialsXlsx, 'base64'));
  const rows = XLSX.utils.sheet_to_json(creds.Sheets['Geçici şifreler']);
  students = rows.map((x) => ({ no: String(x['Öğrenci no'] ?? x['Öğrenci No'] ?? x['Öğrenci numarası']), pw: x['Geçici şifre'], c: client(srv.origin) }));
});

test(`PT-02 ${N} öğrenci aynı anda giriş yapar (15 sn altında, hatasız)`, async (t) => {
  const { r, ms } = await timed(() => Promise.all(students.map((s) => s.c('POST', '/auth/login', { email: s.no, password: s.pw }))));
  assert.deepEqual([...new Set(r.map((x) => x.status))], [200]);
  note(t, `toplam ${(ms / 1000).toFixed(1)} sn`);
  assert.ok(ms < 15_000);
});

test(`PT-03 ${N} öğrenci aynı anda QR okutur (5 sn altında, kayıp ve tekrar yok)`, async (t) => {
  const s = (await hoca('POST', '/courses/1/attendance/sessions', {})).body.session;
  const { token } = (await hoca('GET', `/attendance/sessions/${s.id}/qr`)).body;
  const { r, ms } = await timed(() => Promise.all(students.map((x, i) => timed(() => x.c('POST', '/attendance/check-in', { sessionId: s.id, token, deviceId: 'cihaz-' + i, lat: 38.7056, lng: 35.5179, accuracy: 10 })))));
  assert.deepEqual([...new Set(r.map((x) => x.r.status))], [200]);
  const { sessions } = (await hoca('GET', '/courses/1/attendance')).body;
  assert.equal(sessions.find((x) => x.id === s.id).attended, N);
  note(t, `toplam ${(ms / 1000).toFixed(2)} sn, yanıtların %95’i ${Math.round(p95(r.map((x) => x.ms)))} ms içinde`);
  assert.ok(ms < 5_000);
});

test('PT-04 Sayfa verileri yoğunlukta hızlı gelir (%95’i 2 sn altında)', async (t) => {
  const urls = ['/courses', '/courses/1', '/courses/1/tasks', '/courses/1/attendance', '/feed'];
  const { r, ms } = await timed(() => Promise.all(students.flatMap((s) => urls.map((u) => timed(() => s.c('GET', u))))));
  assert.deepEqual([...new Set(r.map((x) => x.r.status))], [200]);
  note(t, `${r.length} istek ${(ms / 1000).toFixed(2)} sn (saniyede ${Math.round(r.length / (ms / 1000))}), %95’i ${Math.round(p95(r.map((x) => x.ms)))} ms içinde`);
  assert.ok(p95(r.map((x) => x.ms)) < 2_000);
});

test(`PT-05 ${N} öğrencili dersin raporu ve yoklama Excel’i 5 sn altında hazırlanır`, async (t) => {
  const { r, ms } = await timed(() => Promise.all([hoca('GET', '/courses/1/report'), hoca('GET', '/courses/1/attendance.xlsx')]));
  assert.deepEqual(r.map((x) => x.status), [200, 200]);
  note(t, `${Math.round(ms)} ms`);
  assert.ok(ms < 5_000);
});
