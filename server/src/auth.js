import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { SECRETS } from './config.js';
import { get, run } from './db.js';
import { kvkkVersion } from './settings.js';
import { HttpError } from './errors.js';

const COOKIE = 'rb_session';
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;

export const hashPassword = (p) => bcrypt.hashSync(p, 10);
export const checkPassword = (p, hash) => bcrypt.compareSync(p, hash);

// Oturum anahtarı şifrenin parmak izini taşır: şifre değişince eski oturumların hepsi kendiliğinden geçersiz olur
const passwordMark = (user) => crypto.createHmac('sha256', SECRETS.jwtSecret).update(user.password_hash).digest('base64url').slice(0, 16);

// Hesap yokken de aynı süre harcanır; yanıt süresinden "bu numara kayıtlı mı" anlaşılmaz
const DUMMY_HASH = hashPassword(crypto.randomUUID());
export const checkLogin = (user, password) => checkPassword(password, user?.password_hash ?? DUMMY_HASH) && Boolean(user);

export function setSession(req, res, user) {
  const token = jwt.sign({ uid: user.id, pw: passwordMark(user) }, SECRETS.jwtSecret, { expiresIn: '30d', jwtid: crypto.randomUUID() });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: MAX_AGE_MS, path: '/' });
}

const readToken = (req) => jwt.verify(req.cookies?.[COOKIE] ?? '', SECRETS.jwtSecret, { algorithms: ['HS256'] });

/** Çıkış: yalnızca çerez silinmez, anahtar da geçersiz olur (kopyalanmış olsa bile çalışmaz) */
export function clearSession(req, res) {
  try {
    const { jti, exp } = readToken(req);
    run('DELETE FROM revoked_sessions WHERE expires_at < ?', Math.floor(Date.now() / 1000));
    if (jti) run('INSERT OR IGNORE INTO revoked_sessions (jti, expires_at) VALUES (?, ?)', jti, exp);
  } catch {
    /* geçerli oturum yok */
  }
  res.clearCookie(COOKIE, { path: '/' });
}

export function currentUser(req) {
  if (!req.cookies?.[COOKIE]) return null;
  try {
    const { uid, pw, jti } = readToken(req);
    if (jti && get('SELECT 1 FROM revoked_sessions WHERE jti = ?', jti)) return null;
    const user = get('SELECT * FROM users WHERE id = ?', uid);
    return user && pw === passwordMark(user) ? user : null;
  } catch {
    return null;
  }
}

export function requireAuth(req, _res, next) {
  const user = currentUser(req);
  if (!user) throw new HttpError(401, 'Oturum açmanız gerekiyor');
  req.user = user;
  next();
}

export const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) throw new HttpError(403, 'Bu işlem için yetkiniz yok');
  next();
};

export const isStaff = (u) => u.role === 'teacher' || u.role === 'admin';

export const publicUser = (u) =>
  u && {
    id: u.id, role: u.role, name: u.name, email: u.email, studentNo: u.student_no,
    classYear: u.class_year,
    // İlk girişte tamamlanması gerekenler (istemci bu ekranı göstermeden devam ettirmez)
    needsClass: u.role === 'student' && u.class_year === null,
    needsPassword: Boolean(u.must_change_password),
    needsKvkk: u.kvkk_version !== kvkkVersion(),
  };
