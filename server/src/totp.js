import crypto from 'node:crypto';
import { QR_STEP_MS } from './config.js';

// TOTP benzeri dinamik QR: her 15 sn'lik pencere için oturum sırrından HMAC ile token üretilir.
// Sır asla istemciye gönderilmez; hocanın ekranı güncel token'ı sunucudan çeker.
function tokenAt(secret, counter) {
  return crypto.createHmac('sha256', secret).update(String(counter)).digest('base64url').slice(0, 16);
}

export function currentToken(secret) {
  const now = Date.now();
  const counter = Math.floor(now / QR_STEP_MS);
  return { token: tokenAt(secret, counter), expiresInMs: (counter + 1) * QR_STEP_MS - now };
}

/** Geçerli ve bir önceki pencereyi kabul eder (ağ gecikmesi payı; en fazla ~30 sn). */
export function verifyToken(secret, token) {
  if (typeof token !== 'string' || !token) return false;
  const counter = Math.floor(Date.now() / QR_STEP_MS);
  const given = Buffer.from(token);
  return [counter, counter - 1].some((c) => {
    const expected = Buffer.from(tokenAt(secret, c));
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  });
}
