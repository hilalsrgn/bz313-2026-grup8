import sharp from 'sharp';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { UPLOAD_DIR } from './config.js';
import { HttpError } from './errors.js';

// Windows'ta libvips dosya önbelleği okunan dosyaları kilitler; silme/taşıma için kapatıyoruz.
sharp.cache({ files: 0 });

// Güvenlik: yüklenen dosya yalnızca bu biçimlerdeyse açılır. SVG, HEIF, TIFF, GIF vb. çözücüler hiç çalışmaz
// (libvips/librsvg/libheif açıklarının çoğu bu çözücülerdedir).
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({ operation: ['VipsForeignLoadJpeg', 'VipsForeignLoadPng', 'VipsForeignLoadWebp'] });

export const filePath = (name) => path.join(UPLOAD_DIR, name);

const MAX_PIXELS = 100_000_000; // en büyük telefon fotoğraflarının üstünde; dosyası küçük ama açılınca dev olan görseli engeller

/**
 * Fotoğrafı WebP'ye çevirir (en fazla 1600 px) ve 400 px küçük resim üretir.
 * Sharp varsayılan olarak EXIF verisini (GPS konumu dahil) temizler.
 */
export async function savePhoto(buffer) {
  const id = crypto.randomUUID();
  const photo = `${id}.webp`;
  const thumb = `${id}_t.webp`;
  try {
    const base = sharp(buffer, { failOn: 'none', limitInputPixels: MAX_PIXELS }).rotate();
    await base
      .clone()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 72 })
      .toFile(filePath(photo));
    await base
      .clone()
      .resize({ width: 400, height: 400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 60 })
      .toFile(filePath(thumb));
  } catch {
    removeFiles(photo, thumb);
    throw new HttpError(400, 'Fotoğraf işlenemedi. Lütfen geçerli bir görsel yükleyin.');
  }
  return { photo, thumb };
}

/** Öğretim elemanının çizdiği şeffaf katmanı fotoğrafın KOPYASINA işler; orijinal korunur. */
export async function saveMarkup(photo, dataUrl) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl ?? '');
  if (!m) throw new HttpError(400, 'İşaretleme verisi geçersiz');
  const name = photo.replace(/\.webp$/, '_m.webp');
  try {
    const meta = await sharp(filePath(photo)).metadata();
    const overlay = await sharp(Buffer.from(m[1], 'base64'), { limitInputPixels: MAX_PIXELS })
      .resize(meta.width, meta.height, { fit: 'fill' })
      .png()
      .toBuffer();
    await sharp(filePath(photo)).composite([{ input: overlay }]).webp({ quality: 80 }).toFile(filePath(name));
  } catch {
    throw new HttpError(400, 'İşaretleme kaydedilemedi');
  }
  return name;
}

export function removeFiles(...names) {
  for (const n of names) if (n) fs.rmSync(filePath(n), { force: true });
}
