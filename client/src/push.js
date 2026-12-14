import { api } from './api';

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

function urlBase64ToUint8Array(base64) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Bir promise'i en fazla `ms` kadar bekler; süre dolarsa `fallback` döner. */
export function withTimeout(promise, ms, fallback = null) {
  return Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(fallback), ms))]);
}

/**
 * Service worker kaydını döner. `navigator.serviceWorker.ready` kayıt hiç yapılamazsa
 * (ör. kendinden imzalı sertifika, gizli sekme) SONSUZA KADAR bekler; bu yüzden zaman aşımı kullanıyoruz.
 */
async function getRegistration(ms = 3000) {
  if (!('serviceWorker' in navigator)) return null;
  return withTimeout(navigator.serviceWorker.ready, ms).catch(() => null);
}

export async function getSubscription() {
  if (!pushSupported()) return null;
  const reg = await getRegistration();
  if (!reg) return null;
  return withTimeout(reg.pushManager.getSubscription(), 3000).catch(() => null);
}

export async function enablePush() {
  if (!pushSupported()) {
    throw new Error(
      isIos() && !isStandalone()
        ? 'iPhone’da bildirim için önce Safari’de Paylaş → “Ana Ekrana Ekle” ile uygulamayı yükleyin.'
        : 'Bu tarayıcı anlık bildirimleri desteklemiyor.',
    );
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Bildirim izni verilmedi. Tarayıcı ayarlarından izin verebilirsin.');
  const reg = await getRegistration(8000);
  if (!reg) {
    throw new Error('Uygulama arka plan servisi başlatılamadı. Bildirimler için geçerli sertifikalı HTTPS bağlantısı gerekir.');
  }
  const { publicKey } = await api('/push/public-key');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
  }
  await api('/push/subscribe', { method: 'POST', body: sub.toJSON() });
  return sub;
}

export async function disablePush() {
  const sub = await getSubscription();
  if (!sub) return;
  await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe();
}
