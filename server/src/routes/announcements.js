// Duyurular (yanıta kapalı): herkese, seçilen sınıflara ya da seçilen dersleri alanlara
import { Router } from 'express';
import { all, get, run, tx } from '../db.js';
import { HttpError, classYear, parseId, str } from '../errors.js';
import { requireRole } from '../auth.js';
import { loadCourse, loadCourseAsTeacher } from '../access.js';
import { notifyUsers } from '../push.js';

const r = Router();

const NO_COURSE = 'NOT EXISTS (SELECT 1 FROM announcement_courses ac WHERE ac.announcement_id = a.id)';

/** Kullanıcının görebileceği duyurular: [sql koşulu, parametreler] */
function visible(u) {
  if (u.role === 'admin') return ['1 = 1', []];
  if (u.role === 'teacher') {
    return [
      `(a.author_id = ? OR ${NO_COURSE} OR EXISTS (SELECT 1 FROM announcement_courses ac
         JOIN course_teachers ct ON ct.course_id = ac.course_id WHERE ac.announcement_id = a.id AND ct.teacher_id = ?))`,
      [u.id, u.id],
    ];
  }
  return [
    `(${NO_COURSE} OR EXISTS (SELECT 1 FROM announcement_courses ac
        JOIN enrollments e ON e.course_id = ac.course_id WHERE ac.announcement_id = a.id AND e.student_id = ?))
     AND (a.years IS NULL OR EXISTS (SELECT 1 FROM json_each(a.years) y WHERE y.value = ?))`,
    [u.id, u.class_year],
  ];
}

function list(where, params, user, limit) {
  return all(
    `SELECT a.*, u.name AS author_name FROM announcements a JOIN users u ON u.id = a.author_id
     WHERE ${where} ORDER BY a.id DESC LIMIT ?`,
    ...params, limit,
  ).map((a) => ({
    ...a,
    years: a.years ? JSON.parse(a.years) : null,
    courses: all('SELECT c.id, c.name FROM announcement_courses ac JOIN courses c ON c.id = ac.course_id WHERE ac.announcement_id = ? ORDER BY c.name', a.id),
    canDelete: user.role === 'admin' || a.author_id === user.id,
  }));
}

r.get('/announcements', (req, res) => {
  const [where, params] = visible(req.user);
  res.json({ announcements: list(where, params, req.user, 300) });
});

// Ana sayfa akışı: son duyurular
r.get('/feed', (req, res) => {
  const [where, params] = visible(req.user);
  res.json({ announcements: list(where, params, req.user, 10) });
});

r.get('/courses/:id/announcements', (req, res) => {
  const { course } = loadCourse(req.params.id, req.user);
  const [where, params] = visible(req.user);
  res.json({
    announcements: list(
      `${where} AND EXISTS (SELECT 1 FROM announcement_courses x WHERE x.announcement_id = a.id AND x.course_id = ?)`,
      [...params, course.id], req.user, 300,
    ),
  });
});

function publish(req, { years = null, courses = [] }) {
  const title = str(req.body?.title, { field: 'Başlık', max: 150 });
  const body = str(req.body?.body, { field: 'Duyuru metni', max: 5000 });
  const id = tx(() => {
    const { lastInsertRowid } = run(
      'INSERT INTO announcements (author_id, title, body, years) VALUES (?, ?, ?, ?)',
      req.user.id, title, body, years && JSON.stringify(years),
    );
    for (const c of courses) run('INSERT INTO announcement_courses (announcement_id, course_id) VALUES (?, ?)', lastInsertRowid, c.id);
    return Number(lastInsertRowid);
  });
  const ids = (
    courses.length
      ? all('SELECT DISTINCT student_id AS id FROM enrollments WHERE course_id IN (SELECT value FROM json_each(?))', JSON.stringify(courses.map((c) => c.id)))
      : years
        ? all(`SELECT id FROM users WHERE role = 'student' AND class_year IN (SELECT value FROM json_each(?))`, JSON.stringify(years))
        : all(`SELECT id FROM users WHERE role = 'student'`)
  ).map((x) => x.id);
  notifyUsers(ids, {
    title: `📢 ${courses.length === 1 ? `${courses[0].name}: ` : ''}${title}`,
    body: body.length > 140 ? body.slice(0, 137) + '…' : body,
    url: '/announcements',
  }).catch((err) => console.error('[push]', err));
  return { announcement: get('SELECT * FROM announcements WHERE id = ?', id), recipients: ids.length };
}

r.post('/announcements', requireRole('teacher', 'admin'), (req, res) => {
  const b = req.body ?? {};
  const target = {};
  if (b.audience === 'courses') {
    const ids = [...new Set((Array.isArray(b.courseIds) ? b.courseIds : []).map(parseId))];
    if (!ids.length) throw new HttpError(400, 'En az bir ders seçin');
    target.courses = ids.map((id) => loadCourseAsTeacher(id, req.user)); // öğretim elemanı yalnızca kendi dersleri
  } else if (b.audience === 'years') {
    const years = [...new Set((Array.isArray(b.years) ? b.years : []).map(classYear))].sort();
    if (!years.length) throw new HttpError(400, 'En az bir sınıf seçin');
    target.years = years;
  } else if (b.audience !== 'all') {
    // Hedef belirtilmezse yanlışlıkla herkese gitmesin
    throw new HttpError(400, 'Duyurunun kime gideceğini seçin');
  }
  res.status(201).json(publish(req, target));
});

r.post('/courses/:id/announcements', (req, res) => {
  res.status(201).json(publish(req, { courses: [loadCourseAsTeacher(req.params.id, req.user)] }));
});

r.delete('/announcements/:id', requireRole('teacher', 'admin'), (req, res) => {
  const a = get('SELECT * FROM announcements WHERE id = ?', parseId(req.params.id));
  if (!a) throw new HttpError(404, 'Duyuru bulunamadı');
  if (req.user.role !== 'admin' && a.author_id !== req.user.id) throw new HttpError(403, 'Yalnızca kendi duyurunuzu silebilirsiniz');
  run('DELETE FROM announcements WHERE id = ?', a.id);
  res.json({ ok: true });
});

export default r;
