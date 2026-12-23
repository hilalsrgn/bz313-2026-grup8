// UI testlerinin ortak parçaları. Bilgisayardaki Google Chrome ve Playwright WebKit (iPhone Safari motoru) kullanılır.
import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices, webkit } from 'playwright-core';

export { startServer } from '../../server/test/yardimci.js';
export { devices };
export const SHOTS = path.resolve(process.env.EKRAN_KLASORU || path.join(import.meta.dirname, 'ekranlar'));
fs.mkdirSync(SHOTS, { recursive: true });

export const openChrome = () => chromium.launch({ channel: 'chrome' });
export const openWebkit = () => webkit.launch().catch((e) => {
  throw new Error('iPhone tarayıcısı kurulu değil: npx playwright-core install webkit\n' + e.message);
});

export const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });

/** Sayfayı izler: beklenmeyen JavaScript hatası ya da güvenlik politikası ihlali listeye düşer */
export function watch(page, who, errors) {
  page.setDefaultTimeout(15_000);
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/status of (400|401|403|409|410|429)/.test(m.text())) errors.push(`${who}: ${m.text()}`);
  });
  page.on('dialog', (d) => d.accept());
  return page;
}

export async function login(page, origin, user, password, { first = false } = {}) {
  if (!page.url().includes('/login')) await page.goto(origin + '/login');
  await page.getByLabel('E-posta veya öğrenci numarası').fill(user);
  await page.getByLabel('Şifre').fill(password);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  if (first) await acceptKvkk(page);
}

export async function acceptKvkk(page) {
  await page.getByText('okudum, kişisel verilerimin').click();
  await page.getByRole('button', { name: 'Devam et' }).click();
}

export const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
