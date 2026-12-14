import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { SECRETS } from './config.js';
import { get } from './db.js';
import { HttpError } from './errors.js';

const COOKIE = 'rb_session';
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;

export const hashPassword = (p) => bcrypt.hashSync(p, 10);
export const checkPassword = (p, hash) => bcrypt.compareSync(p, hash);

export function setSession(req, res, user) {
  const token = jwt.sign({ uid: user.id }, SECRETS.jwtSecret, { expiresIn: '30d' });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: MAX_AGE_MS, path: '/' });
}

export function clearSession(res) {
  res.clearCookie(COOKIE, { path: '/' });
}

export function currentUser(req) {
  const token = req.cookies?.[COOKIE];
  if (!token) return null;
  try {
    const { uid } = jwt.verify(token, SECRETS.jwtSecret);
    return get('SELECT * FROM users WHERE id = ?', uid) ?? null;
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
  u && { id: u.id, role: u.role, name: u.name, email: u.email, studentNo: u.student_no };
