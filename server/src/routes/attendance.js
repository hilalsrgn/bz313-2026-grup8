import { Router } from 'express';
import crypto from 'node:crypto';
import { all, get, run } from '../db.js';
import { HttpError, num, parseId } from '../errors.js';
import { requireRole } from '../auth.js';
import { loadCourse, loadCourseAsTeacher, sessionAppliesSql, sessionEnrolledSql } from '../access.js';
import { currentToken, verifyToken } from '../totp.js';
import { haversine } from '../geo.js';
import { dayKey } from '../time.js';
import { CAMPUS, QR_STEP_MS, SESSION_MAX_HOURS } from '../config.js';

const r = Router();

const sessionOut = ({ secret, ...s }) => s;
const isExpired = (s) => Date.now() - new Date(s.started_at).getTime() > SESSION_MAX_HOURS * 3600_000;

function loadSessionAsTeacher(id, user) {
  const s = get('SELECT * FROM attendance_sessions WHERE id = ?', parseId(id));
  if (!s) throw new HttpError(404, 'Yoklama oturumu bulunamadı');
  const course = loadCourseAsTeacher(s.course_id, user);
  return { session: s, course };
}

/** Aynı gün, aynı kitle için açılacak sıradaki yoklamanın numarası (1. ders saati, 2. ders saati …) */
function nextLessonNo(courseId, groupId) {
  const today = dayKey(new Date());
  const rows = all(
    `SELECT started_at, lesson_no FROM attendance_sessions
     WHERE course_id = ? AND (group_id IS NULL OR group_id = ?) AND started_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')`,
    courseId, groupId,
  );
  return Math.min(12, 1 + Math.max(0, ...rows.filter((s) => dayKey(s.started_at) === today).map((s) => s.lesson_no ?? 1)));
}

function lessonNo(v) {
  const n = num(v);
  if (n === null || !Number.isInteger(n) || n < 1 || n > 12) throw new HttpError(400, 'Yoklama sırası 1-12 arası olmalı');
  return n;
}

// ---- Hoca: oturum yönetimi ----

r.post('/courses/:id/attendance/sessions', (req, res) => {
  const course = loadCourseAsTeacher(req.params.id, req.user);
  // groupId boşsa yoklama dersin tüm öğrencileri içindir; doluysa yalnızca o grubun öğrencileri içindir
  const groupId = req.body?.groupId ? parseId(req.body.groupId) : null;
  if (groupId && !get('SELECT 1 FROM course_groups WHERE id = ? AND course_id = ?', groupId, course.id)) {
    throw new HttpError(400, 'Geçersiz grup');
  }
  const open = get(
    `SELECT * FROM attendance_sessions WHERE course_id = ? AND IFNULL(group_id, 0) = ? AND ended_at IS NULL
     ORDER BY id DESC LIMIT 1`,
    course.id, groupId ?? 0,
  );
  if (open && !isExpired(open)) return res.json({ session: sessionOut(open), resumed: true });

  // Konum doğrulaması her zaman 3 binayı kapsayan sabit kampüs çemberine göre yapılır
  const { lastInsertRowid } = run(
    `INSERT INTO attendance_sessions (course_id, teacher_id, secret, lat, lng, accuracy, radius_m, group_id, lesson_no)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
    course.id, req.user.id, crypto.randomBytes(32).toString('hex'), CAMPUS.lat, CAMPUS.lng, CAMPUS.radiusM, groupId,
    req.body?.lessonNo ? lessonNo(req.body.lessonNo) : nextLessonNo(course.id, groupId),
  );
  res.status(201).json({ session: sessionOut(get('SELECT * FROM attendance_sessions WHERE id = ?', lastInsertRowid)) });
});

// Yanlış numaralanan yoklamanın sırasını düzelt (ör. 1. yoklama kazara kapatılıp yeniden açıldıysa)
r.put('/attendance/sessions/:id', (req, res) => {
  const { session: s } = loadSessionAsTeacher(req.params.id, req.user);
  run('UPDATE attendance_sessions SET lesson_no = ? WHERE id = ?', lessonNo(req.body?.lessonNo), s.id);
  res.json({ ok: true });
});

r.get('/attendance/sessions/:id', (req, res) => {
  const { session: s, course } = loadSessionAsTeacher(req.params.id, req.user);
  const records = all(
    `SELECT r.student_id, r.method, r.distance_m, r.accuracy, r.created_at, u.name, u.student_no
     FROM attendance_records r JOIN users u ON u.id = r.student_id
     WHERE r.session_id = ? ORDER BY r.created_at DESC`,
    s.id,
  );
  // Gelmeyenler: yalnızca bu yoklamanın hedef grubundaki öğrenciler
  const absent = all(
    `SELECT u.id, u.name, u.student_no FROM enrollments e JOIN users u ON u.id = e.student_id
     WHERE e.course_id = ? AND (? IS NULL OR e.group_id = ?)
       AND u.id NOT IN (SELECT student_id FROM attendance_records WHERE session_id = ?)
     ORDER BY u.name`,
    s.course_id, s.group_id, s.group_id, s.id,
  );
  const group = s.group_id ? get('SELECT id, name FROM course_groups WHERE id = ?', s.group_id) : null;
  const attempts = all(
    `SELECT a.id, a.reason, a.distance_m, a.created_at, u.name, u.student_no
     FROM attendance_attempts a JOIN users u ON u.id = a.student_id
     WHERE a.session_id = ? ORDER BY a.id DESC LIMIT 50`,
    s.id,
  );
  res.json({
    session: { ...sessionOut(s), expired: !s.ended_at && isExpired(s) },
    course: { id: course.id, name: course.name, weekly_hours: course.weekly_hours },
    group,
    records,
    absent,
    attempts,
  });
});

// Hocanın ekranındaki QR için güncel token (sır istemciye hiç gitmez)
r.get('/attendance/sessions/:id/qr', (req, res) => {
  const { session: s } = loadSessionAsTeacher(req.params.id, req.user);
  if (s.ended_at || isExpired(s)) throw new HttpError(410, 'Yoklama oturumu kapandı');
  res.json({ ...currentToken(s.secret), stepMs: QR_STEP_MS });
});

r.post('/attendance/sessions/:id/end', (req, res) => {
  const { session: s } = loadSessionAsTeacher(req.params.id, req.user);
  run(
    `UPDATE attendance_sessions SET ended_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND ended_at IS NULL`,
    s.id,
  );
  res.json({ ok: true });
});

// GPS sorunu yaşayan öğrenciyi hoca elle ekleyebilir (kayıt "manuel" olarak işaretlenir)
r.post('/attendance/sessions/:id/manual', (req, res) => {
  const { session: s } = loadSessionAsTeacher(req.params.id, req.user);
  const sid = parseId(req.body?.studentId);
  if (!get('SELECT 1 FROM enrollments WHERE course_id = ? AND student_id = ?', s.course_id, sid)) {
    throw new HttpError(400, 'Öğrenci bu derse kayıtlı değil');
  }
  run(`INSERT OR IGNORE INTO attendance_records (session_id, student_id, method) VALUES (?, ?, 'manual')`, s.id, sid);
  res.json({ ok: true });
});

r.delete('/attendance/sessions/:id/records/:sid', (req, res) => {
  const { session: s } = loadSessionAsTeacher(req.params.id, req.user);
  run('DELETE FROM attendance_records WHERE session_id = ? AND student_id = ?', s.id, parseId(req.params.sid));
  res.json({ ok: true });
});

// ---- Öğrenci: QR ile yoklama ----

r.post('/attendance/check-in', requireRole('student'), (req, res) => {
  const b = req.body ?? {};
  const s = get('SELECT * FROM attendance_sessions WHERE id = ?', parseId(b.sessionId));
  if (!s) throw new HttpError(404, 'Yoklama oturumu bulunamadı');
  const { course } = loadCourse(s.course_id, req.user); // derse kayıtlı değilse 403

  if (get('SELECT 1 FROM attendance_records WHERE session_id = ? AND student_id = ?', s.id, req.user.id)) {
    return res.json({ ok: true, already: true, courseName: course.name, courseId: course.id });
  }
  if (s.ended_at || isExpired(s)) throw new HttpError(410, 'Bu yoklama oturumu kapandı');

  const fail = (status, reason, message, distance = null) => {
    run(
      'INSERT INTO attendance_attempts (session_id, student_id, reason, distance_m) VALUES (?, ?, ?, ?)',
      s.id, req.user.id, reason, distance,
    );
    throw new HttpError(status, message);
  };

  if (s.group_id) {
    const mine = get('SELECT group_id FROM enrollments WHERE course_id = ? AND student_id = ?', s.course_id, req.user.id);
    if (mine?.group_id !== s.group_id) {
      const g = get('SELECT name FROM course_groups WHERE id = ?', s.group_id);
      fail(403, 'Farklı grup', `Bu yoklama yalnızca "${g?.name ?? 'diğer'}" grubu için açıldı. Grubun yanlışsa öğretim elemanına bildir.`);
    }
  }

  if (!verifyToken(s.secret, b.token)) {
    fail(400, 'QR süresi dolmuş', 'QR kodun süresi doldu. Ekrandaki güncel kodu tekrar okut.');
  }

  const deviceId = typeof b.deviceId === 'string' ? b.deviceId.slice(0, 100) : '';
  if (!deviceId) throw new HttpError(400, 'Cihaz kimliği alınamadı');
  if (get('SELECT 1 FROM attendance_records WHERE session_id = ? AND device_id = ? AND student_id <> ?', s.id, deviceId, req.user.id)) {
    fail(409, 'Aynı cihazdan ikinci öğrenci', 'Bu cihazdan bu derste başka bir öğrenci yoklama verdi. Her öğrenci kendi telefonunu kullanmalı.');
  }

  // Dünya üzerinde olmayan değer (ör. 1e308) "konum yok" sayılır; yoksa uzaklık hesaplanamaz ve kontrol atlanırdı
  const inRange = (v, max) => (v !== null && Math.abs(v) <= max ? v : null);
  const lat = inRange(num(b.lat), 90);
  const lng = inRange(num(b.lng), 180);
  let distance = null;
  if (s.lat !== null && s.lng !== null) {
    if (lat === null || lng === null) {
      fail(400, 'Konum yok', 'Konum bilgisi alınamadı. Konum iznini açıp tekrar dene.');
    }
    distance = Math.round(haversine(s.lat, s.lng, lat, lng));
    if (!(distance <= s.radius_m)) {
      fail(
        403, 'Konum dışında',
        `Kampüs alanının dışındasın (merkeze yaklaşık ${distance} m, izin verilen ${s.radius_m} m). Fakülte binalarından birinde olduğundan emin ol.`,
        distance,
      );
    }
  }

  run(
    `INSERT INTO attendance_records (session_id, student_id, method, accuracy, distance_m, device_id, ip)
     VALUES (?, ?, 'qr', ?, ?, ?, ?)`,
    // KVKK veri minimizasyonu: koordinat saklanmaz, yalnızca kampüs merkezine uzaklık yazılır
    s.id, req.user.id, num(b.accuracy), distance, deviceId, req.ip ?? null,
  );
  res.json({ ok: true, courseName: course.name, courseId: course.id, distance });
});

// ---- Ders yoklama özeti ----

r.get('/courses/:id/attendance', (req, res) => {
  const { course, isTeacher } = loadCourse(req.params.id, req.user);
  if (isTeacher) {
    const sessions = all(
      `SELECT a.id, a.started_at, a.ended_at, a.lesson_no, a.radius_m, (a.lat IS NOT NULL) AS has_location, a.group_id,
        g.name AS group_name, ${sessionEnrolledSql('a')} AS enrolled,
        (SELECT COUNT(*) FROM attendance_records r WHERE r.session_id = a.id) AS attended
       FROM attendance_sessions a LEFT JOIN course_groups g ON g.id = a.group_id
       WHERE a.course_id = ? ORDER BY a.id DESC`,
      course.id,
    ).map((s) => ({ ...s, expired: !s.ended_at && isExpired(s) }));
    const enrolled = get('SELECT COUNT(*) AS n FROM enrollments WHERE course_id = ?', course.id).n;
    return res.json({ sessions, enrolled, weeklyHours: course.weekly_hours });
  }
  const sessions = all(
    `SELECT a.id, a.started_at, a.ended_at, a.lesson_no, r.method, r.created_at AS checked_in_at, g.name AS group_name
     FROM attendance_sessions a
     LEFT JOIN attendance_records r ON r.session_id = a.id AND r.student_id = ?
     LEFT JOIN course_groups g ON g.id = a.group_id
     WHERE a.course_id = ? AND ${sessionAppliesSql('a', '?')} ORDER BY a.id DESC`,
    req.user.id, course.id, req.user.id, req.user.id,
  ).map((s) => {
    const closed = Boolean(s.ended_at) || isExpired(s);
    return { ...s, attended: Boolean(s.method), closed };
  });
  const attended = sessions.filter((s) => s.attended).length;
  const absences = sessions.filter((s) => s.closed && !s.attended).length;
  res.json({ sessions, total: sessions.length, attended, absences, limit: course.absence_limit });
});

export default r;
