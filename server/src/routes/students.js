// Excel ile toplu öğrenci ekleme (öğretim elemanı kendi dersine, yönetici isterse yalnızca sisteme)
import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import { get, run, tx } from '../db.js';
import { HttpError, parseId } from '../errors.js';
import { requireRole } from '../auth.js';
import { loadCourseAsTeacher } from '../access.js';
import { STUDENT_EMAIL_DOMAIN } from '../config.js';
import { parseStudentList } from '../studentlist.js';
import { credentialsWorkbook, sendXlsx, templateWorkbook } from '../excel.js';

const r = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const tempPassword = () => Array.from({ length: 8 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

r.get('/students/import-template.xlsx', requireRole('teacher', 'admin'), async (_req, res) => {
  sendXlsx(res, 'ogrenci-listesi-sablonu.xlsx', await templateWorkbook());
});

/** Her satır için ne yapılacağını belirler: new | enroll | exists | error */
function plan(rows, courseId) {
  const numbers = new Set();
  const emails = new Set();
  return rows.map((x) => {
    const email = x.email ?? `${x.studentNo}@${STUDENT_EMAIL_DOMAIN || 'erciyes.edu.tr'}`;
    const out = { ...x, email };
    const fail = (message) => ({ ...out, status: 'error', message });
    if (x.problem) return fail(x.problem);
    if (numbers.has(x.studentNo)) return fail('Dosyada aynı numara birden fazla');
    numbers.add(x.studentNo);
    const user = get('SELECT id, name, email, role FROM users WHERE student_no = ?', x.studentNo);
    if (user) {
      const enrolled = courseId && get('SELECT 1 FROM enrollments WHERE course_id = ? AND student_id = ?', courseId, user.id);
      return { ...out, name: user.name, email: user.email, userId: user.id, status: courseId && !enrolled ? 'enroll' : 'exists' };
    }
    if (emails.has(email) || get('SELECT 1 FROM users WHERE email = ?', email)) return fail(`${email} başka bir hesapta kayıtlı`);
    emails.add(email);
    return { ...out, status: 'new' };
  });
}

r.post('/students/import', requireRole('teacher', 'admin'), upload.single('file'), async (req, res) => {
  const courseId = req.body?.courseId ? loadCourseAsTeacher(req.body.courseId, req.user).id : null;
  if (!courseId && req.user.role !== 'admin') throw new HttpError(400, 'Ders seçin');
  const groupId = courseId && req.body.groupId ? parseId(req.body.groupId) : null;
  if (groupId && !get('SELECT 1 FROM course_groups WHERE id = ? AND course_id = ?', groupId, courseId)) throw new HttpError(400, 'Geçersiz grup');
  if (!req.file) throw new HttpError(400, 'Excel dosyası seçin');

  const parsed = parseStudentList(req.file.buffer);
  const summary = (rows) => {
    const n = (s) => rows.filter((x) => x.status === s).length;
    return {
      counts: { new: n('new'), enroll: n('enroll'), exists: n('exists'), error: n('error') },
      rows: rows.map(({ row, studentNo, name, email, classYear, status, message }) => ({ row, studentNo, name, email, classYear, status, message })),
    };
  };
  if (req.body.preview === '1') return res.json(summary(plan(parsed, courseId)));

  // Şifre özetleri yavaş hesaplanır; veritabanı işleminden önce ve sunucuyu kilitlemeden üretilir.
  // Rastgele ve ilk girişte değiştirilen şifreler olduğu için maliyet 8 yeterli.
  const secrets = new Map();
  for (const x of plan(parsed, courseId)) {
    if (x.status !== 'new') continue;
    const password = tempPassword();
    secrets.set(x.studentNo, { studentNo: x.studentNo, name: x.name, email: x.email, password, hash: await bcrypt.hash(password, 8) });
  }
  // Şifre listesi kayıttan önce hazırlanır: üretilemezse hesap da açılmaz, şifreler kaybolmaz
  const credentials = secrets.size ? (await credentialsWorkbook([...secrets.values()])).toString('base64') : null;
  const rows = tx(() => {
    // Bu arada başka bir istek aynı öğrenciyi eklemiş olabilir: planı işlem içinde yeniden çıkar
    const final = plan(parsed, courseId);
    const fresh = final.filter((x) => x.status === 'new');
    if (fresh.length !== secrets.size || fresh.some((x) => !secrets.has(x.studentNo))) {
      throw new HttpError(409, 'Öğrenci kayıtları bu sırada değişti, tekrar deneyin');
    }
    for (const x of final) {
      if (x.status === 'error') continue;
      let userId = x.userId;
      if (x.status === 'new') {
        userId = run(
          `INSERT INTO users (role, name, email, student_no, password_hash, class_year, must_change_password) VALUES ('student', ?, ?, ?, ?, ?, 1)`,
          x.name, x.email, x.studentNo, secrets.get(x.studentNo).hash, x.classYear,
        ).lastInsertRowid;
      } else if (x.classYear !== null) {
        // Öğretim elemanının listesi yalnızca boş sınıfı doldurur; yöneticinin listesi günceller
        run(`UPDATE users SET class_year = ? WHERE id = ? AND (class_year IS NULL OR ?)`, x.classYear, userId, req.user.role === 'admin' ? 1 : 0);
      }
      if (courseId) {
        run('INSERT OR IGNORE INTO enrollments (course_id, student_id) VALUES (?, ?)', courseId, userId);
        if (groupId) run('UPDATE enrollments SET group_id = ? WHERE course_id = ? AND student_id = ? AND group_id IS NULL', groupId, courseId, userId);
      }
    }
    return final;
  });
  res.json({
    ...summary(rows),
    // Geçici şifreler yalnızca bu yanıtta verilir; sunucuda açık hâli saklanmaz
    credentialsXlsx: credentials,
  });
});

export default r;
