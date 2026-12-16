// Task kartı PDF'lerini site geneli görev kartı kütüphanesine ekler (tekrar çalıştırmak güvenlidir).
// Öğretim elemanları kartları kendi derslerine kütüphaneden ekler.
// Kullanım: npm run import-tasks -- --dir "C:\yol\Task kartlar"
import { parseArgs } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { importCardToLibrary } from '../taskcards.js';

const { values } = parseArgs({ options: { dir: { type: 'string' } } });
if (!values.dir || !fs.existsSync(values.dir)) {
  console.error('Kullanım: npm run import-tasks -- --dir "<PDF klasörü>"');
  process.exit(1);
}
const files = fs.readdirSync(values.dir).filter((f) => /\.pdf$/i.test(f)).sort();
const counts = { added: 0, exists: 0, invalid: 0 };
for (const f of files) {
  const r = await importCardToLibrary(fs.readFileSync(path.join(values.dir, f)), f);
  counts[r.status]++;
  console.log(`${r.status === 'added' ? '+' : r.status === 'exists' ? '=' : '!'} ${r.card?.card_no ?? ''} ${r.card?.title ?? f}`);
}
console.log(`\nGörev kartı kütüphanesi: ${counts.added} eklendi, ${counts.exists} zaten vardı, ${counts.invalid} geçersiz.`);
