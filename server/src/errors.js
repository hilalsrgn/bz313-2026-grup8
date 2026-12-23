export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function parseId(value) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0) throw new HttpError(400, 'Geçersiz kimlik');
  return n;
}

/** Metin alanı doğrulama: kırpar, zorunluluk ve uzunluk kontrolü yapar. */
export function str(value, { field, max = 500, required = true } = {}) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (required && !s) throw new HttpError(400, `${field} zorunludur`);
  if (s.length > max) throw new HttpError(400, `${field} en fazla ${max} karakter olabilir`);
  return s || null;
}

/** Sınıf: 0 = hazırlık, 1-4 */
export function classYear(value) {
  const n = num(value);
  if (n === null || !Number.isInteger(n) || n < 0 || n > 4) throw new HttpError(400, 'Sınıf seçin');
  return n;
}

export const num = (v) => {
  if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
