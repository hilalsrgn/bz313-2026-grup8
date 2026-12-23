// Demo verisi: npm run seed
import { get, run, tx } from './db.js';
import { hashPassword } from './auth.js';

function user(role, name, email, studentNo, password) {
  const ex = get('SELECT id FROM users WHERE email = ?', email);
  if (ex) return ex.id;
  return Number(
    run('INSERT INTO users (role, name, email, student_no, password_hash, class_year) VALUES (?, ?, ?, ?, ?, ?)', role, name, email, studentNo, hashPassword(password), role === 'student' ? 2 : null).lastInsertRowid,
  );
}

tx(() => {
  user('admin', 'Sistem Yöneticisi', 'admin@erciyes.edu.tr', null, 'admin123');
  const teacher = user('teacher', 'Öğr. Gör. Demo Hoca', 'hoca@erciyes.edu.tr', null, 'hoca123');
  const students = [
    ['Ayşe Yılmaz', '1030000001'],
    ['Mehmet Kaya', '1030000002'],
    ['Zeynep Demir', '1030000003'],
  ].map(([name, no], i) => user('student', name, `ogrenci${i + 1}@erciyes.edu.tr`, no, 'ogrenci123'));

  let course = get(`SELECT * FROM courses WHERE join_code = 'DEMO01'`);
  if (!course) {
    const id = run(
      `INSERT INTO courses (name, code, term, teacher_id, join_code, absence_limit, weekly_hours) VALUES (?, ?, ?, ?, 'DEMO01', 4, 4)`,
      'Uçak Bakım Atölyesi I', 'UBA-201', '2026-2027 Güz', teacher,
    ).lastInsertRowid;
    course = get('SELECT * FROM courses WHERE id = ?', id);
    run('INSERT OR IGNORE INTO course_teachers (course_id, teacher_id) VALUES (?, ?)', id, teacher);
    for (const [title, desc] of [
      ['Emniyet teli (safety wire) uygulaması', 'İki cıvata arasında çift bükümlü emniyet teli uygulayın. Bükümler ve kuyruk uzunluğu net görünecek şekilde fotoğraflayın.'],
      ['Tork anahtarı ile cıvata sıkma', 'Verilen tork değerine göre sıkın; tork anahtarı ayarı ve bağlantı aynı karede görünsün.'],
      ['Perçin (rivet) sökme ve takma', 'Sac numune üzerinde 5 adet perçini sökün ve yenisini takın. Başlıkları yakından çekin.'],
    ]) run('INSERT INTO tasks (course_id, title, description) VALUES (?, ?, ?)', course.id, title, desc);
    const ann = run(
      'INSERT INTO announcements (author_id, title, body) VALUES (?, ?, ?)',
      teacher, 'Atölyeye hoş geldiniz',
      'Derslere iş güvenliği ekipmanlarınızla (gözlük, eldiven, iş ayakkabısı) gelmeniz zorunludur. Görev fotoğraflarını uygulama üzerinden yükleyin.',
    ).lastInsertRowid;
    run('INSERT INTO announcement_courses (announcement_id, course_id) VALUES (?, ?)', ann, course.id);
  }
  for (const s of students) run('INSERT OR IGNORE INTO enrollments (course_id, student_id) VALUES (?, ?)', course.id, s);
});

console.log(`
Demo verisi hazır.
  Yönetici : admin@erciyes.edu.tr  / admin123
  Hoca     : hoca@erciyes.edu.tr   / hoca123
  Öğrenci  : ogrenci1@erciyes.edu.tr (veya 1030000001) / ogrenci123   (ogrenci2, ogrenci3 de var)
  Ders katılım kodu: DEMO01
`);
