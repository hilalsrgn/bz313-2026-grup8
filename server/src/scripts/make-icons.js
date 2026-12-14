// PWA ikonlarını client/public/favicon.svg'den üretir: node src/scripts/make-icons.js
import sharp from 'sharp';
import path from 'node:path';
import fs from 'node:fs';

const pub = path.resolve(import.meta.dirname, '../../../client/public');
const svg = fs.readFileSync(path.join(pub, 'favicon.svg'));
const plane = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#0c4a6e"/><g transform="translate(16 16) scale(1.333)"><path fill="#fff" d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></g></svg>`;

for (const [file, size] of [['icon-192.png', 192], ['icon-512.png', 512]]) {
  await sharp(svg, { density: 600 }).resize(size, size).png().toFile(path.join(pub, file));
}
// iOS ve maskable ikonlar köşesiz, kenar boşluklu
await sharp(Buffer.from(plane), { density: 600 }).resize(180, 180).png().toFile(path.join(pub, 'apple-touch-icon.png'));
await sharp(Buffer.from(plane), { density: 600 }).resize(512, 512).png().toFile(path.join(pub, 'icon-maskable-512.png'));
console.log('İkonlar üretildi:', pub);
