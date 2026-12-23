// Kullanıcının kendi hesabı: ilk giriş adımları (KVKK, sınıf, şifre) ve kişisel veri dökümü
import { Router } from 'express';
import { all, get, run, tx } from '../db.js';
import { HttpError, classYear } from '../errors.js';
import { hashPassword, publicUser, setSession } from '../auth.js';
import { googleClientId, kvkkVersion } from '../settings.js';
import { CLASS_LABEL, sendXlsx, tableSheet, toBuffer } from '../excel.js';
import { dateTr, timeTr } from '../time.js';

const r = Router();

r.get('/config', (_req, res) => res.json({ googleClientId: googleClientId() }));

r.post('/account/complete', (req, res) => {
  const b = req.body ?? {};
  const u = req.user;
  tx(() => {
    if (b.kvkkVersion !== undefined) {
      if (b.kvkkVersion !== kvkkVersion()) throw new HttpError(409, 'Aydınlatma metni güncellendi; sayfayı yenileyip tekrar okuyun');
      run(`UPDATE users SET kvkk_version = ?, kvkk_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`, b.kvkkVersion, u.id);
    }
    if (b.classYear !== undefined && u.role === 'student') run('UPDATE users SET class_year = ? WHERE id = ?', classYear(b.classYear), u.id);
    if (b.password !== undefined) {
      // Yalnızca geçici şifreyle açılmış hesapta; mevcut şifre sorulmadığı için başka durumda kabul edilmez
      if (!u.must_change_password) throw new HttpError(400, 'Şifre değişikliği beklenmiyor');
      if (typeof b.password !== 'string' || b.password.length < 6) throw new HttpError(400, 'Şifre en az 6 karakter olmalı');
      run('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', hashPassword(b.password), u.id);
    }
  });
  const fresh = get('SELECT * FROM users WHERE id = ?', u.id);
  if (b.password !== undefined) setSession(req, res, fresh); // şifre değişti: bu cihaz açık kalsın, diğerleri kapansın
  res.json({ user: publicUser(fresh) });
});

// KVKK md. 11: kişinin kendi verilerinin dökümü
r.get('/account/export.xlsx', async (req, res) => {
  const u = req.user;
  const at = (iso) => (iso ? `${dateTr(iso)} ${timeTr(iso)}` : null);
  const STATUS = { pending: 'Kontrol bekliyor', approved: 'Onaylandı', rejected: 'Reddedildi' };
  const sheets = [
    tableSheet('Hesap', ['Alan', 'Değer'], [
      ['Ad soyad', u.name], ['E-posta', u.email], ['Öğrenci no', u.student_no], ['Sınıf', CLASS_LABEL(u.class_year)],
      ['Hesap açılışı', at(u.created_at)], ['KVKK metni okundu', at(u.kvkk_at)],
      ['Bildirim açık cihaz sayısı', get('SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ?', u.id).n],
    ], [28, 40]),
    tableSheet('Dersler', ['Ders', 'Grup', 'Kayıt tarihi'],
      all(`SELECT c.name, g.name AS g, e.created_at FROM enrollments e JOIN courses c ON c.id = e.course_id
           LEFT JOIN course_groups g ON g.id = e.group_id WHERE e.student_id = ?`, u.id).map((x) => [x.name, x.g, at(x.created_at)]), [34, 18, 20]),
    tableSheet('Yoklamalar', ['Ders', 'Okutma', 'Yöntem', 'Merkeze uzaklık (m)', 'Konum doğruluğu (m)', 'Enlem', 'Boylam', 'Cihaz kimliği', 'IP'],
      all(`SELECT c.name, r.* FROM attendance_records r JOIN attendance_sessions a ON a.id = r.session_id JOIN courses c ON c.id = a.course_id
           WHERE r.student_id = ? ORDER BY r.id`, u.id)
        .map((x) => [x.name, at(x.created_at), x.method === 'manual' ? 'Elle eklendi' : 'QR', x.distance_m, x.accuracy, x.lat, x.lng, x.device_id, x.ip]),
      [30, 18, 14, 14, 14, 12, 12, 38, 18]),
    tableSheet('Reddedilen denemeler', ['Ders', 'Zaman', 'Neden', 'Uzaklık (m)'],
      all(`SELECT c.name, t.* FROM attendance_attempts t JOIN attendance_sessions a ON a.id = t.session_id JOIN courses c ON c.id = a.course_id
           WHERE t.student_id = ? ORDER BY t.id`, u.id).map((x) => [x.name, at(x.created_at), x.reason, x.distance_m]), [30, 18, 28, 12]),
    tableSheet('Görev teslimleri', ['Ders', 'Görev', 'Teslim', 'Not', 'Durum', 'Geri bildirim'],
      all(`SELECT c.name, t.title, s.* FROM submissions s JOIN tasks t ON t.id = s.task_id JOIN courses c ON c.id = t.course_id
           WHERE s.student_id = ? ORDER BY s.id`, u.id).map((x) => [x.name, x.title, at(x.created_at), x.note, STATUS[x.status], x.feedback]), [30, 34, 18, 30, 18, 34]),
    tableSheet('Anket yanıtları', ['Anket', 'Soru', 'Yanıt'], [
      ...all(`SELECT p.question AS poll, q.text AS q, q.options, a.* FROM poll_answers a JOIN poll_questions q ON q.id = a.question_id
              JOIN polls p ON p.id = q.poll_id WHERE a.student_id = ? ORDER BY p.id, q.position`, u.id)
        .map((x) => [x.poll, x.q, x.score ?? x.text ?? JSON.parse(x.options ?? '[]')[x.choice]]),
      ...all(`SELECT p.question, o.text FROM poll_votes v JOIN polls p ON p.id = v.poll_id JOIN poll_options o ON o.id = v.option_id WHERE v.student_id = ?`, u.id)
        .map((x) => [x.question, null, x.text]),
    ], [34, 44, 34]),
  ];
  sendXlsx(res, 'verilerim.xlsx', await toBuffer(sheets));
});

export default r;
