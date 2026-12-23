import { Router } from 'express';
import multer from 'multer';
import { all, get, run, tx } from '../db.js';
import { HttpError, parseId, str } from '../errors.js';
import { requireRole } from '../auth.js';
import { loadCourse, loadCourseAsTeacher } from '../access.js';
import { savePhoto, saveMarkup, removeFiles } from '../images.js';
import { notifyCourseStudents, notifyUsers } from '../push.js';
import { isPdf, removePdfIfUnused } from '../taskcards.js';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { filePath } from '../images.js';

const r = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype?.startsWith('image/')) cb(null, true);
    else cb(new HttpError(400, 'Yalnızca fotoğraf yüklenebilir'));
  },
});

export const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 30 * 1024 * 1024, files: 20 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf' || /\.pdf$/i.test(file.originalname)) cb(null, true);
    else cb(new HttpError(400, 'Yalnızca PDF dosyası yüklenebilir'));
  },
});

// Multer dosya adlarını latin1 olarak verir; Türkçe karakterler için UTF-8'e çevir
export const fixName = (n) => {
  try {
    return Buffer.from(n, 'latin1').toString('utf8');
  } catch {
    return n;
  }
};

const TASK_ORDER = `ORDER BY (t.card_no IS NULL), t.card_no, t.created_at DESC`;

const SUBMISSION_COLS = `s.id, s.task_id, s.student_id, s.photo, s.thumb, s.markup, s.note, s.status,
  s.feedback, s.reviewed_at, s.created_at`;

// ---- Görevler ----

r.get('/courses/:id/tasks', (req, res) => {
  const { course, isTeacher } = loadCourse(req.params.id, req.user);
  if (isTeacher) {
    const tasks = all(
      `SELECT t.*,
        (SELECT COUNT(*) FROM submissions s WHERE s.task_id = t.id AND s.status = 'pending') AS pending_count,
        (SELECT COUNT(DISTINCT s.student_id) FROM submissions s WHERE s.task_id = t.id AND s.status = 'approved') AS approved_count
       FROM tasks t WHERE t.course_id = ? ${TASK_ORDER}`,
      course.id,
    );
    return res.json({ tasks });
  }
  const tasks = all(
    `SELECT t.*,
      EXISTS (SELECT 1 FROM submissions s WHERE s.task_id = t.id AND s.student_id = ? AND s.status = 'approved') AS approved,
      (SELECT s.status FROM submissions s WHERE s.task_id = t.id AND s.student_id = ? ORDER BY s.id DESC LIMIT 1) AS last_status
     FROM tasks t WHERE t.course_id = ? ${TASK_ORDER}`,
    req.user.id, req.user.id, course.id,
  );
  res.json({ tasks });
});

function parseDue(v) {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Geçersiz son tarih');
  return d.toISOString();
}

function parseCardNo(v, courseId, exceptTaskId = 0) {
  const s = str(v, { field: 'Kart no', max: 20, required: false });
  if (!s) return null;
  const cardNo = s.toUpperCase();
  if (get('SELECT 1 FROM tasks WHERE course_id = ? AND card_no = ? AND id <> ?', courseId, cardNo, exceptTaskId)) {
    throw new HttpError(409, `${cardNo} numaralı görev bu derste zaten var`);
  }
  return cardNo;
}

r.post('/courses/:id/tasks', (req, res) => {
  const course = loadCourseAsTeacher(req.params.id, req.user);
  const title = str(req.body?.title, { field: 'Görev başlığı', max: 150 });
  const description = str(req.body?.description, { field: 'Açıklama', max: 4000, required: false });
  const dueAt = parseDue(req.body?.dueAt);
  const cardNo = parseCardNo(req.body?.cardNo, course.id);
  const { lastInsertRowid } = run(
    'INSERT INTO tasks (course_id, title, description, due_at, card_no, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    course.id, title, description, dueAt, cardNo, req.user.id,
  );
  notifyCourseStudents(course.id, {
    title: `${course.name}: yeni görev`,
    body: title,
    url: `/courses/${course.id}/tasks/${lastInsertRowid}`,
  });
  res.status(201).json({ task: get('SELECT * FROM tasks WHERE id = ?', lastInsertRowid) });
});

// ---- Görev kartı kütüphanesi (öğretim elemanları okur, yönetici yönetir) ----

r.get('/task-cards', requireRole('teacher', 'admin'), (req, res) => {
  const courseId = req.query.courseId ? parseId(req.query.courseId) : 0;
  const cards = all(
    `SELECT c.id, c.card_no, c.title, c.description, c.pdf, c.updated_at,
       EXISTS (SELECT 1 FROM tasks t WHERE t.course_id = ? AND (t.card_id = c.id OR t.card_no = c.card_no)) AS in_course,
       (SELECT COUNT(DISTINCT t.course_id) FROM tasks t WHERE t.card_id = c.id) AS course_count
     FROM task_cards c ORDER BY (c.card_no IS NULL), c.card_no, c.title`,
    courseId,
  );
  res.json({ cards });
});

// Elle eklenen görevi site geneli kütüphaneye de kaydeder (diğer öğretim elemanları da kullanabilsin)
r.post('/tasks/:id/to-library', requireRole('teacher', 'admin'), (req, res) => {
  const t = get('SELECT * FROM tasks WHERE id = ?', parseId(req.params.id));
  if (!t) throw new HttpError(404, 'Görev bulunamadı');
  loadCourseAsTeacher(t.course_id, req.user);
  if (t.card_id) throw new HttpError(409, 'Bu görev zaten kütüphanede');
  if (t.card_no && get('SELECT 1 FROM task_cards WHERE card_no = ?', t.card_no)) {
    throw new HttpError(409, `${t.card_no} numaralı kart kütüphanede zaten var`);
  }
  const id = tx(() => {
    const { lastInsertRowid } = run(
      'INSERT INTO task_cards (card_no, title, description, pdf, created_by) VALUES (?, ?, ?, ?, ?)',
      t.card_no, t.title, t.description, t.pdf, req.user.id,
    );
    run('UPDATE tasks SET card_id = ? WHERE id = ?', lastInsertRowid, t.id);
    return lastInsertRowid;
  });
  res.status(201).json({ card: get('SELECT * FROM task_cards WHERE id = ?', id) });
});

// Kütüphaneden seçilen kartları dersin görevi yapar (kopya: öğretim elemanı sonradan düzenleyebilir)
r.post('/courses/:id/tasks/from-cards', (req, res) => {
  const course = loadCourseAsTeacher(req.params.id, req.user);
  const ids = (Array.isArray(req.body?.cardIds) ? req.body.cardIds : []).map(parseId);
  if (!ids.length) throw new HttpError(400, 'En az bir görev kartı seçin');
  if (ids.length > 200) throw new HttpError(400, 'Tek seferde en fazla 200 kart eklenebilir');
  const dueAt = parseDue(req.body?.dueAt);
  const added = tx(() => {
    const out = [];
    for (const id of ids) {
      const c = get('SELECT * FROM task_cards WHERE id = ?', id);
      if (!c) continue;
      if (get('SELECT 1 FROM tasks WHERE course_id = ? AND (card_id = ? OR (card_no IS NOT NULL AND card_no = ?))', course.id, c.id, c.card_no)) continue;
      const { lastInsertRowid } = run(
        'INSERT INTO tasks (course_id, title, description, due_at, card_no, pdf, card_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        course.id, c.title, c.description, dueAt, c.card_no, c.pdf, c.id, req.user.id,
      );
      out.push({ id: Number(lastInsertRowid), card_no: c.card_no, title: c.title });
    }
    return out;
  });
  if (added.length) {
    // Toplu eklemede tek bildirim
    notifyCourseStudents(course.id, {
      title: `${course.name}: ${added.length === 1 ? 'yeni görev' : `${added.length} yeni görev`}`,
      body: added.slice(0, 3).map((t) => [t.card_no, t.title].filter(Boolean).join(' ')).join(', ') + (added.length > 3 ? '…' : ''),
      url: `/courses/${course.id}`,
    });
  }
  res.json({ added: added.length, skipped: ids.length - added.length, tasks: added });
});

function loadTask(taskId, user) {
  const task = get('SELECT * FROM tasks WHERE id = ?', parseId(taskId));
  if (!task) throw new HttpError(404, 'Görev bulunamadı');
  const { course, isTeacher } = loadCourse(task.course_id, user);
  return { task, course, isTeacher };
}

r.get('/tasks/:id', (req, res) => {
  const { task, course, isTeacher } = loadTask(req.params.id, req.user);
  const submissions = isTeacher
    ? all(
        `SELECT ${SUBMISSION_COLS}, u.name AS student_name, u.student_no
         FROM submissions s JOIN users u ON u.id = s.student_id
         WHERE s.task_id = ? ORDER BY (s.status = 'pending') DESC, s.created_at DESC`,
        task.id,
      )
    : all(`SELECT ${SUBMISSION_COLS} FROM submissions s WHERE s.task_id = ? AND s.student_id = ? ORDER BY s.id DESC`, task.id, req.user.id);
  res.json({ task, course: { id: course.id, name: course.name }, isTeacher, submissions });
});

// Görevi güncelle (dersin hocaları ve yönetici)
r.put('/tasks/:id', (req, res) => {
  const { task, course, isTeacher } = loadTask(req.params.id, req.user);
  if (!isTeacher) throw new HttpError(403, 'Bu işlem yalnızca dersin öğretim elemanına açıktır');
  const b = req.body ?? {};
  const title = str(b.title, { field: 'Görev başlığı', max: 150 });
  const description = str(b.description, { field: 'Açıklama', max: 4000, required: false });
  const dueAt = parseDue(b.dueAt);
  const cardNo = parseCardNo(b.cardNo, course.id, task.id);
  run(
    `UPDATE tasks SET title = ?, description = ?, due_at = ?, card_no = ?,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
    title, description, dueAt, cardNo, task.id,
  );
  res.json({ task: get('SELECT * FROM tasks WHERE id = ?', task.id) });
});

// Görev kartı PDF'ini ekle / değiştir
r.post('/tasks/:id/pdf', requireRole('teacher', 'admin'), pdfUpload.single('file'), (req, res) => {
  const { task, isTeacher } = loadTask(req.params.id, req.user);
  if (!isTeacher) throw new HttpError(403, 'Bu işlem yalnızca dersin öğretim elemanına açıktır');
  if (!req.file || !isPdf(req.file.buffer)) throw new HttpError(400, 'Geçerli bir PDF seçin');
  const pdf = `${crypto.randomUUID()}.pdf`;
  fs.writeFileSync(filePath(pdf), req.file.buffer);
  run(`UPDATE tasks SET pdf = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`, pdf, task.id);
  removePdfIfUnused(task.pdf);
  res.json({ task: get('SELECT * FROM tasks WHERE id = ?', task.id) });
});

// Görevi sil: yalnızca hiç teslim yoksa (logbook kayıtları korunur)
r.delete('/tasks/:id', (req, res) => {
  const { task, isTeacher } = loadTask(req.params.id, req.user);
  if (!isTeacher) throw new HttpError(403, 'Bu işlem yalnızca dersin öğretim elemanına açıktır');
  if (get('SELECT 1 FROM submissions WHERE task_id = ?', task.id)) {
    throw new HttpError(409, 'Bu göreve teslim yapılmış; arşiv korunması için silinemez. Başlığı/açıklamayı düzenleyebilirsiniz.');
  }
  run('DELETE FROM tasks WHERE id = ?', task.id);
  removePdfIfUnused(task.pdf);
  res.json({ ok: true });
});

// ---- Teslimler ----

r.post('/tasks/:id/submissions', requireRole('student'), upload.single('photo'), async (req, res) => {
  const { task, course } = loadTask(req.params.id, req.user);
  if (!req.file) throw new HttpError(400, 'Fotoğraf gerekli');
  const note = str(req.body?.note, { field: 'Not', max: 1000, required: false });
  const prior = get(
    `SELECT SUM(status = 'approved') AS approved, SUM(status = 'pending') AS pending
     FROM submissions WHERE task_id = ? AND student_id = ?`,
    task.id, req.user.id,
  );
  if (prior?.approved) throw new HttpError(409, 'Bu görev zaten onaylandı');
  if (prior?.pending) throw new HttpError(409, 'Kontrol bekleyen bir teslimin var. Önce onu geri çek veya sonucu bekle.');

  const { photo, thumb } = await savePhoto(req.file.buffer);
  // Fotoğraf işlenirken aynı öğrenciden ikinci istek gelmiş olabilir (çift tıklama): kontrol kayıtla aynı anda yapılır
  const { changes, lastInsertRowid } = run(
    `INSERT INTO submissions (task_id, student_id, photo, thumb, note) SELECT ?, ?, ?, ?, ?
     WHERE NOT EXISTS (SELECT 1 FROM submissions WHERE task_id = ? AND student_id = ? AND status IN ('pending', 'approved'))
       AND EXISTS (SELECT 1 FROM users WHERE id = ?)`,
    task.id, req.user.id, photo, thumb, note, task.id, req.user.id, req.user.id,
  );
  if (!changes) {
    removeFiles(photo, thumb);
    throw new HttpError(409, 'Kontrol bekleyen bir teslimin var. Önce onu geri çek veya sonucu bekle.');
  }
  res.status(201).json({ submission: get('SELECT * FROM submissions WHERE id = ?', lastInsertRowid), course: course.id });
});

// Öğrenci yalnızca henüz kontrol edilmemiş teslimini geri çekebilir.
r.delete('/submissions/:id', requireRole('student'), (req, res) => {
  const s = get('SELECT * FROM submissions WHERE id = ? AND student_id = ?', parseId(req.params.id), req.user.id);
  if (!s) throw new HttpError(404, 'Teslim bulunamadı');
  if (s.status !== 'pending') throw new HttpError(409, 'Kontrol edilmiş teslim silinemez');
  run(`DELETE FROM submissions WHERE id = ? AND status = 'pending'`, s.id);
  removeFiles(s.photo, s.thumb);
  res.json({ ok: true });
});

r.post('/submissions/:id/review', requireRole('teacher', 'admin'), async (req, res) => {
  const s = get(
    `SELECT s.*, t.course_id, t.title AS task_title FROM submissions s JOIN tasks t ON t.id = s.task_id WHERE s.id = ?`,
    parseId(req.params.id),
  );
  if (!s) throw new HttpError(404, 'Teslim bulunamadı');
  loadCourseAsTeacher(s.course_id, req.user);
  if (s.status !== 'pending') throw new HttpError(409, 'Bu teslim zaten kontrol edildi; kayıt değiştirilemez.');

  const status = req.body?.status;
  if (!['approved', 'rejected'].includes(status)) throw new HttpError(400, 'Geçersiz karar');
  const feedback = str(req.body?.feedback, { field: 'Geri bildirim', max: 2000, required: false });
  if (status === 'rejected' && !feedback) throw new HttpError(400, 'Reddederken öğrenciye bir açıklama yazın');

  const markup = req.body?.markup ? await saveMarkup(s.photo, req.body.markup) : null;
  const result = run(
    `UPDATE submissions SET status = ?, feedback = ?, markup = ?, reviewed_by = ?,
       reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
     WHERE id = ? AND status = 'pending'`,
    status, feedback, markup, req.user.id, s.id,
  );
  if (result.changes === 0) {
    removeFiles(markup);
    throw new HttpError(409, 'Teslim bu sırada değişti, sayfayı yenileyin');
  }
  notifyUsers([s.student_id], {
    title: status === 'approved' ? 'Görevin onaylandı ✅' : 'Görevin reddedildi',
    body: feedback ? `${s.task_title} — ${feedback}` : s.task_title,
    url: `/courses/${s.course_id}/tasks/${s.task_id}`,
  }).catch(() => {});
  res.json({ ok: true });
});

// Hocanın ders genelindeki kontrol kuyruğu
r.get('/courses/:id/submissions', (req, res) => {
  const course = loadCourseAsTeacher(req.params.id, req.user);
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const submissions = all(
    `SELECT ${SUBMISSION_COLS}, u.name AS student_name, u.student_no, t.title AS task_title
     FROM submissions s JOIN tasks t ON t.id = s.task_id JOIN users u ON u.id = s.student_id
     WHERE t.course_id = ? AND s.status = ? ORDER BY s.created_at ASC LIMIT 200`,
    course.id, status,
  );
  res.json({ submissions });
});

// Bir öğrencinin dersteki tüm teslimleri (sene sonu inceleme)
r.get('/courses/:id/students/:sid/submissions', (req, res) => {
  const { course, isTeacher } = loadCourse(req.params.id, req.user);
  const sid = parseId(req.params.sid);
  if (!isTeacher && sid !== req.user.id) throw new HttpError(403, 'Yetkiniz yok');
  const student = get('SELECT id, name, student_no FROM users WHERE id = ?', sid);
  if (!student) throw new HttpError(404, 'Öğrenci bulunamadı');
  const submissions = all(
    `SELECT ${SUBMISSION_COLS}, t.title AS task_title
     FROM submissions s JOIN tasks t ON t.id = s.task_id
     WHERE t.course_id = ? AND s.student_id = ? ORDER BY t.id, s.id`,
    course.id, sid,
  );
  res.json({ student, submissions });
});

export default r;
