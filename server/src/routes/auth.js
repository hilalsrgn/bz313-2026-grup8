import { Router } from 'express';
import { get, run } from '../db.js';
import { HttpError, str } from '../errors.js';
import { hashPassword, checkPassword, setSession, clearSession, currentUser, publicUser } from '../auth.js';
import { STUDENT_EMAIL_DOMAIN } from '../config.js';

const r = Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Öğrenci kaydı. Öğretim elemanı hesapları `npm run create-user` ile açılır.
r.post('/register', (req, res) => {
  const b = req.body ?? {};
  const name = str(b.name, { field: 'Ad soyad', max: 100 });
  const email = str(b.email, { field: 'E-posta', max: 200 }).toLowerCase();
  const studentNo = str(b.studentNo, { field: 'Öğrenci numarası', max: 30 });
  const password = typeof b.password === 'string' ? b.password : '';

  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Geçerli bir e-posta adresi girin');
  if (STUDENT_EMAIL_DOMAIN && !email.endsWith('@' + STUDENT_EMAIL_DOMAIN)) {
    throw new HttpError(400, `Yalnızca @${STUDENT_EMAIL_DOMAIN} adresleriyle kayıt olunabilir`);
  }
  if (password.length < 6) throw new HttpError(400, 'Şifre en az 6 karakter olmalı');
  if (get('SELECT 1 FROM users WHERE email = ?', email)) throw new HttpError(409, 'Bu e-posta ile kayıtlı bir hesap var');
  if (get('SELECT 1 FROM users WHERE student_no = ?', studentNo)) throw new HttpError(409, 'Bu öğrenci numarası zaten kayıtlı');

  const { lastInsertRowid } = run(
    `INSERT INTO users (role, name, email, student_no, password_hash) VALUES ('student', ?, ?, ?, ?)`,
    name, email, studentNo, hashPassword(password),
  );
  const user = get('SELECT * FROM users WHERE id = ?', lastInsertRowid);
  setSession(req, res, user);
  res.status(201).json({ user: publicUser(user) });
});

// E-posta veya öğrenci numarası ile giriş
r.post('/login', (req, res) => {
  const id = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const user = get('SELECT * FROM users WHERE email = ? OR student_no = ?', id, id);
  if (!user || !checkPassword(password, user.password_hash)) throw new HttpError(401, 'E-posta/numara veya şifre hatalı');
  setSession(req, res, user);
  res.json({ user: publicUser(user) });
});

r.post('/logout', (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

r.get('/me', (req, res) => {
  res.json({ user: publicUser(currentUser(req)) ?? null });
});

export default r;
