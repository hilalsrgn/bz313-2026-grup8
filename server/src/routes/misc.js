import { Router } from 'express';
import { all, get, run } from '../db.js';
import { HttpError } from '../errors.js';
import { SECRETS } from '../config.js';
import { loadCourse } from '../access.js';
import { filePath } from '../images.js';

const r = Router();

// ---- Web Push abonelikleri ----

r.get('/push/public-key', (_req, res) => {
  res.json({ publicKey: SECRETS.vapidPublicKey });
});

// Sunucu bu adrese istek atar: yalnızca tarayıcıların gerçek bildirim servisleri kabul edilir (SSRF önlemi)
const PUSH_HOST = /^(fcm\.googleapis\.com|([\w-]+\.)+(google\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))$/;
const isPushEndpoint = (v) => {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.port && PUSH_HOST.test(u.hostname);
  } catch {
    return false;
  }
};

r.post('/push/subscribe', (req, res) => {
  const { endpoint, keys } = req.body ?? {};
  if (typeof endpoint !== 'string' || !isPushEndpoint(endpoint) || !keys?.p256dh || !keys?.auth) {
    throw new HttpError(400, 'Geçersiz bildirim aboneliği');
  }
  // Aynı cihazda kullanıcı değişirse abonelik yeni kullanıcıya geçer
  run(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
    req.user.id, endpoint, String(keys.p256dh), String(keys.auth),
  );
  res.json({ ok: true });
});

r.post('/push/unsubscribe', (req, res) => {
  if (typeof req.body?.endpoint === 'string') {
    run('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', req.body.endpoint, req.user.id);
  }
  res.json({ ok: true });
});

// ---- Yetki kontrollü fotoğraf servisi ----

r.get('/files/:name', (req, res) => {
  const name = req.params.name;
  if (/^[0-9a-f-]{36}\.pdf$/.test(name)) {
    // Görev kartı PDF'i: aynı dosya birden çok derste ve kütüphanede kullanılabilir.
    // Kullanıcının erişebildiği herhangi bir derste bu PDF'li görev varsa ya da kullanıcı öğretim elemanı/yönetici ise açılır.
    const card = get('SELECT card_no FROM task_cards WHERE pdf = ?', name);
    const tasks = all('SELECT course_id, card_no FROM tasks WHERE pdf = ?', name);
    if (!card && !tasks.length) throw new HttpError(404, 'Dosya bulunamadı');
    const staff = req.user.role === 'teacher' || req.user.role === 'admin';
    const allowed = staff || tasks.some((x) => {
      try {
        loadCourse(x.course_id, req.user);
        return true;
      } catch {
        return false;
      }
    });
    if (!allowed) throw new HttpError(403, 'Bu dosyaya erişiminiz yok');
    const t = card ?? tasks[0];
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.removeHeader('Content-Security-Policy'); // tarayıcının PDF görüntüleyicisini kısıtlamasın
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${(t.card_no || '').replace(/[^A-Za-z0-9-]/g, '') || 'gorev-karti'}.pdf"`);
    return res.sendFile(filePath(name), { dotfiles: 'allow' });
  }
  if (!/^[0-9a-f-]{36}(_t|_m)?\.webp$/.test(name)) throw new HttpError(404, 'Dosya bulunamadı');
  const s = get(
    `SELECT s.student_id, t.course_id FROM submissions s JOIN tasks t ON t.id = s.task_id
     WHERE s.photo = ? OR s.thumb = ? OR s.markup = ?`,
    name, name, name,
  );
  if (!s) throw new HttpError(404, 'Dosya bulunamadı');
  if (s.student_id !== req.user.id) {
    const { isTeacher } = loadCourse(s.course_id, req.user);
    if (!isTeacher) throw new HttpError(403, 'Bu dosyaya erişiminiz yok');
  }
  res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
  // dotfiles: DATA_DIR yolunda "." ile başlayan klasör olsa da dosya sunulsun
  res.sendFile(filePath(name), { dotfiles: 'allow' });
});

export default r;
