/** CSV hücresi (';' ayraçlı). Kullanıcının yazdığı metin =, +, -, @ ile başlıyorsa Excel onu formül sanıp çalıştırmasın diye başına ' konur. */
export function csvCell(v) {
  let s = String(v ?? '');
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
