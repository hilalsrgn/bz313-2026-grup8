import webpush from 'web-push';
import { SECRETS, VAPID_SUBJECT } from './config.js';
import { all, run } from './db.js';

webpush.setVapidDetails(VAPID_SUBJECT, SECRETS.vapidPublicKey, SECRETS.vapidPrivateKey);

export async function notifyUsers(userIds, payload) {
  if (!userIds.length) return;
  const subs = all(
    'SELECT * FROM push_subscriptions WHERE user_id IN (SELECT value FROM json_each(?))',
    JSON.stringify(userIds),
  );
  const body = JSON.stringify(payload);
  await Promise.allSettled(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
          TTL: 24 * 3600,
        });
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) run('DELETE FROM push_subscriptions WHERE id = ?', s.id);
        else console.warn('[push] gönderilemedi:', err.statusCode ?? err.message);
      }
    }),
  );
}

/** Dersin tüm öğrencilerine bildirim gönderir (arka planda; isteği bekletmez). */
export function notifyCourseStudents(courseId, payload) {
  const ids = all('SELECT student_id FROM enrollments WHERE course_id = ?', courseId).map((r) => r.student_id);
  notifyUsers(ids, payload).catch((err) => console.error('[push]', err));
}
