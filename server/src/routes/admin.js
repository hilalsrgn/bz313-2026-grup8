// Yönetici paneli: tüm dersler, kullanıcılar, devamsızlık, duyuru, görev ve teslim takibi.
import { Router } from 'express';
import { all, get, run } from '../db.js';
import { HttpError, classYear, parseId, str } from '../errors.js';
import { googleClientId, kvkkText, kvkkVersion, saveKvkk, setSetting } from '../settings.js';
import { hashPassword, requireRole, setSession } from '../auth.js';
import { buildReport } from './reports.js';
import { sessionEnrolledSql } from '../access.js';
import { fixName, pdfUpload } from './tasks.js';
import { importCardToLibrary, isPdf, removePdfIfUnused } from '../taskcards.js';
import { filePath } from '../images.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { tx } from '../db.js';
import { CAMPUS, CAMPUS_BUILDINGS, QR_STEP_MS, SESSION_MAX_HOURS } from '../config.js';

const r = Router();
r.use('/admin', requireRole('admin'));

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OPEN = `(a.ended_at IS NULL AND a.started_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-${SESSION_MAX_HOURS} hours'))`;

// ---- Genel bakış ----

r.get('/admin/overview', (_req, res) => {
  const n = (sql) => get(sql).n;
  res.json({
    counts: {
      students: n(`SELECT COUNT(*) AS n FROM users WHERE role = 'student'`),
      teachers: n(`SELECT COUNT(*) AS n FROM users WHERE role = 'teacher'`),
      courses: n('SELECT COUNT(*) AS n FROM courses'),
      tasks: n('SELECT COUNT(*) AS n FROM tasks'),
      cards: n('SELECT COUNT(*) AS n FROM task_cards'),
      pending: n(`SELECT COUNT(*) AS n FROM submissions WHERE status = 'pending'`),
      approved: n(`SELECT COUNT(*) AS n FROM submissions WHERE status = 'approved'`),
      announcements: n('SELECT COUNT(*) AS n FROM announcements'),
      sessions: n('SELECT COUNT(*) AS n FROM attendance_sessions'),
      openSessions: n(`SELECT COUNT(*) AS n FROM attendance_sessions a WHERE ${OPEN}`),
      rejectedAttempts: n(`SELECT COUNT(*) AS n FROM attendance_attempts WHERE created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-7 days')`),
    },
    openSessions: all(
      `SELECT a.id, a.started_at, c.id AS course_id, c.name AS course_name, u.name AS teacher_name,
         (SELECT COUNT(*) FROM attendance_records r WHERE r.session_id = a.id) AS attended,
         ${sessionEnrolledSql('a')} AS enrolled, g.name AS group_name
       FROM attendance_sessions a JOIN courses c ON c.id = a.course_id JOIN users u ON u.id = a.teacher_id
       LEFT JOIN course_groups g ON g.id = a.group_id
       WHERE ${OPEN} ORDER BY a.id DESC`,
    ),
    campus: { ...CAMPUS, buildings: CAMPUS_BUILDINGS, qrStepMs: QR_STEP_MS },
  });
});

// ---- Ayarlar: KVKK metni ve Google Forms bağlantısı ----

r.get('/admin/settings', (_req, res) => {
  res.json({
    googleClientId: googleClientId(),
    kvkkText: kvkkText(),
    kvkkVersion: kvkkVersion(),
    kvkkPending: get('SELECT COUNT(*) AS n FROM users WHERE kvkk_version IS NOT ?', kvkkVersion()).n,
  });
});

r.put('/admin/settings', (req, res) => {
  const b = req.body ?? {};
  if (b.googleClientId !== undefined) {
    const id = str(b.googleClientId, { field: 'Google istemci kimliği', max: 200, required: false }) ?? '';
    if (id && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) {
      throw new HttpError(400, 'Google istemci kimliği “….apps.googleusercontent.com” ile bitmeli');
    }
    setSetting('google_client_id', id);
  }
  if (b.kvkkText !== undefined) saveKvkk(str(b.kvkkText, { field: 'Aydınlatma metni', max: 40000 }));
  res.json({ ok: true, kvkkVersion: kvkkVersion() });
});

// ---- Kullanıcılar ----

r.get('/admin/users', (req, res) => {
  const role = ['admin', 'teacher', 'student'].includes(req.query.role) ? req.query.role : null;
  const q = typeof req.query.q === 'string' ? `%${req.query.q.trim()}%` : '%';
  const users = all(
    `SELECT u.id, u.role, u.name, u.email, u.student_no, u.class_year, u.kvkk_at, u.created_at,
       (SELECT COUNT(*) FROM enrollments e WHERE e.student_id = u.id) AS course_count,
       (SELECT COUNT(*) FROM course_teachers ct WHERE ct.teacher_id = u.id) AS teaching_count
     FROM users u
     WHERE (? IS NULL OR u.role = ?) AND (u.name LIKE ? OR u.email LIKE ? OR IFNULL(u.student_no, '') LIKE ?)
     ORDER BY u.role, u.name LIMIT 1000`,
    role, role, q, q, q,
  );
  res.json({ users });
});

r.post('/admin/users', (req, res) => {
  const b = req.body ?? {};
  const role = ['admin', 'teacher', 'student'].includes(b.role) ? b.role : 'teacher';
  const name = str(b.name, { field: 'Ad soyad', max: 100 });
  const email = str(b.email, { field: 'E-posta', max: 200 }).toLowerCase();
  const studentNo = role === 'student' ? str(b.studentNo, { field: 'Öğrenci numarası', max: 30 }) : null;
  const year = role === 'student' ? classYear(b.classYear) : null;
  const password = typeof b.password === 'string' ? b.password : '';
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Geçerli bir e-posta adresi girin');
  if (password.length < 6) throw new HttpError(400, 'Şifre en az 6 karakter olmalı');
  if (get('SELECT 1 FROM users WHERE email = ?', email)) throw new HttpError(409, 'Bu e-posta ile kayıtlı bir hesap var');
  if (studentNo && get('SELECT 1 FROM users WHERE student_no = ?', studentNo)) throw new HttpError(409, 'Bu öğrenci numarası zaten kayıtlı');
  const { lastInsertRowid } = run(
    'INSERT INTO users (role, name, email, student_no, password_hash, class_year) VALUES (?, ?, ?, ?, ?, ?)',
    role, name, email, studentNo, hashPassword(password), year,
  );
  res.status(201).json({ id: Number(lastInsertRowid) });
});

// Ad / e-posta düzenleme ve şifre sıfırlama
r.put('/admin/users/:id', (req, res) => {
  const u = get('SELECT * FROM users WHERE id = ?', parseId(req.params.id));
  if (!u) throw new HttpError(404, 'Kullanıcı bulunamadı');
  const b = req.body ?? {};
  const name = str(b.name, { field: 'Ad soyad', max: 100 });
  const email = str(b.email, { field: 'E-posta', max: 200 }).toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Geçerli bir e-posta adresi girin');
  if (get('SELECT 1 FROM users WHERE email = ? AND id <> ?', email, u.id)) throw new HttpError(409, 'Bu e-posta başka bir hesapta kayıtlı');
  const password = typeof b.password === 'string' ? b.password : '';
  if (password && password.length < 6) throw new HttpError(400, 'Şifre en az 6 karakter olmalı');
  const hasYear = u.role === 'student' && b.classYear !== undefined && b.classYear !== '' && b.classYear !== null;
  run('UPDATE users SET name = ?, email = ?, class_year = ? WHERE id = ?', name, email, hasYear ? classYear(b.classYear) : u.class_year, u.id);
  if (password) {
    run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), u.id);
    if (u.id === req.user.id) setSession(req, res, get('SELECT * FROM users WHERE id = ?', u.id)); // yönetici kendi oturumundan düşmesin
  }
  res.json({ ok: true });
});

// ---- Dersler ve öğretim elemanı atama ----

r.get('/admin/courses', (_req, res) => {
  const courses = all(
    `SELECT c.id, c.name, c.code, c.term, c.join_code, c.absence_limit, c.weekly_hours, c.teacher_id, o.name AS owner_name,
       (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS student_count,
       (SELECT COUNT(*) FROM tasks t WHERE t.course_id = c.id) AS task_count,
       (SELECT COUNT(*) FROM attendance_sessions a WHERE a.course_id = c.id) AS session_count,
       (SELECT GROUP_CONCAT(g.name, ', ') FROM course_groups g WHERE g.course_id = c.id) AS group_names,
       (SELECT COUNT(*) FROM submissions s JOIN tasks t ON t.id = s.task_id WHERE t.course_id = c.id AND s.status = 'pending') AS pending_count
     FROM courses c JOIN users o ON o.id = c.teacher_id ORDER BY c.name`,
  ).map((c) => ({
    ...c,
    teachers: all(
      `SELECT u.id, u.name FROM course_teachers ct JOIN users u ON u.id = ct.teacher_id WHERE ct.course_id = ? ORDER BY u.name`,
      c.id,
    ),
  }));
  res.json({ courses });
});

r.post('/admin/courses/:id/teachers', (req, res) => {
  const course = get('SELECT * FROM courses WHERE id = ?', parseId(req.params.id));
  if (!course) throw new HttpError(404, 'Ders bulunamadı');
  const tid = parseId(req.body?.teacherId);
  if (!get(`SELECT 1 FROM users WHERE id = ? AND role IN ('teacher','admin')`, tid)) throw new HttpError(400, 'Geçersiz öğretim elemanı');
  run('INSERT OR IGNORE INTO course_teachers (course_id, teacher_id) VALUES (?, ?)', course.id, tid);
  res.json({ ok: true });
});

r.delete('/admin/courses/:id/teachers/:tid', (req, res) => {
  const course = get('SELECT * FROM courses WHERE id = ?', parseId(req.params.id));
  if (!course) throw new HttpError(404, 'Ders bulunamadı');
  const tid = parseId(req.params.tid);
  if (course.teacher_id === tid) throw new HttpError(409, 'Dersin sorumlu öğretim elemanı çıkarılamaz');
  run('DELETE FROM course_teachers WHERE course_id = ? AND teacher_id = ?', course.id, tid);
  res.json({ ok: true });
});

// ---- Devamsızlık (tüm dersler) ----

r.get('/admin/attendance', (req, res) => {
  const courseId = req.query.courseId ? parseId(req.query.courseId) : null;
  const courses = all('SELECT * FROM courses WHERE (? IS NULL OR id = ?) ORDER BY name', courseId, courseId);
  const rows = [];
  for (const c of courses) {
    const rep = buildReport(c);
    for (const s of rep.students) {
      rows.push({
        course_id: c.id, course_name: c.name, student_id: s.id, name: s.name, student_no: s.student_no,
        attended: s.attended, total: s.total_sessions, absences: s.absences, limit: c.absence_limit, group_name: s.group_name,
      });
    }
  }
  rows.sort((a, b) => b.absences - a.absences || a.name.localeCompare(b.name, 'tr'));
  const sessions = all(
    `SELECT a.id, a.started_at, a.ended_at, a.lesson_no, c.id AS course_id, c.name AS course_name, u.name AS teacher_name,
       (SELECT COUNT(*) FROM attendance_records r WHERE r.session_id = a.id) AS attended,
       (SELECT COUNT(*) FROM attendance_records r WHERE r.session_id = a.id AND r.method = 'manual') AS manual,
       (SELECT COUNT(*) FROM attendance_attempts t WHERE t.session_id = a.id) AS rejected,
       ${sessionEnrolledSql('a')} AS enrolled, g.name AS group_name
     FROM attendance_sessions a JOIN courses c ON c.id = a.course_id JOIN users u ON u.id = a.teacher_id
     LEFT JOIN course_groups g ON g.id = a.group_id
     WHERE (? IS NULL OR a.course_id = ?) ORDER BY a.id DESC LIMIT 200`,
    courseId, courseId,
  ).map((s) => ({ ...s, open: !s.ended_at && Date.now() - new Date(s.started_at).getTime() < SESSION_MAX_HOURS * 3600_000 }));
  res.json({ rows, sessions });
});

// ---- Görevler (tüm dersler) ----

r.get('/admin/tasks', (req, res) => {
  const courseId = req.query.courseId ? parseId(req.query.courseId) : null;
  const tasks = all(
    `SELECT t.id, t.course_id, t.card_no, t.title, t.due_at, t.pdf, t.created_at, t.updated_at, c.name AS course_name,
       (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = t.course_id) AS enrolled,
       (SELECT COUNT(DISTINCT s.student_id) FROM submissions s WHERE s.task_id = t.id AND s.status = 'approved') AS approved_count,
       (SELECT COUNT(*) FROM submissions s WHERE s.task_id = t.id AND s.status = 'pending') AS pending_count,
       (SELECT COUNT(*) FROM submissions s WHERE s.task_id = t.id AND s.status = 'rejected') AS rejected_count
     FROM tasks t JOIN courses c ON c.id = t.course_id
     WHERE (? IS NULL OR t.course_id = ?)
     ORDER BY c.name, (t.card_no IS NULL), t.card_no, t.created_at DESC`,
    courseId, courseId,
  );
  res.json({ tasks });
});

// ---- Görev kartı kütüphanesi ----

r.post('/admin/task-cards/import', pdfUpload.array('files', 20), async (req, res) => {
  if (!req.files?.length) throw new HttpError(400, 'PDF dosyası seçin');
  const results = [];
  for (const f of req.files) {
    const name = fixName(f.originalname);
    const x = await importCardToLibrary(f.buffer, name, req.user.id);
    results.push({ file: name, status: x.status, cardNo: x.card?.card_no ?? null, title: x.card?.title ?? null });
  }
  const n = (st) => results.filter((x) => x.status === st).length;
  res.json({ added: n('added'), existing: n('exists'), invalid: n('invalid'), results });
});

function cardFields(b, exceptId = 0) {
  const title = str(b.title, { field: 'Başlık', max: 150 });
  const description = str(b.description, { field: 'Açıklama', max: 4000, required: false });
  const cardNo = str(b.cardNo, { field: 'Kart no', max: 20, required: false })?.toUpperCase() ?? null;
  if (cardNo && get('SELECT 1 FROM task_cards WHERE card_no = ? AND id <> ?', cardNo, exceptId)) {
    throw new HttpError(409, `${cardNo} numaralı kart kütüphanede zaten var`);
  }
  return { title, description, cardNo };
}

r.post('/admin/task-cards', (req, res) => {
  const f = cardFields(req.body ?? {});
  const { lastInsertRowid } = run(
    'INSERT INTO task_cards (card_no, title, description, created_by) VALUES (?, ?, ?, ?)',
    f.cardNo, f.title, f.description, req.user.id,
  );
  res.status(201).json({ card: get('SELECT * FROM task_cards WHERE id = ?', lastInsertRowid) });
});

// Kütüphane kartını düzenler. Derslere önceden eklenmiş kopyalar değişmez (öğretim elemanının düzenlemeleri korunur).
r.put('/admin/task-cards/:id', (req, res) => {
  const c = get('SELECT * FROM task_cards WHERE id = ?', parseId(req.params.id));
  if (!c) throw new HttpError(404, 'Kart bulunamadı');
  const f = cardFields(req.body ?? {}, c.id);
  run(
    `UPDATE task_cards SET card_no = ?, title = ?, description = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
    f.cardNo, f.title, f.description, c.id,
  );
  res.json({ card: get('SELECT * FROM task_cards WHERE id = ?', c.id) });
});

r.post('/admin/task-cards/:id/pdf', pdfUpload.single('file'), (req, res) => {
  const c = get('SELECT * FROM task_cards WHERE id = ?', parseId(req.params.id));
  if (!c) throw new HttpError(404, 'Kart bulunamadı');
  if (!req.file || !isPdf(req.file.buffer)) throw new HttpError(400, 'Geçerli bir PDF seçin');
  const pdf = `${crypto.randomUUID()}.pdf`;
  fs.writeFileSync(filePath(pdf), req.file.buffer);
  run(`UPDATE task_cards SET pdf = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`, pdf, c.id);
  removePdfIfUnused(c.pdf);
  res.json({ card: get('SELECT * FROM task_cards WHERE id = ?', c.id) });
});

// Kartı kütüphaneden kaldırır; derslere eklenmiş görevler (ve PDF'leri) yerinde kalır.
r.delete('/admin/task-cards/:id', (req, res) => {
  const c = get('SELECT * FROM task_cards WHERE id = ?', parseId(req.params.id));
  if (!c) throw new HttpError(404, 'Kart bulunamadı');
  tx(() => {
    run('UPDATE tasks SET card_id = NULL WHERE card_id = ?', c.id);
    run('DELETE FROM task_cards WHERE id = ?', c.id);
  });
  removePdfIfUnused(c.pdf);
  res.json({ ok: true });
});

// ---- Teslimler / fotoğraflar (tüm dersler) ----

r.get('/admin/submissions', (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : null;
  const courseId = req.query.courseId ? parseId(req.query.courseId) : null;
  const q = typeof req.query.q === 'string' && req.query.q.trim() ? `%${req.query.q.trim()}%` : '%';
  const submissions = all(
    `SELECT s.id, s.task_id, s.student_id, s.photo, s.thumb, s.markup, s.note, s.status, s.feedback, s.reviewed_at, s.created_at,
       u.name AS student_name, u.student_no, t.title AS task_title, t.card_no, c.id AS course_id, c.name AS course_name,
       rv.name AS reviewer_name
     FROM submissions s JOIN tasks t ON t.id = s.task_id JOIN courses c ON c.id = t.course_id
     JOIN users u ON u.id = s.student_id LEFT JOIN users rv ON rv.id = s.reviewed_by
     WHERE (? IS NULL OR s.status = ?) AND (? IS NULL OR c.id = ?)
       AND (u.name LIKE ? OR IFNULL(u.student_no, '') LIKE ? OR t.title LIKE ? OR IFNULL(t.card_no, '') LIKE ?)
     ORDER BY s.id DESC LIMIT 300`,
    status, status, courseId, courseId, q, q, q, q,
  );
  res.json({ submissions });
});

export default r;
