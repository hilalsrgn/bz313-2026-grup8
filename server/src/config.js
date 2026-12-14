import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import webpush from 'web-push';

export const SERVER_ROOT = path.resolve(import.meta.dirname, '..');
export const CLIENT_DIST = path.resolve(SERVER_ROOT, '..', 'client', 'dist');
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(SERVER_ROOT, 'data'));
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const PORT = Number(process.env.PORT) || 3000;
// Örn. "erciyes.edu.tr" verilirse öğrenciler yalnızca bu alan adındaki e-postayla kayıt olabilir.
export const STUDENT_EMAIL_DOMAIN = (process.env.STUDENT_EMAIL_DOMAIN || '').trim().toLowerCase();
export const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:havacilik@example.com';

export const QR_STEP_MS = 15_000; // QR her 15 saniyede yenilenir

// Kampüs konum çemberi: 3 binayı (B1, B2, B3) birlikte kapsayan ortak çember.
// En küçük kapsayan çember B1–B3 orta noktasında, ~151 m yarıçaplı (B2 içeride, merkeze ~68 m).
// GPS sapması (hangar/metal çatı) yüzünden öğrenci mağdur olmasın diye ~200 m pay eklendi.
export const CAMPUS_BUILDINGS = [
  { name: '1. bina', lat: 38.70659183235863, lng: 35.51918476981813 },
  { name: '2. bina', lat: 38.705324302540866, lng: 35.517267897470404 },
  { name: '3. bina', lat: 38.70468321078081, lng: 35.51670896601058 },
];
export const CAMPUS = {
  lat: Number(process.env.CAMPUS_LAT) || (CAMPUS_BUILDINGS[0].lat + CAMPUS_BUILDINGS[2].lat) / 2,
  lng: Number(process.env.CAMPUS_LNG) || (CAMPUS_BUILDINGS[0].lng + CAMPUS_BUILDINGS[2].lng) / 2,
  radiusM: Number(process.env.CAMPUS_RADIUS_M) || 350,
};
export const SESSION_MAX_HOURS = 4; // kapatılması unutulan yoklama bu süreden sonra kayıt kabul etmez

function loadSecrets() {
  const file = path.join(DATA_DIR, 'secrets.json');
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const vapid = webpush.generateVAPIDKeys();
  const secrets = {
    jwtSecret: crypto.randomBytes(48).toString('hex'),
    vapidPublicKey: vapid.publicKey,
    vapidPrivateKey: vapid.privateKey,
  };
  fs.writeFileSync(file, JSON.stringify(secrets, null, 2));
  return secrets;
}
export const SECRETS = loadSecrets();
