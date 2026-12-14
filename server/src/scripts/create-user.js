// Kullanım: npm run create-user -- --role teacher --name "Ad Soyad" --email hoca@erciyes.edu.tr --password gizli123
import { parseArgs } from 'node:util';
import { get, run } from '../db.js';
import { hashPassword } from '../auth.js';

const { values } = parseArgs({
  options: {
    role: { type: 'string', default: 'teacher' },
    name: { type: 'string' },
    email: { type: 'string' },
    password: { type: 'string' },
    'student-no': { type: 'string' },
  },
});

const { role, name, email, password } = values;
if (!['admin', 'teacher', 'student'].includes(role) || !name || !email || !password) {
  console.error('Kullanım: npm run create-user -- --role teacher|admin|student --name "Ad Soyad" --email e@posta --password sifre [--student-no 123]');
  process.exit(1);
}
if (get('SELECT 1 FROM users WHERE email = ?', email)) {
  console.error('Bu e-posta zaten kayıtlı.');
  process.exit(1);
}
run(
  'INSERT INTO users (role, name, email, student_no, password_hash) VALUES (?, ?, ?, ?, ?)',
  role, name, email.toLowerCase(), values['student-no'] ?? null, hashPassword(password),
);
console.log(`✓ ${role} hesabı oluşturuldu: ${email}`);
