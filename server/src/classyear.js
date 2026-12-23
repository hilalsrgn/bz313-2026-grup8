// Sınıf atlama: her eğitim yılı başında (1 Eylül) herkes bir üst sınıfa geçer, 4. sınıf 4'te kalır.
// users.class_term, sınıf bilgisinin hangi eğitim yılına ait olduğunu tutar (tetikleyici yazar, bkz. db.js);
// böylece yeni yılda kaydolan ya da sınıfı düzeltilen öğrenci ikinci kez atlatılmaz.
import { TERM_SQL, run } from './db.js';

export function promoteClasses() {
  return Number(run(
    `UPDATE users SET class_year = MIN(4, class_year + (${TERM_SQL} - class_term))
     WHERE role = 'student' AND class_year IS NOT NULL AND class_term < ${TERM_SQL}`,
  ).changes);
}

export function scheduleClassPromotion() {
  const tick = () => {
    try {
      const n = promoteClasses();
      if (n) console.log(`Yeni eğitim yılı: ${n} öğrencinin sınıfı güncellendi`);
    } catch (err) {
      console.error('[sınıf atlama]', err);
    }
  };
  tick();
  setInterval(tick, 3600_000).unref();
}
