import { Router } from 'express';
import crypto from 'node:crypto';
import { all, get, run, tx } from '../db.js';
import { HttpError, num, parseId, str } from '../errors.js';
import { requireRole } from '../auth.js';
import { loadCourse, loadCourseAsTeacher, sessionAppliesSql } from '../access.js';
import { SESSION_MAX_HOURS } from '../config.js';
import { removePdfIfUnused } from '../taskcards.js';

const r = Router();
const CLOSED = `(a.ended_at IS NOT NULL OR a.started_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-${SESSION_MAX_HOURS} hours'))`;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // karışan karakterler (0/O, 1/I) yok

function newJoinCode() {
  for (;;) {
    const code = Array.from({ length: 6 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
    if (!get('SELECT 1 FROM courses WHERE join_code = ? UNION ALL SELECT 1 FROM course_groups WHERE join_code = ?', code, code)) return code;
  }
}

const COURSE_SELECT = `
  SELECT c.*, t.name AS teacher_name,
    (SELECT GROUP_CONCAT(u2.name, ', ') FROM course_teachers ct JOIN users u2 ON u2.id = ct.teacher_id
       WHERE ct.course_id = c.id) AS teacher_names,
    (SELECT COUNT(*) FROM tasks tk2 WHERE tk2.course_id = c.id) AS task_count,
    (SELECT COUNT(*) FROM enrollments e2 WHERE e2.course_id = c.id) AS student_count,
    (SELECT COUNT(*) FROM submissions s JOIN tasks tk ON tk.id = s.task_id
       WHERE tk.course_id = c.id AND s.status = 'pending') AS pending_count
  FROM courses c JOIN users t ON t.id = c.teacher_id`;

function courseOut(c, isTeacher) {
  const out = { ...c, isTeacher };
  if (!isTeacher) {
    delete out.join_code;
    delete out.pending_count;
  }
  return out;
}

r.get('/courses', (req, res) => {
  const u = req.user;
  const rows =
    u.role === 'student'
      ? all(`${COURSE_SELECT} JOIN enrollments e ON e.course_id = c.id WHERE e.student_id = ? ORDER BY c.name`, u.id)
      : u.role === 'admin'
        ? all(`${COURSE_SELECT} ORDER BY c.name`)
        : all(`${COURSE_SELECT} WHERE c.id IN (SELECT course_id FROM course_teachers WHERE teacher_id = ?) ORDER BY c.name`, u.id);
  const out = rows.map((c) => courseOut(c, u.role !== 'student'));
  if (u.role === 'student') {
    // Öğrencinin her dersteki devam durumu (kapanmış yoklamalara göre)
    for (const c of out) {
      const st = get(
        `SELECT COUNT(*) AS total,
           SUM(EXISTS (SELECT 1 FROM attendance_records r WHERE r.session_id = a.id AND r.student_id = ?)) AS attended
         FROM attendance_sessions a WHERE a.course_id = ? AND ${CLOSED} AND ${sessionAppliesSql('a', '?')}`,
        u.id, c.id, u.id, u.id,
      );
      c.attendance = { total: st.total, attended: st.attended ?? 0, absences: st.total - (st.attended ?? 0) };
      c.group_name = get(
        'SELECT g.name FROM enrollments e JOIN course_groups g ON g.id = e.group_id WHERE e.course_id = ? AND e.student_id = ?',
        c.id, u.id,
      )?.name ?? null;
    }
  }
  res.json({ courses: out });
});

const weeklyHours = (v) => {
  const n = num(v);
  if (n !== null && (n < 1 || n > 40 || !Number.isInteger(n))) throw new HttpError(400, 'Haftalık ders saati 1-40 arası tam sayı olmalı');
  return n;
};

/** Yeni ders ve ders düzenleme için ortak alanlar */
function courseFields(b) {
  const limit = num(b.absenceLimit);
  if (limit !== null && (limit < 0 || limit > 100 || !Number.isInteger(limit))) {
    throw new HttpError(400, 'Devamsızlık sınırı 0-100 arası tam sayı olmalı');
  }
  return {
    name: str(b.name, { field: 'Ders adı', max: 120 }),
    code: str(b.code, { field: 'Ders kodu', max: 30, required: false }),
    term: str(b.term, { field: 'Dönem', max: 40, required: false }),
    limit,
    hours: weeklyHours(b.weeklyHours),
  };
}

r.post('/courses', requireRole('teacher', 'admin'), (req, res) => {
  const b = req.body ?? {};
  const f = courseFields(b);
  // Yönetici dersi bir hoca adına açabilir
  let ownerId = req.user.id;
  if (req.user.role === 'admin' && b.teacherId) {
    ownerId = parseId(b.teacherId);
    if (!get(`SELECT 1 FROM users WHERE id = ? AND role = 'teacher'`, ownerId)) throw new HttpError(400, 'Geçersiz öğretim elemanı');
  }
  const lastInsertRowid = tx(() => {
    const { lastInsertRowid: id } = run(
      'INSERT INTO courses (name, code, term, teacher_id, join_code, absence_limit, weekly_hours) VALUES (?, ?, ?, ?, ?, ?, ?)',
      f.name, f.code, f.term, ownerId, newJoinCode(), f.limit, f.hours,
    );
    run('INSERT OR IGNORE INTO course_teachers (course_id, teacher_id) VALUES (?, ?)', id, ownerId);
    return id;
  });
  res.status(201).json({ course: get('SELECT * FROM courses WHERE id = ?', lastInsertRowid) });
});

r.put('/courses/:id', (req, res) => {
  const course = loadCourseAsTeacher(req.params.id, req.user);
  const f = courseFields(req.body ?? {});
  run(
    'UPDATE courses SET name = ?, code = ?, term = ?, absence_limit = ?, weekly_hours = ? WHERE id = ?',
    f.name, f.code, f.term, f.limit, f.hours, course.id,
  );
  res.json({ course: get('SELECT * FROM courses WHERE id = ?', course.id) });
});

// Yanlışlıkla açılan dersi siler. Öğrencilerin yoklama, teslim ya da anket kaydı varsa silinmez (kayıtlar kaybolmasın).
r.delete('/courses/:id', (req, res) => {
  const course = loadCourseAsTeacher(req.params.id, req.user);
  if (req.user.role !== 'admin' && course.teacher_id !== req.user.id) {
    throw new HttpError(403, 'Dersi yalnızca sorumlu öğretim elemanı veya yönetici silebilir');
  }
  const pdfs = tx(() => {
    const id = course.id;
    const has = (sql) => Boolean(get(sql, id));
    const used = [
      has('SELECT 1 FROM attendance_records r JOIN attendance_sessions a ON a.id = r.session_id WHERE a.course_id = ?') && 'yoklama',
      has('SELECT 1 FROM submissions s JOIN tasks t ON t.id = s.task_id WHERE t.course_id = ?') && 'görev teslimi',
      (has('SELECT 1 FROM poll_responses x JOIN polls p ON p.id = x.poll_id WHERE p.course_id = ?')
        || has('SELECT 1 FROM poll_votes x JOIN polls p ON p.id = x.poll_id WHERE p.course_id = ?')) && 'anket yanıtı',
    ].filter(Boolean);
    if (used.length) throw new HttpError(409, `Bu derste öğrencilere ait ${used.join(', ')} kaydı var; kayıtlar kaybolmasın diye ders silinemez.`);

    const files = all('SELECT DISTINCT pdf FROM tasks WHERE course_id = ? AND pdf IS NOT NULL', id).map((t) => t.pdf);
    // Yalnızca bu derse yapılan duyurular da silinir; hedefsiz kalsaydı herkese görünürdü
    run(`DELETE FROM announcements WHERE id IN (SELECT announcement_id FROM announcement_courses WHERE course_id = ?)
         AND NOT EXISTS (SELECT 1 FROM announcement_courses o WHERE o.announcement_id = announcements.id AND o.course_id <> ?)`, id, id);
    for (const sql of [
      'DELETE FROM announcement_courses WHERE course_id = ?',
      'DELETE FROM poll_questions WHERE poll_id IN (SELECT id FROM polls WHERE course_id = ?)',
      'DELETE FROM poll_options WHERE poll_id IN (SELECT id FROM polls WHERE course_id = ?)',
      'DELETE FROM polls WHERE course_id = ?',
      'DELETE FROM attendance_attempts WHERE session_id IN (SELECT id FROM attendance_sessions WHERE course_id = ?)',
      'DELETE FROM attendance_sessions WHERE course_id = ?',
      'DELETE FROM tasks WHERE course_id = ?',
      'DELETE FROM enrollments WHERE course_id = ?',
      'DELETE FROM course_groups WHERE course_id = ?',
      'DELETE FROM course_teachers WHERE course_id = ?',
      'DELETE FROM courses WHERE id = ?',
    ]) run(sql, id);
    return files;
  });
  pdfs.forEach(removePdfIfUnused);
  res.json({ ok: true });
});

r.post('/courses/join', requireRole('student'), (req, res) => {
  const code = str(req.body?.joinCode, { field: 'Katılım kodu', max: 20 }).toUpperCase();
  // Ders kodu (grupsuz) ya da grup kodu (öğrenci o gruba yerleşir)
  const group = get('SELECT * FROM course_groups WHERE join_code = ?', code);
  const course = group ? get('SELECT * FROM courses WHERE id = ?', group.course_id) : get('SELECT * FROM courses WHERE join_code = ?', code);
  if (!course) throw new HttpError(404, 'Bu koda ait ders bulunamadı');
  const existing = get('SELECT group_id FROM enrollments WHERE course_id = ? AND student_id = ?', course.id, req.user.id);
  if (!existing) {
    run('INSERT INTO enrollments (course_id, student_id, group_id) VALUES (?, ?, ?)', course.id, req.user.id, group?.id ?? null);
  } else if (group && existing.group_id && existing.group_id !== group.id) {
    // Öğrenci kendi grubunu değiştiremez; öğretim elemanı değiştirir
    throw new HttpError(409, 'Bu derste zaten başka bir gruba kayıtlısın. Grup değişikliği için öğretim elemanına başvur.');
  } else if (group && !existing.group_id) {
    run('UPDATE enrollments SET group_id = ? WHERE course_id = ? AND student_id = ?', group.id, course.id, req.user.id);
  }
  res.json({ course: { id: course.id, name: course.name }, group: group ? { id: group.id, name: group.name } : null });
});

r.get('/courses/:id', (req, res) => {
  const { course, isTeacher } = loadCourse(req.params.id, req.user);
  const row = get(`${COURSE_SELECT} WHERE c.id = ?`, course.id);
  const out = courseOut(row, isTeacher);
  out.groups = isTeacher
    ? all(
        `SELECT g.id, g.name, g.join_code, (SELECT COUNT(*) FROM enrollments e WHERE e.group_id = g.id) AS student_count
         FROM course_groups g WHERE g.course_id = ? ORDER BY g.name`,
        course.id,
      )
    : all('SELECT g.id, g.name FROM course_groups g WHERE g.course_id = ? ORDER BY g.name', course.id);
  if (!isTeacher) {
    out.my_group = get(
      'SELECT g.id, g.name FROM enrollments e JOIN course_groups g ON g.id = e.group_id WHERE e.course_id = ? AND e.student_id = ?',
      course.id, req.user.id,
    ) ?? null;
  }
  res.json({ course: out });
});

r.get('/courses/:id/students', (req, res) => {
  const course = loadCourseAsTeacher(req.params.id, req.user);
  const students = all(
    `SELECT u.id, u.name, u.email, u.student_no, e.created_at AS joined_at, e.group_id, g.name AS group_name
     FROM enrollments e JOIN users u ON u.id = e.student_id LEFT JOIN course_groups g ON g.id = e.group_id
     WHERE e.course_id = ? ORDER BY u.name`,
    course.id,
  );
  res.json({ students });
});

// Öğrenciyi dersten çıkarır; teslim ve yoklama kayıtları arşivde kalır.
r.delete('/courses/:id/students/:sid', (req, res) => {
  const course = loadCourseAsTeacher(req.params.id, req.user);
  run('DELETE FROM enrollments WHERE course_id = ? AND student_id = ?', course.id, parseId(req.params.sid));
  res.json({ ok: true });
});

// ---- Gruplar (şubeler) ----

r.post('/courses/:id/groups', (req, res) => {
  const course = loadCourseAsTeacher(req.params.id, req.user);
  const name = str(req.body?.name, { field: 'Grup adı', max: 40 });
  if (get('SELECT 1 FROM course_groups WHERE course_id = ? AND name = ?', course.id, name)) throw new HttpError(409, 'Bu adla bir grup var');
  const { lastInsertRowid } = run('INSERT INTO course_groups (course_id, name, join_code) VALUES (?, ?, ?)', course.id, name, newJoinCode());
  res.status(201).json({ group: get('SELECT * FROM course_groups WHERE id = ?', lastInsertRowid) });
});

function loadGroup(courseId, groupId) {
  const g = get('SELECT * FROM course_groups WHERE id = ? AND course_id = ?', parseId(groupId), courseId);
  if (!g) throw new HttpError(404, 'Grup bulunamadı');
  return g;
}

r.put('/courses/:id/groups/:gid', (req, res) => {
  const course = loadCourseAsTeacher(req.params.id, req.user);
  const g = loadGroup(course.id, req.params.gid);
  const name = str(req.body?.name, { field: 'Grup adı', max: 40 });
  if (get('SELECT 1 FROM course_groups WHERE course_id = ? AND name = ? AND id <> ?', course.id, name, g.id)) throw new HttpError(409, 'Bu adla bir grup var');
  run('UPDATE course_groups SET name = ? WHERE id = ?', name, g.id);
  res.json({ ok: true });
});

// Grubu siler: yalnızca bu gruba açılmış yoklama yoksa. Öğrenciler grupsuz kalır.
r.delete('/courses/:id/groups/:gid', (req, res) => {
  const course = loadCourseAsTeacher(req.params.id, req.user);
  const g = loadGroup(course.id, req.params.gid);
  if (get('SELECT 1 FROM attendance_sessions WHERE group_id = ?', g.id)) {
    throw new HttpError(409, 'Bu gruba yoklama alınmış; devamsızlık kayıtları bozulmasın diye silinemez. Adını değiştirebilirsiniz.');
  }
  tx(() => {
    run('UPDATE enrollments SET group_id = NULL WHERE group_id = ?', g.id);
    run('DELETE FROM course_groups WHERE id = ?', g.id);
  });
  res.json({ ok: true });
});

// Öğrencinin grubunu değiştir (groupId: null → grupsuz)
r.put('/courses/:id/students/:sid/group', (req, res) => {
  const course = loadCourseAsTeacher(req.params.id, req.user);
  const sid = parseId(req.params.sid);
  const groupId = req.body?.groupId ? loadGroup(course.id, req.body.groupId).id : null;
  const { changes } = run('UPDATE enrollments SET group_id = ? WHERE course_id = ? AND student_id = ?', groupId, course.id, sid);
  if (!changes) throw new HttpError(404, 'Öğrenci bu derse kayıtlı değil');
  res.json({ ok: true });
});

export default r;
