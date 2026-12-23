// Yönetici: kullanıcıyı ve kişisel kayıtlarını kalıcı olarak silme
import { Router } from 'express';
import { all, get, run, tx } from '../db.js';
import { HttpError, parseId } from '../errors.js';
import { requireRole } from '../auth.js';
import { removeFiles } from '../images.js';

const r = Router();

function loadTarget(req) {
  const u = get('SELECT * FROM users WHERE id = ?', parseId(req.params.id));
  if (!u) throw new HttpError(404, 'Kullanıcı bulunamadı');
  // Kendini silemediği için sistemde her zaman en az bir yönetici kalır
  if (u.id === req.user.id) throw new HttpError(409, 'Kendi hesabınızı silemezsiniz');
  return u;
}

// Onay penceresinde gösterilir: silinince ne gidecek?
r.get('/admin/users/:id/records', requireRole('admin'), (req, res) => {
  const u = loadTarget(req);
  const n = (sql) => get(sql, u.id).n;
  res.json({
    attendance: n('SELECT COUNT(*) AS n FROM attendance_records WHERE student_id = ?'),
    submissions: n('SELECT COUNT(*) AS n FROM submissions WHERE student_id = ?'),
    polls: n('SELECT COUNT(*) AS n FROM poll_responses WHERE student_id = ?') + n('SELECT COUNT(*) AS n FROM poll_votes WHERE student_id = ?'),
    courses: n('SELECT COUNT(*) AS n FROM courses WHERE teacher_id = ?'),
  });
});

r.delete('/admin/users/:id', requireRole('admin'), (req, res) => {
  const u = loadTarget(req);
  const files = tx(() => {
    const photos = all('SELECT photo, thumb, markup FROM submissions WHERE student_id = ?', u.id);
    // Kontrol edilmiş teslimlerin kilidi yalnızca bu tabloda adı geçen kullanıcı için, bu işlem boyunca açılır
    run('INSERT INTO user_deletions (user_id) VALUES (?)', u.id);

    // Öğrencinin kendi kayıtları
    for (const sql of [
      'DELETE FROM poll_answers WHERE student_id = ?',
      'DELETE FROM poll_responses WHERE student_id = ?',
      'DELETE FROM poll_votes WHERE student_id = ?',
      'DELETE FROM attendance_records WHERE student_id = ?',
      'DELETE FROM attendance_attempts WHERE student_id = ?',
      'DELETE FROM submissions WHERE student_id = ?',
      'DELETE FROM enrollments WHERE student_id = ?',
      'DELETE FROM push_subscriptions WHERE user_id = ?',
    ]) run(sql, u.id);

    // Öğretim elemanının dersleri silinmez (öğrencilerin kayıtları var): dersin diğer hocasına, yoksa silen yöneticiye geçer
    run('DELETE FROM course_teachers WHERE teacher_id = ?', u.id);
    for (const c of all('SELECT id FROM courses WHERE teacher_id = ?', u.id)) {
      const heir = get(
        `SELECT ct.teacher_id AS id FROM course_teachers ct JOIN users t ON t.id = ct.teacher_id
         WHERE ct.course_id = ? ORDER BY (t.role = 'teacher') DESC, ct.created_at, ct.teacher_id LIMIT 1`, c.id,
      )?.id ?? req.user.id;
      run('UPDATE courses SET teacher_id = ? WHERE id = ?', heir, c.id);
      run('INSERT OR IGNORE INTO course_teachers (course_id, teacher_id) VALUES (?, ?)', c.id, heir);
    }
    run('UPDATE attendance_sessions SET teacher_id = (SELECT c.teacher_id FROM courses c WHERE c.id = course_id) WHERE teacher_id = ?', u.id);
    run('UPDATE polls SET author_id = (SELECT c.teacher_id FROM courses c WHERE c.id = course_id) WHERE author_id = ?', u.id);
    run('UPDATE announcements SET author_id = ? WHERE author_id = ?', req.user.id, u.id);
    run('UPDATE submissions SET reviewed_by = NULL WHERE reviewed_by = ?', u.id);
    run('UPDATE tasks SET created_by = ? WHERE created_by = ?', req.user.id, u.id);
    run('UPDATE task_cards SET created_by = NULL WHERE created_by = ?', u.id);

    run('DELETE FROM users WHERE id = ?', u.id);
    run('DELETE FROM user_deletions WHERE user_id = ?', u.id);
    return photos.flatMap((s) => [s.photo, s.thumb, s.markup]);
  });
  removeFiles(...files);
  res.json({ ok: true });
});

export default r;
