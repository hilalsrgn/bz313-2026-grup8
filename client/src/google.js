// Google Forms'ta form oluşturma. Öğretim elemanı kendi Google hesabıyla izin verir; form onun Drive'ında durur.
// drive.file yetkisi yalnızca bu uygulamanın oluşturduğu dosyalara erişir.
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
let gis;

/** Google oturum kütüphanesini önceden yükler (tıklama anında yüklenirse tarayıcı pencereyi engelleyebilir) */
export function loadGoogle() {
  gis ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = resolve;
    s.onerror = () => {
      gis = undefined;
      s.remove();
      reject(new Error('Google’a ulaşılamadı. İnternet bağlantını veya reklam engelleyicini kontrol et.'));
    };
    document.head.append(s);
  });
  return gis;
}

const getToken = (clientId) =>
  new Promise((resolve, reject) => {
    const fail = (e) => reject(new Error(
      e?.type === 'popup_closed' ? 'Google penceresi kapatıldı.'
        : e?.type === 'popup_failed_to_open' ? 'Tarayıcı Google penceresini engelledi. Açılır pencerelere izin verip tekrar dene.'
          : 'Google izni alınamadı.',
    ));
    window.google.accounts.oauth2
      .initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        callback: (r) => (r.access_token && window.google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE) ? resolve(r.access_token) : fail(r)),
        error_callback: fail,
      })
      .requestAccessToken();
  });

function formItem(q) {
  const question = { required: q.required };
  if (q.type === 'rating') question.scaleQuestion = { low: 1, high: 5, lowLabel: 'Kesinlikle katılmıyorum', highLabel: 'Kesinlikle katılıyorum' };
  else if (q.type === 'choice') question.choiceQuestion = { type: 'RADIO', options: [...new Set(q.options)].map((value) => ({ value })) };
  else question.textQuestion = { paragraph: true };
  return { title: q.text, questionItem: { question } };
}

/** → { formUrl, formEditUrl } */
export async function createGoogleForm(clientId, { title, description, questions }) {
  await loadGoogle();
  const token = await getToken(clientId);
  let formId;
  const call = async (url, body) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const where = formId ? ` Yarım kalan form Google Drive’ında: https://docs.google.com/forms/d/${formId}/edit` : '';
      throw new Error(`Google Forms hatası: ${data.error?.message ?? res.status}.${where}`);
    }
    return data;
  };
  const FORMS = 'https://forms.googleapis.com/v1/forms';
  const form = await call(FORMS, { info: { title, documentTitle: title } });
  formId = form.formId;
  await call(`${FORMS}/${formId}:batchUpdate`, {
    requests: [
      ...(description ? [{ updateFormInfo: { info: { description }, updateMask: 'description' } }] : []),
      ...questions.map((q, index) => ({ createItem: { item: formItem(q), location: { index } } })),
    ],
  });
  // 30 Haziran 2026'dan beri API ile açılan formlar yayınlanmamış gelir: yayınla ve bağlantıya sahip herkese aç
  await call(`${FORMS}/${formId}:setPublishSettings`, { publishSettings: { publishState: { isPublished: true, isAcceptingResponses: true } } });
  await call(`https://www.googleapis.com/drive/v3/files/${formId}/permissions`, { type: 'anyone', role: 'reader', view: 'published' });
  return { formUrl: form.responderUri, formEditUrl: `https://docs.google.com/forms/d/${formId}/edit` };
}
