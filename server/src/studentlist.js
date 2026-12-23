// Excel/CSV öğrenci listesini okur: sütunları başlıktan (ya da içerikten) tanır.
import * as XLSX from 'xlsx';
import * as cptable from 'xlsx/dist/cpexcel.full.mjs';
import { HttpError } from './errors.js';

XLSX.set_cptable(cptable); // eski .xls dosyalarındaki Türkçe karakterler için

const MAX_ROWS = 2000;
const MAX_UNZIPPED = 60 * 1024 * 1024;
const TR = { ı: 'i', ğ: 'g', ü: 'u', ş: 's', ö: 'o', ç: 'c', â: 'a', î: 'i', û: 'u' };
const key = (v) => String(v ?? '').toLocaleLowerCase('tr-TR').replace(/[ığüşöçâîû]/g, (c) => TR[c]).replace(/[^a-z0-9]/g, '');

// Her alan için kabul edilen başlıklar (öncelik sırasıyla)
const HEADERS = {
  no: ['ogrencino', 'ogrencinumarasi', 'ogrno', 'ogrencinu', 'okulno', 'okulnumarasi', 'numarasi', 'numara', 'studentno', 'studentnumber', 'studentid', 'no'],
  full: ['adsoyad', 'adisoyadi', 'adivesoyadi', 'advesoyad', 'adsoyadi', 'ogrenciadisoyadi', 'ogrenciadsoyad', 'ogrencininadisoyadi', 'isimsoyisim', 'ogrenci', 'namesurname', 'fullname', 'name'],
  first: ['ad', 'adi', 'isim', 'ogrenciadi', 'firstname'],
  last: ['soyad', 'soyadi', 'soyisim', 'ogrencisoyadi', 'surname', 'lastname'],
  email: ['eposta', 'epostaadresi', 'email', 'mail', 'mailadresi', 'emailadresi', 'kurumsaleposta', 'ogrencieposta'],
  year: ['sinif', 'sinifi', 'sinifyil', 'class', 'classyear'],
};

/** .xlsx bir zip'tir: açılınca toplam kaç bayt olacağını dosyayı açmadan içindekiler listesinden okur */
function unzippedSize(buf) {
  let total = 0;
  for (let i = buf.indexOf('PK\x01\x02', 0, 'latin1'); i >= 0 && i + 46 <= buf.length; i = buf.indexOf('PK\x01\x02', i + 46, 'latin1')) total += buf.readUInt32LE(i + 24);
  return total;
}

function readRows(buffer) {
  if (buffer[0] === 0x50 && buffer[1] === 0x4b && unzippedSize(buffer) > MAX_UNZIPPED) throw new HttpError(400, 'Excel dosyası çok büyük. Yalnızca öğrenci listesini içeren bir dosya yükleyin.');
  try {
    const bin = (buffer[0] === 0x50 && buffer[1] === 0x4b) || (buffer[0] === 0xd0 && buffer[1] === 0xcf);
    const opts = { sheetRows: MAX_ROWS + 50, cellFormula: false, cellHTML: false };
    let wb;
    if (bin) wb = XLSX.read(buffer, { type: 'buffer', ...opts });
    else {
      // CSV ya da ".xls" uzantılı HTML tablo (OBS çıktıları): UTF-8 değilse Windows-1254 kabul et
      let s;
      try {
        s = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
      } catch {
        s = new TextDecoder('windows-1254').decode(buffer);
      }
      if (s.includes('\0')) throw new Error('ikili dosya');
      wb = XLSX.read(s, { type: 'string', raw: true, ...opts });
    }
    return wb.SheetNames.map((n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '', blankrows: true }));
  } catch {
    throw new HttpError(400, 'Dosya okunamadı. Excel (.xlsx, .xls) ya da CSV dosyası yükleyin.');
  }
}

const cell = (v) => (typeof v === 'number' ? String(Math.trunc(v)) : String(v ?? '').replace(/\s+/g, ' ').trim());
const isNo = (v) => /^\d{5,15}$/.test(cell(v));

function detect(rows) {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const keys = rows[i].map(key);
    const find = (field) => {
      for (const h of HEADERS[field]) {
        const at = keys.indexOf(h);
        if (at >= 0) return at;
      }
      return -1;
    };
    const c = { no: find('no'), full: find('full'), first: find('first'), last: find('last'), email: find('email'), year: find('year') };
    if (c.no >= 0 && (c.full >= 0 || c.first >= 0)) return { start: i + 1, cols: c };
  }
  // Başlık yoksa: numaraya benzeyen sütun + en çok "Ad Soyad" biçimli metin içeren sütun
  const width = Math.max(0, ...rows.map((r) => r.length));
  const best = (test) => {
    let at = -1;
    let max = 0;
    for (let c = 0; c < width; c++) {
      const n = rows.filter((r) => test(r[c])).length;
      if (n > max) [at, max] = [c, n];
    }
    return at;
  };
  const no = best(isNo);
  const full = best((v) => /^[\p{L}'’.-]+( [\p{L}'’.-]+)+$/u.test(cell(v)));
  if (no < 0 || full < 0) return null;
  return { start: 0, cols: { no, full, first: -1, last: -1, email: best((v) => /^\S+@\S+\.\S+$/.test(cell(v))), year: -1 } };
}

function parseYear(v) {
  const s = key(v);
  if (/^haz/.test(s)) return 0;
  const m = s.match(/^([1-4])(sinif|snf)?$/);
  return m ? Number(m[1]) : null;
}

/** → [{ row, studentNo, name, email|null, classYear|null, problem|null }] */
export function parseStudentList(buffer) {
  for (const rows of readRows(buffer)) {
    const d = detect(rows);
    if (!d) continue;
    const { cols } = d;
    const at = (r, c) => (c >= 0 ? cell(r[c]) : '');
    const out = [];
    for (let i = d.start; i < rows.length; i++) {
      const r = rows[i];
      const studentNo = at(r, cols.no).replace(/\s/g, '');
      const name = cols.full >= 0 ? at(r, cols.full) : [at(r, cols.first), at(r, cols.last)].filter(Boolean).join(' ');
      if (!studentNo && !name) continue;
      // Başlıksız dosyada ve liste altındaki "Toplam: 40" gibi satırları öğrenci sanma
      if (!isNo(studentNo) && (!name || d.start === 0)) continue;
      const email = at(r, cols.email).toLowerCase();
      const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      let problem = null;
      if (!isNo(studentNo)) problem = 'Öğrenci numarası eksik veya hatalı';
      else if (!name) problem = 'Ad soyad eksik';
      else if (name.length > 100) problem = 'Ad soyad çok uzun';
      else if (email && !okEmail) problem = 'E-posta hatalı';
      out.push({ row: i + 1, studentNo, name, email: okEmail ? email : null, classYear: parseYear(at(r, cols.year)), problem });
      if (out.length > MAX_ROWS) throw new HttpError(400, `Tek dosyada en fazla ${MAX_ROWS} öğrenci olabilir`);
    }
    if (out.length) return out;
  }
  throw new HttpError(400, 'Dosyada öğrenci bulunamadı. “Öğrenci No” ve “Ad Soyad” sütunları olmalı; şablonu indirip kullanabilirsiniz.');
}
