// Tarih/saat gösterimi: sunucu hangi saat diliminde çalışırsa çalışsın Türkiye saati kullanılır.
const TZ = 'Europe/Istanbul';
const fmt = (opts, locale = 'tr-TR') => {
  const f = new Intl.DateTimeFormat(locale, { timeZone: TZ, ...opts });
  return (d) => f.format(new Date(d));
};

/** 2026-12-23 */
export const dayKey = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }, 'sv-SE');
/** 23.12.2026 */
export const dateTr = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' });
/** 14:05 */
export const timeTr = fmt({ hour: '2-digit', minute: '2-digit', hour12: false });
/** Çarşamba */
export const weekdayTr = fmt({ weekday: 'long' });

/** Tarihin ait olduğu haftanın pazartesisi (gün numarası) */
const mondayOf = (d) => {
  const days = Math.floor(Date.parse(`${dayKey(d)}T00:00:00Z`) / 86400_000);
  return days - ((days + 3) % 7); // 1970-01-01 perşembe
};
/** İlk yoklamanın alındığı hafta 1. hafta kabul edilir */
export const weekNo = (d, first) => (mondayOf(d) - mondayOf(first)) / 7 + 1;
