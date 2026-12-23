import { get, run } from './db.js';
import { DEFAULT_KVKK_TEXT } from './kvkk.js';

const getSetting = (key) => get('SELECT value FROM settings WHERE key = ?', key)?.value ?? null;
export const setSetting = (key, value) =>
  run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, String(value));

export const googleClientId = () => getSetting('google_client_id') ?? process.env.GOOGLE_CLIENT_ID ?? '';

export const kvkkText = () => getSetting('kvkk_text') ?? DEFAULT_KVKK_TEXT;
export const kvkkVersion = () => Number(getSetting('kvkk_version') ?? 1);

/** Metin değişirse sürüm artar; tüm kullanıcılar bir sonraki girişte yeni metni görür. */
export function saveKvkk(text) {
  if (text === kvkkText()) return;
  const next = kvkkVersion() + 1;
  setSetting('kvkk_text', text);
  setSetting('kvkk_version', next);
}
