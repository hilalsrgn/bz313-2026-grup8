// Şifre deneme sınırı (bellekte tutulur, sunucu yeniden başlayınca sıfırlanır).
// Fakülte ağında herkes aynı IP'den çıkabildiği için yalnızca IP'ye göre değil, hesap + IP'ye göre sayılır.
import { HttpError } from './errors.js';

const WINDOW_MS = 15 * 60_000;
const PER_ACCOUNT_IP = 10;
const PER_ACCOUNT = 50; // farklı ağlardan aynı hesaba yapılan toplam deneme
const fails = new Map(); // anahtar → { n, until }

const read = (key) => {
  const f = fails.get(key);
  if (f && f.until <= Date.now()) {
    fails.delete(key);
    return undefined;
  }
  return f;
};

export function loginGuard(account, ip) {
  const keys = [[`${account}|${ip}`, PER_ACCOUNT_IP], [`${account}`, PER_ACCOUNT]];
  for (const [key, max] of keys) {
    const f = read(key);
    if (f && f.n >= max) {
      const min = Math.max(1, Math.ceil((f.until - Date.now()) / 60_000));
      throw new HttpError(429, `Çok fazla hatalı deneme yapıldı. ${min} dakika sonra tekrar dene.`);
    }
  }
  return {
    fail() {
      if (fails.size > 10_000) for (const k of [...fails.keys()]) read(k);
      for (const [key] of keys) {
        const f = read(key);
        if (f) f.n++;
        else fails.set(key, { n: 1, until: Date.now() + WINDOW_MS });
      }
    },
    success() {
      fails.delete(keys[0][0]);
    },
  };
}
