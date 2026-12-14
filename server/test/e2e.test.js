// Uçtan uca API testi: node --test server/test/e2e.test.js
// Geçici bir veri klasöründe sunucuyu başlatır; gerçek veritabanına dokunmaz.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

sharp.cache(false);

const PORT = 3999;
const BASE = `http://localhost:${PORT}/api`;
const DATA_DIR = path.resolve(import.meta.dirname, '.data-' + process.pid);
fs.mkdirSync(DATA_DIR, { recursive: true });
const SERVER = path.resolve(import.meta.dirname, '../src');
const env = { ...process.env, PORT: String(PORT), DATA_DIR };
let proc;

function client() {
  let cookie = '';
  return async (method, url, body, { form } = {}) => {
    const headers = cookie ? { cookie } : {};
    let payload;
    if (form) payload = form;
    else if (body !== undefined) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(BASE + url, { method, headers, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    return { status: res.status, body: type.includes('json') ? await res.json() : await res.text() };
  };
}

before(async () => {
  execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(SERVER, 'seed.js')], { env });
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(SERVER, 'index.js')], { env, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(BASE + '/auth/me');
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error('sunucu başlamadı');
});

after(async () => {
  if (proc && proc.exitCode === null) {
    const exited = new Promise((r) => proc.once('exit', r));
    proc.kill();
    await exited;
  }
  fs.rmSync(DATA_DIR, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const hoca = client();
const ali = client();
const veli = client();
let courseId, taskId, subId;

test('giriş ve ders erişimi', async () => {
  assert.equal((await hoca('POST', '/auth/login', { email: 'hoca@erciyes.edu.tr', password: 'hoca123' })).status, 200);
  assert.equal((await ali('POST', '/auth/login', { email: '1030000001', password: 'ogrenci123' })).status, 200);
  assert.equal((await hoca('POST', '/auth/login', { email: 'hoca@erciyes.edu.tr', password: 'yanlis' })).status, 401);
  const r = await veli('POST', '/auth/register', { name: 'Veli Test', studentNo: '1039999999', email: 'veli@erciyes.edu.tr', password: 'secret1' });
  assert.equal(r.status, 201);

  const courses = await hoca('GET', '/courses');
  courseId = courses.body.courses[0].id;
  assert.equal((await veli('GET', `/courses/${courseId}`)).status, 403, 'kayıtsız öğrenci derse erişemez');
  assert.equal((await veli('POST', '/courses/join', { joinCode: 'demo01' })).status, 200);
  assert.equal((await veli('GET', `/courses/${courseId}`)).status, 200);
});

test('görev teslimi, kontrol ve kalıcı kayıt', async () => {
  const t = await hoca('POST', `/courses/${courseId}/tasks`, { title: 'Test görevi', description: 'açıklama' });
  assert.equal(t.status, 201);
  taskId = t.body.task.id;
  assert.equal((await ali('POST', `/courses/${courseId}/tasks`, { title: 'x' })).status, 403, 'öğrenci görev açamaz');

  const jpg = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#88aacc' } }).jpeg({ quality: 95 }).toBuffer();
  const form = new FormData();
  form.append('photo', new Blob([jpg], { type: 'image/jpeg' }), 'p.jpg');
  form.append('note', 'bitti');
  const up = await ali('POST', `/tasks/${taskId}/submissions`, undefined, { form });
  assert.equal(up.status, 201, JSON.stringify(up.body));
  subId = up.body.submission.id;
  const stored = path.join(DATA_DIR, 'uploads', up.body.submission.photo);
  const meta = await sharp(stored).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(Math.max(meta.width, meta.height), 1600);
  console.log(`   fotoğraf: ${(jpg.length / 1024).toFixed(0)} KB jpeg → ${(fs.statSync(stored).size / 1024).toFixed(0)} KB webp`);

  // ikinci teslim engellenir, başka öğrenci fotoğrafı göremez
  const form2 = new FormData();
  form2.append('photo', new Blob([jpg], { type: 'image/jpeg' }), 'p.jpg');
  assert.equal((await ali('POST', `/tasks/${taskId}/submissions`, undefined, { form: form2 })).status, 409);
  assert.equal((await veli('GET', `/files/${up.body.submission.photo}`)).status, 403);
  assert.equal((await hoca('GET', `/files/${up.body.submission.photo}`)).status, 200);

  // reddederken açıklama zorunlu; işaretleme ile onay
  assert.equal((await hoca('POST', `/submissions/${subId}/review`, { status: 'rejected' })).status, 400);
  const overlay = await sharp({ create: { width: 100, height: 66, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 0.5 } } }).png().toBuffer();
  const rev = await hoca('POST', `/submissions/${subId}/review`, {
    status: 'approved',
    feedback: 'güzel',
    markup: 'data:image/png;base64,' + overlay.toString('base64'),
  });
  assert.equal(rev.status, 200, JSON.stringify(rev.body));

  // kontrol edilen kayıt değiştirilemez / silinemez
  assert.equal((await hoca('POST', `/submissions/${subId}/review`, { status: 'rejected', feedback: 'x' })).status, 409);
  assert.equal((await ali('DELETE', `/submissions/${subId}`)).status, 409);
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path.join(DATA_DIR, 'havacilik.db'));
  assert.throws(() => db.prepare('DELETE FROM submissions WHERE id = ?').run(subId), /silinemez/);
  assert.throws(() => db.prepare(`UPDATE submissions SET status = 'rejected' WHERE id = ?`).run(subId), /değiştirilemez/);
  db.close();

  const detail = await ali('GET', `/tasks/${taskId}`);
  assert.equal(detail.body.submissions[0].status, 'approved');
  assert.ok(detail.body.submissions[0].markup);
});

test('kampüs çemberi 3 binayı kapsıyor', async () => {
  process.env.DATA_DIR = DATA_DIR;
  const { CAMPUS, CAMPUS_BUILDINGS } = await import('../src/config.js');
  const { haversine } = await import('../src/geo.js');
  for (const b of CAMPUS_BUILDINGS) {
    const d = haversine(CAMPUS.lat, CAMPUS.lng, b.lat, b.lng);
    assert.ok(d + 100 <= CAMPUS.radiusM, `${b.name} çemberin içinde ve en az 100 m pay var (${d.toFixed(0)} m)`);
  }
  assert.ok(haversine(CAMPUS.lat, CAMPUS.lng, 38.7186, 35.5179) > CAMPUS.radiusM, '~1 km kuzeydeki nokta dışarıda');
});

test('QR + konum yoklaması ve suistimal kontrolleri', async () => {
  // Hoca konum göndermez; oturum sabit kampüs çemberini kullanır (gönderilen değerler yok sayılır)
  const s = await hoca('POST', `/courses/${courseId}/attendance/sessions`, { lat: 0, lng: 0, radius: 30 });
  assert.equal(s.status, 201);
  const sid = s.body.session.id;
  assert.equal(s.body.session.secret, undefined, 'sır istemciye gitmez');
  assert.ok(s.body.session.radius_m >= 300, 'kampüs yarıçapı kullanılır');

  const { body: qr } = await hoca('GET', `/attendance/sessions/${sid}/qr`);
  assert.ok(qr.token && qr.expiresInMs <= 15000);
  assert.equal(qr.stepMs, 15000, 'QR 15 saniyede bir değişir');
  assert.equal((await ali('GET', `/attendance/sessions/${sid}/qr`)).status, 403, 'öğrenci QR token alamaz');

  const near = { lat: 38.705324302540866, lng: 35.517267897470404 }; // 2. bina
  const far = { lat: 38.7186, lng: 35.5179 }; // ~1.4 km kuzey

  let r = await ali('POST', '/attendance/check-in', { sessionId: sid, token: 'sahte-token-1234', ...near, deviceId: 'dev-A' });
  assert.equal(r.status, 400, 'geçersiz token reddedilir');
  r = await ali('POST', '/attendance/check-in', { sessionId: sid, token: qr.token, ...far, deviceId: 'dev-A' });
  assert.equal(r.status, 403, 'uzaktaki öğrenci reddedilir');
  assert.match(r.body.error, /dışındasın/);
  r = await ali('POST', '/attendance/check-in', { sessionId: sid, token: qr.token, ...near, deviceId: 'dev-A' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.distance > 50 && r.body.distance < 90, `2. bina merkeze ~68 m (${r.body.distance})`);
  r = await veli('POST', '/attendance/check-in', { sessionId: sid, token: qr.token, ...near, deviceId: 'dev-A' });
  assert.equal(r.status, 409, 'aynı cihazdan ikinci öğrenci reddedilir');

  const live = await hoca('GET', `/attendance/sessions/${sid}`);
  assert.equal(live.body.records.length, 1);
  assert.equal(live.body.attempts.length, 3);

  assert.equal((await hoca('POST', `/attendance/sessions/${sid}/end`)).status, 200);
  r = await veli('POST', '/attendance/check-in', { sessionId: sid, token: qr.token, ...near, deviceId: 'dev-B' });
  assert.equal(r.status, 410, 'kapanan oturuma yoklama verilemez');

  const mine = await veli('GET', `/courses/${courseId}/attendance`);
  assert.equal(mine.body.absences, 1);
  const aliMine = await ali('GET', `/courses/${courseId}/attendance`);
  assert.equal(aliMine.body.absences, 0);
  assert.equal(aliMine.body.attended, 1);
});

test('duyuru (yanıtsız) ve anket', async () => {
  assert.equal((await hoca('POST', `/courses/${courseId}/announcements`, { title: 'Sınav', body: 'Cuma 10:00' })).status, 201);
  assert.equal((await ali('POST', `/courses/${courseId}/announcements`, { title: 'x', body: 'y' })).status, 403, 'öğrenci duyuru/yanıt yazamaz');
  const feed = await ali('GET', '/feed');
  assert.ok(feed.body.announcements.some((a) => a.title === 'Sınav'));

  const p = await hoca('POST', `/courses/${courseId}/polls`, { question: 'Telafi günü?', options: ['Salı', 'Perşembe'] });
  assert.equal(p.status, 201);
  let polls = await ali('GET', `/courses/${courseId}/polls`);
  const poll = polls.body.polls[0];
  assert.equal(poll.totalVotes, null, 'oy vermeden sonuç gizli');
  assert.equal((await ali('POST', `/polls/${poll.id}/vote`, { optionId: poll.options[1].id })).status, 200);
  assert.equal((await ali('POST', `/polls/${poll.id}/vote`, { optionId: poll.options[0].id })).status, 409, 'ikinci oy yok');
  polls = await ali('GET', `/courses/${courseId}/polls`);
  assert.equal(polls.body.polls[0].options[1].votes, 1);
});

test('sene sonu rapor ve CSV', async () => {
  const rep = await hoca('GET', `/courses/${courseId}/report`);
  const aliRow = rep.body.students.find((s) => s.student_no === '1030000001');
  assert.equal(aliRow.approved_tasks, 1);
  assert.equal(aliRow.absences, 0);
  const csv = await hoca('GET', `/courses/${courseId}/report.csv`);
  assert.equal(csv.status, 200);
  assert.match(csv.body, /Öğrenci No;Ad Soyad/);
  assert.equal((await ali('GET', `/courses/${courseId}/report`)).status, 403);
});

const admin = client();
const hoca2 = client();

test('görev düzenleme, silme ve kart numarası', async () => {
  const t = await hoca('POST', `/courses/${courseId}/tasks`, { title: 'Geçici', cardNo: 'tk-99' });
  assert.equal(t.status, 201);
  assert.equal(t.body.task.card_no, 'TK-99');
  assert.equal((await hoca('POST', `/courses/${courseId}/tasks`, { title: 'Kopya', cardNo: 'TK-99' })).status, 409, 'aynı kart no tekrar eklenemez');
  const u = await hoca('PUT', `/tasks/${t.body.task.id}`, { title: 'Güncellendi', description: 'yeni', cardNo: 'TK-98' });
  assert.equal(u.status, 200);
  assert.equal(u.body.task.title, 'Güncellendi');
  assert.ok(u.body.task.updated_at);
  assert.equal((await ali('PUT', `/tasks/${t.body.task.id}`, { title: 'x' })).status, 403, 'öğrenci görev düzenleyemez');
  assert.equal((await hoca('DELETE', `/tasks/${taskId}`)).status, 409, 'teslimli görev silinemez');
  assert.equal((await hoca('DELETE', `/tasks/${t.body.task.id}`)).status, 200);
});

test('yönetici paneli ve çoklu hoca yetkisi', async () => {
  assert.equal((await admin('POST', '/auth/login', { email: 'admin@erciyes.edu.tr', password: 'admin123' })).status, 200);
  assert.equal((await hoca('GET', '/admin/overview')).status, 403, 'hoca yönetici paneline giremez');
  assert.equal((await ali('GET', '/admin/users')).status, 403);

  const ov = await admin('GET', '/admin/overview');
  assert.equal(ov.status, 200);
  assert.ok(ov.body.counts.students >= 4);
  assert.equal(ov.body.campus.qrStepMs, 15000);

  const att = await admin('GET', '/admin/attendance');
  const veliRow = att.body.rows.find((r) => r.student_no === '1039999999');
  assert.equal(veliRow.absences, 1);
  const subs = await admin('GET', '/admin/submissions?status=approved');
  assert.ok(subs.body.submissions.length >= 1);
  assert.equal((await admin('GET', `/files/${subs.body.submissions[0].photo}`)).status, 200, 'yönetici fotoğraflara erişir');
  assert.ok((await admin('GET', '/admin/announcements')).body.announcements.length >= 1);
  assert.ok((await admin('GET', '/admin/tasks')).body.tasks.length >= 1);

  // yönetici yeni hoca açar ve derse atar
  const nu = await admin('POST', '/admin/users', { role: 'teacher', name: 'İkinci Hoca', email: 'hoca2@erciyes.edu.tr', password: 'hoca456' });
  assert.equal(nu.status, 201);
  assert.equal((await hoca2('POST', '/auth/login', { email: 'hoca2@erciyes.edu.tr', password: 'hoca456' })).status, 200);
  assert.equal((await hoca2('GET', `/courses/${courseId}`)).status, 403, 'atanmamış hoca derse erişemez');
  assert.equal((await admin('POST', `/admin/courses/${courseId}/teachers`, { teacherId: nu.body.id })).status, 200);
  assert.equal((await hoca2('GET', `/courses/${courseId}`)).status, 200);
  assert.equal((await hoca2('GET', '/courses')).body.courses.length, 1);
  assert.equal((await hoca2('GET', `/files/${subs.body.submissions[0].photo}`)).status, 200, 'atanan hoca fotoğrafları görür');
  assert.equal((await hoca2('PUT', `/tasks/${taskId}`, { title: 'Hoca2 düzenledi' })).status, 200, 'atanan hoca görevi düzenler');

  // şifre sıfırlama
  assert.equal((await admin('PUT', `/admin/users/${nu.body.id}`, { name: 'İkinci Hoca', email: 'hoca2@erciyes.edu.tr', password: 'yenisifre' })).status, 200);
  assert.equal((await client()('POST', '/auth/login', { email: 'hoca2@erciyes.edu.tr', password: 'yenisifre' })).status, 200);

  // öğrencinin ana sayfasında devam özeti
  const home = await veli('GET', '/courses');
  assert.deepEqual(home.body.courses[0].attendance, { total: 1, attended: 0, absences: 1 });
});

test('görev kartı kütüphanesi: yönetici yükler, öğretim elemanı derse ekler', async (t) => {
  const dir = 'C:/Users/mua/Desktop/Taskkartlarelektronik/Task kartlar elektronik';
  const file = fs.existsSync(dir) && fs.readdirSync(dir).find((f) => f.startsWith('TK-22'));
  if (!file) return t.skip('örnek task kartı PDF’i bulunamadı');
  const buf = fs.readFileSync(path.join(dir, file));
  const send = (who) => {
    const form = new FormData();
    form.append('files', new Blob([buf], { type: 'application/pdf' }), file);
    form.append('files', new Blob([Buffer.from('not a pdf')], { type: 'application/pdf' }), 'bozuk.pdf');
    return who('POST', '/admin/task-cards/import', undefined, { form });
  };
  assert.equal((await send(hoca)).status, 403, 'öğretim elemanı kütüphaneye yükleyemez');
  let r = await send(admin);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.added, 1);
  assert.equal(r.body.invalid, 1);
  assert.equal(r.body.results[0].cardNo, 'TK-22');
  r = await send(admin);
  assert.equal(r.body.added, 0, 'tekrar yükleme çoğaltmaz');

  // kütüphane öğrenciye görünmez; kart derse eklenmeden öğrencinin görev listesinde yok
  assert.equal((await ali('GET', '/task-cards')).status, 403);
  const { body: lib } = await hoca('GET', `/task-cards?courseId=${courseId}`);
  const card = lib.cards.find((c) => c.card_no === 'TK-22');
  assert.ok(card && !card.in_course);
  assert.equal((await ali('GET', `/files/${card.pdf}`)).status, 403, 'derse eklenmemiş kartın PDF’i öğrenciye kapalı');
  assert.ok(!(await ali('GET', `/courses/${courseId}/tasks`)).body.tasks.some((x) => x.card_no === 'TK-22'));

  // öğretim elemanı kendi dersine ekler → öğrenci görür
  r = await hoca('POST', `/courses/${courseId}/tasks/from-cards`, { cardIds: [card.id] });
  assert.equal(r.body.added, 1);
  r = await hoca('POST', `/courses/${courseId}/tasks/from-cards`, { cardIds: [card.id] });
  assert.equal(r.body.added, 0, 'aynı kart derse iki kez eklenmez');
  const list = await ali('GET', `/courses/${courseId}/tasks`);
  const task = list.body.tasks.find((x) => x.card_no === 'TK-22');
  assert.ok(task && /Amaç:/.test(task.description));
  assert.equal(list.body.tasks[0].card_no, 'TK-22', 'kart numaralı görevler önce sıralanır');
  assert.equal((await ali('GET', `/files/${task.pdf}`)).status, 200, 'derse eklenen kartın PDF’i öğrenciye açık');

  // derse özel düzenleme kütüphaneyi değiştirmez; görev silinince paylaşılan PDF korunur
  assert.equal((await hoca('PUT', `/tasks/${task.id}`, { title: 'Derse özel başlık', cardNo: 'TK-22' })).status, 200);
  assert.equal((await hoca('GET', '/task-cards')).body.cards.find((c) => c.id === card.id).title, card.title);
  assert.equal((await hoca('DELETE', `/tasks/${task.id}`)).status, 200);
  assert.equal((await admin('GET', `/files/${card.pdf}`)).status, 200, 'kütüphane PDF’i silinmedi');
});

test('yoklama yalnızca o dersin (ve grubun) öğrencilerini etkiler', async () => {
  // İkinci ders: yalnızca Veli kayıtlı. Ali'nin devamsızlığı değişmemeli.
  const c2 = await hoca('POST', '/courses', { name: 'Avionik Atölyesi', absenceLimit: 3 });
  assert.equal(c2.status, 201);
  const c2id = c2.body.course.id;
  assert.equal((await veli('POST', '/courses/join', { joinCode: c2.body.course.join_code })).status, 200);
  const aliBefore = (await ali('GET', `/courses/${courseId}/attendance`)).body;

  const s2 = (await hoca('POST', `/courses/${c2id}/attendance/sessions`, {})).body.session;
  const { body: qr2 } = await hoca('GET', `/attendance/sessions/${s2.id}/qr`);
  const inside = { lat: 38.70659183235863, lng: 35.51918476981813 }; // 1. bina
  let r = await ali('POST', '/attendance/check-in', { sessionId: s2.id, token: qr2.token, ...inside, deviceId: 'dev-ali' });
  assert.equal(r.status, 403, 'derse kayıtlı olmayan öğrenci yoklama veremez');
  assert.equal((await hoca('POST', `/attendance/sessions/${s2.id}/end`)).status, 200);
  const aliAfter = (await ali('GET', `/courses/${courseId}/attendance`)).body;
  assert.equal(aliAfter.absences, aliBefore.absences, 'başka dersin yoklaması devamsızlığa yazılmaz');
  assert.equal((await veli('GET', `/courses/${c2id}/attendance`)).body.absences, 1);

  // Gruplar: A ve B. Ali → A (grup koduyla), Zeynep → B (öğretim elemanı atar)
  const gA = (await hoca('POST', `/courses/${courseId}/groups`, { name: 'A Grubu' })).body.group;
  const gB = (await hoca('POST', `/courses/${courseId}/groups`, { name: 'B Grubu' })).body.group;
  const j = await ali('POST', '/courses/join', { joinCode: gA.join_code });
  assert.equal(j.body.group.name, 'A Grubu');
  assert.equal((await ali('POST', '/courses/join', { joinCode: gB.join_code })).status, 409, 'öğrenci grubunu kendisi değiştiremez');
  const { body: st } = await hoca('GET', `/courses/${courseId}/students`);
  const zeynep = st.students.find((x) => x.student_no === '1030000003');
  assert.equal((await hoca('PUT', `/courses/${courseId}/students/${zeynep.id}/group`, { groupId: gB.id })).status, 200);
  const zeynepC = client();
  await zeynepC('POST', '/auth/login', { email: '1030000003', password: 'ogrenci123' });
  const zBefore = (await zeynepC('GET', `/courses/${courseId}/attendance`)).body.absences;
  const aBefore = (await ali('GET', `/courses/${courseId}/attendance`)).body.absences;

  // Yalnızca A grubuna yoklama
  const sA = (await hoca('POST', `/courses/${courseId}/attendance/sessions`, { groupId: gA.id })).body.session;
  assert.equal(sA.group_id, gA.id);
  const live = (await hoca('GET', `/attendance/sessions/${sA.id}`)).body;
  assert.ok(live.absent.every((x) => x.id !== zeynep.id), 'B grubundaki öğrenci A yoklamasının listesinde yok');
  const sAll = (await hoca('POST', `/courses/${courseId}/attendance/sessions`, {})).body.session;
  assert.notEqual(sAll.id, sA.id, 'grup yoklaması açıkken tüm ders için ayrı yoklama açılabilir');
  assert.equal((await hoca('POST', `/attendance/sessions/${sAll.id}/end`)).status, 200);

  const { body: qa } = await hoca('GET', `/attendance/sessions/${sA.id}/qr`);
  r = await zeynepC('POST', '/attendance/check-in', { sessionId: sA.id, token: qa.token, ...inside, deviceId: 'dev-z' });
  assert.equal(r.status, 403, 'diğer grubun öğrencisi reddedilir');
  assert.match(r.body.error, /A Grubu/);
  r = await ali('POST', '/attendance/check-in', { sessionId: sA.id, token: qa.token, ...inside, deviceId: 'dev-A' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await hoca('POST', `/attendance/sessions/${sA.id}/end`)).status, 200);

  // A oturumu Zeynep'e sayılmaz; "tüm ders" oturumu ikisine de sayılır (ikisi de katılmadı)
  assert.equal((await zeynepC('GET', `/courses/${courseId}/attendance`)).body.absences, zBefore + 1);
  assert.equal((await ali('GET', `/courses/${courseId}/attendance`)).body.absences, aBefore + 1);
  const rep = (await hoca('GET', `/courses/${courseId}/report`)).body;
  const repZ = rep.students.find((x) => x.id === zeynep.id);
  assert.equal(repZ.group_name, 'B Grubu');
  assert.equal(repZ.absences, zBefore + 1, 'rapor da grup kuralını uygular');
  assert.equal((await hoca('DELETE', `/courses/${courseId}/groups/${gA.id}`)).status, 409, 'yoklaması olan grup silinemez');
});

test('değerlendirme anketi (1-5 puan, çok soru, isimsiz sonuç)', async () => {
  const bad = await hoca('POST', `/courses/${courseId}/polls`, { kind: 'survey', title: 'x', questions: [] });
  assert.equal(bad.status, 400);
  const c = await hoca('POST', `/courses/${courseId}/polls`, {
    kind: 'survey',
    title: 'Ders Değerlendirme',
    questions: [
      { text: 'Anlatım anlaşılırdı', type: 'rating' },
      { text: 'Ekipman yeterliydi', type: 'rating' },
      { text: 'En zor kısım', type: 'choice', options: ['Söküm', 'Takma'], required: false },
      { text: 'Öneriler', type: 'text', required: false },
    ],
  });
  assert.equal(c.status, 201, JSON.stringify(c.body));
  let { body } = await ali('GET', `/courses/${courseId}/polls`);
  const sv = body.polls.find((p) => p.id === c.body.id);
  assert.equal(sv.kind, 'survey');
  assert.equal(sv.answered, false);
  assert.equal(sv.questions[0].result, undefined, 'öğrenci sonuçları görmez');
  const [q1, q2, q3, q4] = sv.questions;

  assert.equal((await ali('POST', `/polls/${sv.id}/respond`, { answers: { [q1.id]: 5 } })).status, 400, 'zorunlu soru boş bırakılamaz');
  assert.equal((await ali('POST', `/polls/${sv.id}/respond`, { answers: { [q1.id]: 6, [q2.id]: 3 } })).status, 400, '1-5 dışı puan reddedilir');
  assert.equal((await ali('POST', `/polls/${sv.id}/respond`, { answers: { [q1.id]: 5, [q2.id]: 3, [q3.id]: 1, [q4.id]: 'Daha çok uygulama' } })).status, 200);
  assert.equal((await ali('POST', `/polls/${sv.id}/respond`, { answers: { [q1.id]: 1, [q2.id]: 1 } })).status, 409, 'ikinci yanıt yok');
  assert.equal((await veli('POST', `/polls/${sv.id}/respond`, { answers: { [q1.id]: 4, [q2.id]: 2 } })).status, 200);

  ({ body } = await hoca('GET', `/courses/${courseId}/polls`));
  const res = body.polls.find((p) => p.id === sv.id);
  assert.equal(res.responses, 2);
  assert.equal(res.questions[0].result.avg, 4.5);
  assert.deepEqual(res.questions[0].result.dist, [0, 0, 0, 1, 1]);
  assert.deepEqual(res.questions[2].result.counts, [0, 1]);
  assert.deepEqual(res.questions[3].result.texts, ['Daha çok uygulama']);
  assert.ok(!JSON.stringify(res).includes('Ayşe'), 'sonuçlarda öğrenci adı yok');
  const csv = await hoca('GET', `/polls/${sv.id}/results.csv`);
  assert.equal(csv.status, 200);
  assert.match(csv.body, /Anlatım anlaşılırdı;Puan \(1-5\);2;4\.5/);
  assert.equal((await ali('GET', `/polls/${sv.id}/results.csv`)).status, 403);
  assert.equal((await hoca('POST', `/polls/${sv.id}/close`)).status, 200);
  const zc = client();
  await zc('POST', '/auth/login', { email: '1030000002', password: 'ogrenci123' });
  assert.equal((await zc('POST', `/polls/${sv.id}/respond`, { answers: { [q1.id]: 4, [q2.id]: 2 } })).status, 409, 'kapanan ankete yanıt yok');
});
