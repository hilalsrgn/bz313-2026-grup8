// Güvenlik testleri: siteye saldıran biri gibi davranır; her denemenin reddedilmesi beklenir.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import { allRoutes, client, startServer } from './yardimci.js';

sharp.cache(false);
const PORT = 3998;
let srv, anon, hoca, hoca2, ayse, mehmet, admin;
let taskId, photo, thumb, subId;
const login = async (email, password) => {
  const c = client(srv.origin);
  const r = await c('POST', '/auth/login', { email, password });
  assert.equal(r.status, 200, r.text);
  return c;
};
const db = (fn) => {
  const d = new DatabaseSync(path.join(srv.dataDir, 'havacilik.db'), { readOnly: true });
  try {
    return fn(d);
  } finally {
    d.close();
  }
};

before(async () => {
  srv = await startServer(PORT);
  anon = client(srv.origin);
  [hoca, ayse, mehmet, admin] = await Promise.all([
    login('hoca@erciyes.edu.tr', 'hoca123'), login('1030000001', 'ogrenci123'),
    login('1030000002', 'ogrenci123'), login('admin@erciyes.edu.tr', 'admin123'),
  ]);
  await admin('POST', '/admin/users', { role: 'teacher', name: 'Başka Hoca', email: 'hoca2@erciyes.edu.tr', password: 'hoca2222' });
  hoca2 = await login('hoca2@erciyes.edu.tr', 'hoca2222');
  taskId = (await hoca('GET', '/courses/1/tasks')).body.tasks[0].id;
  const form = new FormData();
  form.append('photo', new Blob([await sharp({ create: { width: 80, height: 60, channels: 3, background: '#336699' } }).jpeg().toBuffer()], { type: 'image/jpeg' }), 'a.jpg');
  const s = (await ayse('POST', `/tasks/${taskId}/submissions`, undefined, { form })).body.submission;
  ({ photo, thumb, id: subId } = s);
});
after(() => srv?.stop());

test('GT-01 Oturum açmadan hiçbir veriye ulaşılamaz', async () => {
  const routes = allRoutes();
  assert.ok(routes.length > 60, `uçlar bulunamadı: ${routes.length}`);
  for (const r of routes) assert.equal((await anon(r.method, r.url, r.method === 'GET' ? undefined : {})).status, 401, `${r.method} ${r.url}`);
});

test('GT-02 Öğrenci ve öğretim elemanı yönetici işlemlerini yapamaz', async () => {
  const routes = allRoutes().filter((r) => r.url.startsWith('/admin'));
  assert.ok(routes.length > 10);
  for (const r of routes) {
    for (const [who, c] of [['öğrenci', ayse], ['öğretim elemanı', hoca]]) {
      assert.equal((await c(r.method, r.url, r.method === 'GET' ? undefined : {})).status, 403, `${who}: ${r.method} ${r.url}`);
    }
  }
});

test('GT-03 Öğrenci kendini yönetici yapamaz, öğretim elemanı işlemi yapamaz', async () => {
  const c = client(srv.origin);
  const r = await c('POST', '/auth/register', { name: 'Sahte', email: 'sahte@erciyes.edu.tr', studentNo: '666', password: 'secret1', classYear: 1, kvkkVersion: 1, role: 'admin', id: 1 });
  assert.equal(r.status, 201);
  assert.equal(r.body.user.role, 'student');
  await ayse('POST', '/account/complete', { role: 'admin', classYear: 2 });
  assert.equal((await ayse('GET', '/auth/me')).body.user.role, 'student');
  for (const [m, u, b] of [
    ['POST', '/courses', { name: 'x' }], ['PUT', '/courses/1', { name: 'x' }], ['DELETE', '/courses/1'],
    ['GET', '/courses/1/students'], ['GET', '/courses/1/report'], ['GET', '/courses/1/report.csv'], ['GET', '/courses/1/attendance.xlsx'],
    ['POST', '/courses/1/tasks', { title: 'x' }], ['DELETE', `/tasks/${taskId}`], ['POST', `/submissions/${subId}/review`, { status: 'approved' }],
    ['POST', '/courses/1/attendance/sessions', {}], ['POST', '/announcements', { title: 'x', body: 'x', audience: 'all' }],
    ['POST', '/courses/1/polls', { question: 'x', options: ['a', 'b'] }], ['POST', '/students/import', {}],
  ]) assert.equal((await ayse(m, u, b)).status, 403, `${m} ${u}`);
});

test('GT-04 Öğrenci başka öğrencinin verisine ulaşamaz', async () => {
  for (const f of [photo, thumb]) {
    assert.equal((await ayse('GET', `/files/${f}`)).status, 200, 'kendi fotoğrafı açılır');
    assert.equal((await hoca('GET', `/files/${f}`)).status, 200, 'dersin öğretim elemanı görür');
    assert.equal((await mehmet('GET', `/files/${f}`)).status, 403, 'başka öğrenci');
    assert.equal((await hoca2('GET', `/files/${f}`)).status, 403, 'dersle ilgisi olmayan öğretim elemanı');
  }
  const ayseId = (await ayse('GET', '/auth/me')).body.user.id;
  assert.equal((await mehmet('GET', `/courses/1/students/${ayseId}/submissions`)).status, 403);
  assert.equal((await mehmet('DELETE', `/submissions/${subId}`)).status, 404);
  assert.ok(!(await mehmet('GET', `/tasks/${taskId}`)).text.includes(photo), 'görev ekranında başkasının teslimi görünmez');
  assert.equal((await ayse('GET', `/files/${photo}`)).status, 200, 'teslim duruyor');
});

test('GT-05 Öğretim elemanı başkasının dersine erişemez', async () => {
  for (const [m, u, b] of [
    ['GET', '/courses/1'], ['PUT', '/courses/1', { name: 'x' }], ['DELETE', '/courses/1'], ['GET', '/courses/1/students'],
    ['GET', '/courses/1/report.csv'], ['GET', '/courses/1/attendance.xlsx'], ['GET', '/courses/1/submissions'], ['POST', '/courses/1/tasks', { title: 'x' }],
    ['PUT', `/tasks/${taskId}`, { title: 'x' }], ['DELETE', `/tasks/${taskId}`], ['POST', `/submissions/${subId}/review`, { status: 'approved' }],
    ['POST', '/courses/1/attendance/sessions', {}], ['POST', '/announcements', { title: 'x', body: 'x', audience: 'courses', courseIds: [1] }],
  ]) assert.equal((await hoca2(m, u, b)).status, 403, `${m} ${u}`);
});

test('GT-06 SQL injection denemeleri işe yaramaz', async () => {
  const before = db((d) => d.prepare('SELECT COUNT(*) n FROM users').get().n);
  const attacks = [`' OR '1'='1`, `' OR 1=1 --`, `admin@erciyes.edu.tr' --`, `'; DROP TABLE users; --`, `' UNION SELECT * FROM users --`];
  for (const a of attacks) {
    assert.equal((await anon('POST', '/auth/login', { email: a, password: a })).status, 401, a);
    const s = await admin('GET', `/admin/users?q=${encodeURIComponent(a)}`);
    assert.equal(s.status, 200);
    assert.equal(s.body.users.length, 0, a);
    assert.equal((await ayse('POST', '/courses/join', { joinCode: a })).status >= 400, true);
  }
  assert.equal((await anon('POST', '/auth/login', { email: { $ne: null }, password: { $ne: null } })).status, 401, 'nesne gönderme');
  for (const id of ['1 OR 1=1', "1'", '1;DROP TABLE users', '-1', '1e999']) assert.equal((await hoca('GET', `/courses/${encodeURIComponent(id)}`)).status, 400, id);
  const text = `Robert'); DROP TABLE users;--`;
  const c = await hoca2('POST', '/courses', { name: text });
  assert.equal(c.body.course.name, text, 'metin olduğu gibi saklanır, komut olarak çalışmaz');
  assert.equal(db((d) => d.prepare('SELECT COUNT(*) n FROM users').get().n), before);
});

test('GT-07 Sahte veya değiştirilmiş oturum anahtarı kabul edilmez', async () => {
  const token = ayse.cookie().split('=')[1];
  const [h, p, s] = token.split('.');
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = JSON.parse(Buffer.from(p, 'base64url'));
  for (const [name, t] of Object.entries({
    'başka anahtarla imzalı': jwt.sign({ ...body, uid: 1 }, 'tahmin'),
    'imzasız (alg none)': `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ ...body, uid: 1 })}.`,
    'kullanıcı numarası değiştirilmiş': `${h}.${b64({ ...body, uid: 1 })}.${s}`,
    bozuk: 'abc.def.ghi',
  })) assert.equal((await client(srv.origin, `rb_session=${t}`)('GET', '/courses')).status, 401, name);
});

test('GT-08 Şifreler açık saklanmaz, hiçbir yanıtta gizli bilgi dönmez', async () => {
  const hashes = db((d) => d.prepare('SELECT password_hash h FROM users').all()).map((x) => x.h);
  for (const h of hashes) assert.match(h, /^\$2[aby]\$/);
  const s = (await hoca('POST', '/courses/1/attendance/sessions', {})).body.session;
  const secret = db((d) => d.prepare('SELECT secret FROM attendance_sessions WHERE id = ?').get(s.id).secret);
  for (const [c, urls] of [
    [admin, ['/auth/me', '/admin/users', '/admin/overview', '/admin/settings', '/admin/courses', '/admin/attendance', '/admin/tasks', '/admin/submissions']],
    [hoca, ['/auth/me', '/courses', '/courses/1', '/courses/1/students', '/courses/1/report', '/courses/1/attendance', `/attendance/sessions/${s.id}`, `/attendance/sessions/${s.id}/qr`, '/config']],
    [ayse, ['/auth/me', '/courses', '/courses/1', '/courses/1/attendance', '/courses/1/tasks', `/tasks/${taskId}`]],
  ]) {
    for (const u of urls) {
      const r = await c('GET', u);
      assert.equal(r.status, 200, u);
      assert.ok(!/password|\$2[aby]\$/i.test(r.text.replace(/needsPassword/g, '')), `şifre bilgisi: ${u}`);
      assert.ok(!r.text.includes(secret), `QR sırrı: ${u}`);
    }
  }
  assert.equal((await ayse('GET', `/attendance/sessions/${s.id}/qr`)).status, 403, 'öğrenci QR kodunu sunucudan isteyemez');
  assert.equal((await ayse('POST', '/attendance/check-in', { sessionId: s.id, token: 'tahmin', deviceId: 'x', lat: 38.7056, lng: 35.5179 })).status, 400);
  await hoca('POST', `/attendance/sessions/${s.id}/end`);
});

test('GT-09 Sunucu dosyalarına adresten ulaşılamaz', async () => {
  // fetch "../" kısmını kendisi temizler; ham istek gönderilir
  const raw = (p) => new Promise((ok, no) => {
    http.get({ port: PORT, path: p, headers: { cookie: hoca.cookie() } }, (res) => {
      let t = '';
      res.on('data', (d) => (t += d)).on('end', () => ok({ status: res.statusCode, text: t }));
    }).on('error', no);
  });
  for (const p of [
    '/../server/data/secrets.json', '/..%2f..%2fserver%2fdata%2fsecrets.json', '/%2e%2e/%2e%2e/server/src/config.js', '/..%5c..%5cpackage.json',
    '/api/files/..%2fsecrets.json', '/api/files/..%5c..%5chavacilik.db', '/api/files/%2e%2e%2fsecrets.json', '/server/data/havacilik.db', '/.env',
  ]) {
    const r = await raw(p);
    assert.ok(!/jwtSecret|SQLite format|workspaces|QR_STEP_MS/.test(r.text), p);
    if (p.startsWith('/api')) assert.equal(r.status, 404, p);
  }
});

test('GT-10 Hata mesajları sunucu bilgisi sızdırmaz', async () => {
  const bad = await anon('POST', '/auth/login', '{bozuk json');
  assert.equal(bad.status, 400);
  for (const r of [bad, await hoca('GET', '/courses/999999'), await hoca('GET', '/olmayan'), await hoca('POST', '/courses', { name: ['x'] })]) {
    assert.ok(r.status >= 400 && r.status < 500, String(r.status));
    assert.ok(!/node_modules|at \w+ \(|\.js:\d+|SQLITE|C:\\/.test(r.text), r.text);
  }
  assert.equal((await anon('GET', '/auth/me')).headers.get('x-powered-by'), null);
});

test('GT-11 Zararlı veya çok büyük dosya yüklenemez', async () => {
  const send = (c, url, field, buf, type, name) => {
    const form = new FormData();
    form.append(field, new Blob([buf], { type }), name);
    return c('POST', url, undefined, { form });
  };
  const url = `/tasks/${taskId}/submissions`;
  const html = '<html><script>alert(1)</script></html>';
  for (const [name, buf, type] of [
    ['a.jpg', html, 'image/jpeg'], ['a.php', '<?php system($_GET[0]); ?>', 'application/x-php'], ['a.exe', 'MZ\x90', 'application/octet-stream'],
    ['a.svg', `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`, 'image/svg+xml'], ['buyuk.jpg', Buffer.alloc(16 * 1024 * 1024), 'image/jpeg'],
  ]) assert.equal((await send(mehmet, url, 'photo', buf, type, name)).status, 400, name);
  assert.equal((await send(hoca, `/tasks/${taskId}/pdf`, 'file', html, 'application/pdf', 'kart.pdf')).status, 400, 'PDF görünümlü HTML');
});

test('GT-12 Art arda şifre denemesi durdurulur', async () => {
  const saldirgan = client(srv.origin);
  let blocked = 0;
  for (let i = 0; i < 15; i++) if ((await saldirgan('POST', '/auth/login', { email: '1030000003', password: 'deneme' + i })).status === 429) blocked++;
  assert.ok(blocked >= 5, `15 yanlış denemenin ${blocked} tanesi engellendi`);
  assert.equal((await saldirgan('POST', '/auth/login', { email: '1030000003', password: 'ogrenci123' })).status, 429, 'engelliyken doğru şifre de denenemez');
  assert.equal((await saldirgan('POST', '/auth/login', { email: 'OGRENCI3@erciyes.edu.tr', password: 'x' })).status, 429, 'e-postaya geçerek sınır aşılamaz');
  assert.equal((await client(srv.origin)('POST', '/auth/login', { email: '1030000002', password: 'ogrenci123' })).status, 200, 'aynı ağdaki diğer öğrenci girebilir');
});

test('GT-13 Şifre değişince eski oturumlar kapanır', async () => {
  const { id } = (await admin('POST', '/admin/users', { role: 'student', name: 'Çalınan Hesap', email: 'calinan@erciyes.edu.tr', studentNo: '1030000099', classYear: 1, password: 'eskisifre' })).body;
  const hirsiz = await login('1030000099', 'eskisifre');
  assert.equal((await hirsiz('GET', '/courses')).status, 200);
  await admin('PUT', `/admin/users/${id}`, { name: 'Çalınan Hesap', email: 'calinan@erciyes.edu.tr', password: 'yenisifre' });
  assert.equal((await hirsiz('GET', '/courses')).status, 401);
  await login('1030000099', 'yenisifre');
});

test('GT-14 Tarayıcı güvenlik başlıkları var', async () => {
  for (const u of ['/', '/api/auth/me']) {
    const { headers: h } = await fetch(srv.origin + u);
    assert.equal(h.get('x-content-type-options'), 'nosniff', u);
    assert.equal(h.get('x-frame-options'), 'DENY', 'site başka sitenin içine gömülemez');
    assert.match(h.get('content-security-policy') ?? '', /default-src 'self'/);
    assert.match(h.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.ok(!/script-src[^;]*unsafe/.test(h.get('content-security-policy')));
    assert.ok(h.get('referrer-policy'));
  }
});

test('GT-15 Başka site kullanıcı adına işlem yapamaz (CSRF)', async () => {
  const r = await fetch(`${srv.origin}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://kotu.example' }, body: JSON.stringify({ email: '1030000001', password: 'ogrenci123' }) });
  assert.match(r.headers.get('set-cookie'), /HttpOnly/i, 'JavaScript oturum çerezini okuyamaz');
  assert.match(r.headers.get('set-cookie'), /SameSite=(Lax|Strict)/i, 'başka siteden gelen istekte çerez gitmez');
  assert.equal(r.headers.get('access-control-allow-origin'), null, 'başka site yanıtı okuyamaz');
  const n = () => db((d) => d.prepare('SELECT COUNT(*) n FROM announcements').get().n);
  const before = n();
  for (const type of ['application/x-www-form-urlencoded', 'text/plain']) {
    const f = await hoca('POST', '/announcements', type === 'text/plain' ? '{"title":"x","body":"x","audience":"all"}' : 'title=x&body=x&audience=all', { headers: { 'content-type': type } });
    assert.equal(f.status, 400, type);
  }
  assert.equal(n(), before);
});

test('GT-16 Excel/CSV raporuna formül gömülemez', async () => {
  const c = client(srv.origin);
  const name = `=HYPERLINK("http://kotu.example","Tıkla")`;
  assert.equal((await c('POST', '/auth/register', { name, email: 'formul@erciyes.edu.tr', studentNo: '+666', password: 'secret1', classYear: 1, kvkkVersion: 1 })).status, 201);
  await c('POST', '/courses/join', { joinCode: 'DEMO01' });
  const csv = (await hoca('GET', '/courses/1/report.csv')).text;
  assert.ok(csv.includes('HYPERLINK'));
  assert.ok(!/(^|[;\n"])[=+@]/.test(csv), 'hücre formül karakteriyle başlamaz');
  const poll = (await hoca('POST', '/courses/1/polls', { kind: 'survey', title: 'A', questions: [{ text: 'Yorum', type: 'text' }] })).body;
  const q = (await ayse('GET', '/courses/1/polls')).body.polls.find((p) => p.kind === 'survey');
  assert.ok(poll && q);
  assert.ok((await ayse('POST', `/polls/${q.id}/respond`, { answers: { [q.questions[0].id]: '=1+1' } })).status < 300);
  const res = (await hoca('GET', `/polls/${q.id}/results.csv`)).text;
  assert.ok(res.includes('=1+1'));
  assert.ok(!/(^|[;\n"])[=+@]/.test(res));
});

test('GT-17 Bildirim adresiyle sunucu iç ağa istek atmaya zorlanamaz (SSRF)', async () => {
  const keys = { p256dh: 'x', auth: 'y' };
  for (const endpoint of ['https://localhost:3000/x', 'https://192.168.1.1/', 'https://169.254.169.254/latest', 'https://kotu.example/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.kotu.example/x', 'https://kotu.example/fcm.googleapis.com']) {
    assert.equal((await ayse('POST', '/push/subscribe', { endpoint, keys })).status, 400, endpoint);
  }
  for (const endpoint of ['https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/abc', 'https://web.push.apple.com/abc', 'https://wns2-par02p.notify.windows.com/w/?token=abc']) {
    assert.equal((await ayse('POST', '/push/subscribe', { endpoint, keys })).status, 200, endpoint);
    await ayse('POST', '/push/unsubscribe', { endpoint });
  }
});

test('GT-18 HTTPS: çerez yalnızca şifreli bağlantıda gider, http https’e yönlenir', async () => {
  const s = await startServer(3997, { https: true });
  try {
    const res = await new Promise((ok, no) => {
      const q = https.request(`${s.origin}/api/auth/login`, { method: 'POST', rejectUnauthorized: false, headers: { 'content-type': 'application/json' } }, (x) => { x.resume(); ok(x); });
      q.on('error', no).end(JSON.stringify({ email: '1030000001', password: 'ogrenci123' }));
    });
    assert.equal(res.statusCode, 200);
    assert.match(res.headers['set-cookie'][0], /; Secure/i);
    const r = await fetch('http://localhost:3997/x', { redirect: 'manual' });
    assert.equal(r.status, 301);
    assert.equal(r.headers.get('location'), 'https://localhost:3997/x');
  } finally {
    await s.stop();
  }
});
