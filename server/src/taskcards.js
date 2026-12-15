// Task kartı PDF'lerini (TK-xx) okuyup görev bilgisine çevirir.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { extractText, getDocumentProxy } from 'unpdf';
import { get, run } from './db.js';
import { filePath } from './images.js';

const clean = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
const upperFirst = (s) => (s ? s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1) : s);

function tidyDuration(d) {
  if (!d || d.length > 40) return null;
  if (/^\d+([.,]\d+)?$/.test(d)) return `${d} saat`;
  // satır sonunda kesilmiş parantezi at: "2 saat (motor yer" → "2 saat"
  if ((d.match(/\(/g) ?? []).length > (d.match(/\)/g) ?? []).length) return d.replace(/\s*\([^)]*$/, '');
  return d;
}

/** Dosya adından kart numarası: "TK-02 Burun Konisi.pdf" → "TK-02" */
export function cardNoFromName(name) {
  const m = /TK[-_ ]?(\d{1,3})/i.exec(name ?? '');
  return m ? `TK-${m[1].padStart(2, '0')}` : null;
}

export function titleFromName(name) {
  return clean(String(name ?? '').replace(/\.pdf$/i, '').replace(/^TK[-_ ]?\d{1,3}\s*/i, ''));
}

/** PDF metninden kart alanlarını çıkarır. Bulamadığı alanı null bırakır. */
export function parseCardText(text) {
  const t = String(text ?? '').replace(/\r/g, '');
  const cardNo = /\bKART NO\s*\n\s*(TK-\d{1,3})/.exec(t)?.[1] ?? /\b(TK-\d{1,3})\b/.exec(t)?.[1] ?? null;
  const listTitle = clean(/Uygulama listesi:\s*\d+\s*[.)-]?\s*([\s\S]*?)\n(?:KART NO|ATA\b|UÇAK)/.exec(t)?.[1]);
  const subject = clean(/TASK KART[^\n]*\n([\s\S]*?)\nUygulama listesi:/.exec(t)?.[1]);
  const ata = clean(/\nATA\s*\n([\s\S]*?)\n(?:UÇAK|SÜRE|Uygulama listesi)/.exec(t)?.[1]);
  const duration = clean(/\nSÜRE\s*\n([^\n]*)/.exec(t)?.[1]);
  const personnel = clean(/\nPERSONEL\s*\n([^\n]*)/.exec(t)?.[1]);
  const purpose = clean(/Amaç:\s*([\s\S]*?)\n(?:Referans|UYARI|DİKKAT|NOT:|Takım ve)/.exec(t)?.[1]);
  return {
    cardNo,
    title: upperFirst(listTitle) || null,
    subject: subject || null,
    ata: ata || null,
    duration: tidyDuration(duration),
    personnel: personnel && personnel.length < 80 ? personnel : null,
    purpose: purpose || null,
  };
}

/** PDF dosyasını okur; dosya adı yedek bilgi kaynağıdır. */
export async function parseTaskCard(buffer, fileName) {
  let fields = {};
  try {
    const pdf = await getDocumentProxy(new Uint8Array(buffer), { verbosity: 0 });
    const { text } = await extractText(pdf, { mergePages: true });
    fields = parseCardText(text);
  } catch {
    /* metni okunamayan PDF: dosya adından devam */
  }
  const cardNo = fields.cardNo ?? cardNoFromName(fileName);
  const title = (fields.title ?? titleFromName(fileName)) || cardNo || 'Görev kartı';
  const lines = [];
  if (fields.purpose) lines.push(`Amaç: ${fields.purpose}`);
  if (fields.subject) lines.push('', `Konu: ${fields.subject}`);
  const meta = [fields.ata && `ATA: ${fields.ata}`, fields.duration && `Süre: ${fields.duration}`, fields.personnel && `Personel: ${fields.personnel}`].filter(Boolean);
  if (meta.length) lines.push('', ...meta);
  lines.push('', 'Ayrıntılı adımlar için görev kartı PDF’ine bakın. Uygulamanın fotoğrafını yükleyin.');
  return { cardNo, title: title.slice(0, 150), description: lines.join('\n').trim().slice(0, 4000) };
}

export const isPdf = (buf) => buf?.length > 4 && buf.subarray(0, 5).toString('latin1') === '%PDF-';

/**
 * Bir task kartını site geneli kütüphaneye ekler. Aynı kart numarası varsa metnine dokunmaz
 * (yöneticinin düzenlemeleri korunur), yalnızca PDF'i eksikse ekler.
 * @returns {{ status: 'added'|'exists'|'invalid', card? }}
 */
export async function importCardToLibrary(buffer, fileName, userId = null) {
  if (!isPdf(buffer)) return { status: 'invalid', fileName };
  const parsed = await parseTaskCard(buffer, fileName);
  const existing = parsed.cardNo ? get('SELECT * FROM task_cards WHERE card_no = ?', parsed.cardNo) : null;
  if (existing && existing.pdf && fs.existsSync(filePath(existing.pdf))) return { status: 'exists', card: existing };

  const pdf = `${crypto.randomUUID()}.pdf`;
  fs.writeFileSync(filePath(pdf), buffer);
  if (existing) {
    run('UPDATE task_cards SET pdf = ? WHERE id = ?', pdf, existing.id);
    return { status: 'exists', card: get('SELECT * FROM task_cards WHERE id = ?', existing.id) };
  }
  const { lastInsertRowid } = run(
    'INSERT INTO task_cards (card_no, title, description, pdf, created_by) VALUES (?, ?, ?, ?, ?)',
    parsed.cardNo, parsed.title, parsed.description, pdf, userId,
  );
  return { status: 'added', card: get('SELECT * FROM task_cards WHERE id = ?', lastInsertRowid) };
}

/** PDF dosyası başka bir görev ya da kütüphane kartı tarafından kullanılmıyorsa siler. */
export function removePdfIfUnused(name) {
  if (!name) return;
  if (get('SELECT 1 FROM tasks WHERE pdf = ? UNION ALL SELECT 1 FROM task_cards WHERE pdf = ? LIMIT 1', name, name)) return;
  try {
    fs.unlinkSync(filePath(name));
  } catch {
    /* zaten yok */
  }
}
