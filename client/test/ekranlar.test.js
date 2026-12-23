// UI testi: öğretim elemanı ve yönetici bilgisayarda (Chrome), öğrenciler Android ve iPhone görünümünde siteyi kullanır.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { SHOTS, acceptKvkk, devices, fits, login, openChrome, openWebkit, shot, startServer, watch } from './ortak.js';

const DESKTOP = { viewport: { width: 1200, height: 850 }, acceptDownloads: true };
const CAMPUS = { latitude: 38.7056, longitude: 35.5179, accuracy: 10 };
const errors = [];
const google = [];
let srv, cr, wk, t, a, s, d, cred, B, tmp, xssRan = false;

const heading = (p, name) => p.getByRole('heading', { name }).first().waitFor();
const button = (p, name, exact = false) => p.getByRole('button', { name, exact });

before(async () => {
  [srv, cr, wk] = await Promise.all([startServer(3990), openChrome(), openWebkit()]);
  B = srv.origin;
  tmp = srv.dataDir;
  const mobile = { permissions: ['geolocation'], geolocation: CAMPUS };
  const [ct, ca, cs, cd] = await Promise.all([cr.newContext(DESKTOP), cr.newContext(DESKTOP), wk.newContext(devices['iPhone 14']), cr.newContext({ ...devices['Pixel 7'], ...mobile })]);
  // Gerçek Google hesabına dokunulmaz; Google'ın yanıtları taklit edilir
  await ct.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:o=>({requestAccessToken:()=>setTimeout(()=>o.callback({access_token:"T",scope:o.scope}),10)})}}}' }));
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await ct.route(/googleapis\.com/, (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    google.push(new URL(r.request().url()).pathname);
    return r.fulfill({ headers: cors, json: { formId: 'FORM1', responderUri: 'https://docs.google.com/forms/d/e/PUB1/viewform' } });
  });
  [t, a, s, d] = await Promise.all([[ct, 'öğretim elemanı'], [ca, 'yönetici'], [cs, 'iPhone'], [cd, 'Android']].map(async ([c, who]) => watch(await c.newPage(), who, errors)));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Öğrenci No', 'Adı', 'Soyadı', 'Sınıf'], [1037000001, 'Çağrı', 'Işık', 1], [1037000002, 'Şule', 'Öğüt', ''], ['1030000001', 'Ayşe', 'Yılmaz', 2], ['', 'Numarasız', 'Kişi', 1]]), 'L');
  fs.writeFileSync(path.join(tmp, 'liste.xlsx'), XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
});
after(async () => {
  await Promise.all([cr?.close(), wk?.close()]);
  await srv?.stop();
});

test('UI-01 Yanlış şifrede uyarı çıkar, doğru şifreyle KVKK adımından sonra panel açılır', async () => {
  await login(t, B, 'hoca@erciyes.edu.tr', 'yanlis');
  await t.getByText('şifre hatalı').waitFor();
  await login(t, B, 'hoca@erciyes.edu.tr', 'hoca123');
  await t.getByText('Hoş geldin').first().waitFor();
  await shot(t, '01-kvkk-adimi');
  await acceptKvkk(t);
  await heading(t, 'Derslerim');
});

test('UI-02 Yeni ders açılır, haftalık saati düzenlenir', async () => {
  await button(t, 'Yeni ders').click();
  await t.getByLabel('Ders adı').fill('Motor Atölyesi');
  await t.getByLabel('Haftalık ders saati').fill('3');
  await button(t, 'Dersi oluştur').click();
  await t.getByText('Haftada 3 saat').waitFor();
  await button(t, 'Dersi düzenle').click();
  await t.getByLabel('Haftalık ders saati').fill('4');
  await button(t, 'Kaydet').click();
  await t.getByText('Haftada 4 saat').waitFor();
});

test('UI-03 Excel’den öğrenci eklenir, geçici şifre listesi iner', async () => {
  await button(t, 'Öğrenciler & Rapor').click();
  await button(t, 'Excel’den öğrenci ekle').click();
  await t.locator('input[type=file]').setInputFiles(path.join(tmp, 'liste.xlsx'));
  await button(t, '3 öğrenciyi ekle').waitFor();
  await shot(t, '02-excel-onizleme');
  const [dl] = await Promise.all([t.waitForEvent('download'), button(t, '3 öğrenciyi ekle').click()]);
  await dl.saveAs(path.join(tmp, 'sifreler.xlsx'));
  cred = XLSX.utils.sheet_to_json(XLSX.read(fs.readFileSync(path.join(tmp, 'sifreler.xlsx'))).Sheets['Geçici şifreler']);
  assert.equal(cred.length, 2);
  await button(t, 'Kapat').last().click();
  await t.getByText('Çağrı Işık').waitFor();
});

test('UI-04 Aynı gün iki yoklama alınır, elle öğrenci eklenir, Excel iner', async () => {
  for (const n of ['1', '2']) {
    await button(t, 'Yoklama', true).click();
    await button(t, 'Yoklamayı başlat').click();
    await t.getByAltText('Yoklama QR kodu').waitFor();
    assert.equal(await t.locator('select').first().inputValue(), n);
    if (n === '2') {
      const m = t.locator('select').last();
      await m.selectOption({ index: 1 });
      await m.locator('xpath=following-sibling::button').click();
      await t.getByText('Manuel', { exact: true }).waitFor();
    }
    await button(t, 'Yoklamayı bitir').click();
    await t.getByText(/Kapandı/).waitFor();
    await t.getByRole('link', { name: 'Motor Atölyesi' }).click();
  }
  const [dl] = await Promise.all([t.waitForEvent('download'), t.getByRole('link', { name: 'Yoklamayı Excel’e aktar' }).click()]);
  assert.match(dl.suggestedFilename(), /yoklama\.xlsx$/);
});

test('UI-05 Elle görev kartı eklenir', async () => {
  await button(t, 'Görevler', true).click();
  await button(t, 'Manuel görev kartı ekle').click();
  await t.getByLabel('Kart no').fill('EK-7');
  await t.getByLabel('Görev başlığı').fill('Buji değişimi');
  await t.getByText('kütüphanesine de kaydet').click();
  await button(t, 'Görevi yayınla').click();
  await t.getByText('Buji değişimi').waitFor();
});

test('UI-06 Google Forms bağlantısı paylaşılır', async () => {
  await button(t, 'Anketler', true).click();
  await button(t, 'Değerlendirme anketi oluştur').click();
  await t.getByText('Google Forms', { exact: true }).click();
  await t.getByText('bağlantısını paylaşabilirsin').click();
  await t.getByLabel('Google Forms bağlantısı').fill('https://docs.google.com/forms/d/1abcDEF/edit');
  await t.getByLabel('Anket başlığı').fill('Bağlantılı anket');
  await button(t, 'Öğrencilerle paylaş').click();
  await t.getByText('Bağlantılı anket').waitFor();
});

test('UI-07 Yönetici panelinin 9 sekmesi de açılır', async () => {
  await login(a, B, 'admin@erciyes.edu.tr', 'admin123', { first: true });
  await heading(a, 'Yönetim paneli');
  for (const tab of ['genel', 'devamsizlik', 'teslimler', 'kartlar', 'gorevler', 'duyurular', 'dersler', 'kullanicilar', 'ayarlar']) {
    await a.goto(`${B}/admin?tab=${tab}`);
    await a.waitForLoadState('networkidle');
    assert.ok((await a.locator('main').innerText()).length > 200, tab);
    if (tab === 'genel') await shot(a, '03-yonetici-paneli');
  }
});

test('UI-08 Yönetici ayar kaydeder ve derse görev ekler', async () => {
  await a.getByLabel('Google istemci kimliği').fill('123-abc.apps.googleusercontent.com');
  await button(a, 'Kaydet', true).click();
  await a.getByText('Kaydedildi').waitFor();
  await a.goto(B + '/admin?tab=gorevler');
  await button(a, 'Manuel görev kartı ekle').click();
  await a.locator('form select').selectOption({ label: 'Motor Atölyesi' });
  await a.getByLabel('Görev başlığı').fill('Yönetici görevi');
  await button(a, 'Görevi yayınla').click();
  await a.getByRole('link', { name: 'Yönetici görevi' }).waitFor();
});

test('UI-09 Siteden Google Forms anketi oluşturulur (taklit Google ile)', async () => {
  await t.reload();
  await button(t, 'Değerlendirme anketi oluştur').click();
  await button(t, 'Uygulama değerlendirme').click();
  await t.getByText('Google Forms', { exact: true }).last().click();
  await t.waitForFunction(() => window.google);
  await button(t, 'Google Forms’ta oluştur ve paylaş').click();
  await heading(t, 'Uygulama (Hangar) Değerlendirmesi');
  assert.deepEqual(google, ['/v1/forms', '/v1/forms/FORM1:batchUpdate', '/v1/forms/FORM1:setPublishSettings', '/drive/v3/files/FORM1/permissions']);
});

test('UI-10 Duyuru sınıfa, derse ve herkese ayrı ayrı gönderilir', async () => {
  await t.getByRole('link', { name: 'Duyurular' }).last().click();
  assert.ok(await button(t, 'Yayınla').isDisabled(), 'hedef seçilmeden gönderilemez');
  const send = async (title, pick) => {
    await pick();
    await t.getByLabel('Başlık').fill(title);
    await t.getByLabel('Duyuru', { exact: true }).fill('Metin');
    await button(t, 'Yayınla').click();
    await heading(t, title);
  };
  await send('Birinci sınıflara', async () => {
    await button(t, 'Sınıf', true).click();
    await button(t, '1. sınıf').click();
  });
  await send('Motor dersine', async () => {
    await button(t, 'Dersi alanlar').click();
    await t.getByText('Motor Atölyesi').first().click();
  });
  await send('Herkese açık', () => button(t, 'Herkes', true).click());
  await shot(t, '04-duyurular');
});

test('UI-11 Yanlış açılan ders silinir, öğrenci kaydı olan ders silinmez', async () => {
  await t.goto(B + '/');
  await button(t, 'Yeni ders').click();
  await t.getByLabel('Ders adı').fill('Yanlış Ders');
  await button(t, 'Dersi oluştur').click();
  await button(t, 'Dersi düzenle').click();
  await button(t, 'Dersi sil').click();
  await heading(t, 'Derslerim');
  await t.getByText('Motor Atölyesi').first().waitFor();
  assert.equal(await t.getByText('Yanlış Ders').count(), 0);
  await t.goto(B + '/courses/2');
  await button(t, 'Dersi düzenle').click();
  await button(t, 'Dersi sil').click();
  await t.getByText('kayıtlar kaybolmasın diye ders silinemez').waitFor();
});

test('UI-12 iPhone: geçici şifreyle ilk giriş, şifre ve sınıf seçimi', async () => {
  await login(s, B, '1037000002', cred[1]['Geçici şifre']);
  await s.getByText('Hoş geldin').first().waitFor();
  await s.getByLabel('Yeni şifre', { exact: false }).first().fill('yenisifre');
  await s.getByLabel('Yeni şifre (tekrar)').fill('yenisifre');
  await s.getByLabel('Sınıfın').selectOption('3');
  assert.ok(await fits(s), 'yana taşma yok');
  await acceptKvkk(s);
  await heading(s, 'Derslerim');
  assert.ok(await fits(s));
  await shot(s, '05-iphone-ana-sayfa');
});

test('UI-13 iPhone: öğrenci yalnızca kendisine gelen duyuruları görür', async () => {
  await s.getByRole('link', { name: 'Duyurular' }).click();
  await heading(s, 'Motor dersine');
  await heading(s, 'Herkese açık');
  assert.equal(await s.getByText('Birinci sınıflara').count(), 0);
  assert.ok(await fits(s));
});

test('UI-14 iPhone: anket, yoklama, profil ve kılavuz ekranları', async () => {
  await s.goto(B + '/courses/2?tab=anketler');
  assert.match(await s.getByRole('link', { name: 'Google Forms’ta yanıtla' }).first().getAttribute('href'), /PUB1\/viewform/);
  await s.goto(B + '/courses/2?tab=yoklama');
  await s.getByText('2. yoklama').waitFor();
  assert.ok(await fits(s));
  await shot(s, '06-iphone-devamsizlik');
  await s.goto(B + '/profile');
  await s.getByText('3. sınıf').waitFor();
  await button(s, 'Yanlış mı? Düzelt').click();
  await s.locator('select').selectOption('2');
  await s.getByText('2. sınıf').first().waitFor();
  assert.ok(await fits(s));
  await s.getByRole('link', { name: 'Kullanım kılavuzu' }).last().click();
  await s.getByText('QR ile yoklama verme').waitFor();
  assert.ok(await fits(s));
});

test('UI-15 iPhone: yeni öğrenci kaydı', async () => {
  const c = await wk.newContext(devices['iPhone 14']);
  const p = watch(await c.newPage(), 'kayıt', errors);
  await p.goto(B + '/register');
  await p.getByLabel('Ad soyad').fill('Deniz Test');
  await p.getByLabel('Öğrenci numarası').fill('1036666666');
  await p.getByLabel('Sınıf').selectOption('1');
  await p.getByLabel('Okul e-postası').fill('deniz@erciyes.edu.tr');
  await p.getByLabel('Şifre').fill('secret1');
  assert.ok(await fits(p));
  assert.ok(await button(p, 'Kayıt ol').isDisabled(), 'KVKK işaretlenmeden kayıt olunamaz');
  await p.getByText('okudum, kişisel verilerimin').click();
  await button(p, 'Kayıt ol').click();
  await p.getByText('Birinci sınıflara').waitFor();
  assert.equal(await p.getByText('Motor dersine').count(), 0);
  await c.close();
});

test('UI-16 Android: QR bağlantısı ve konumla yoklama verilir, öğretim elemanı canlı görür', async () => {
  await login(d, B, 'ogrenci1@erciyes.edu.tr', 'ogrenci123', { first: true });
  await heading(d, 'Derslerim');
  await t.goto(B + '/courses/1?tab=yoklama');
  await button(t, 'Yoklamayı başlat').click();
  await t.getByAltText('Yoklama QR kodu').waitFor();
  const id = t.url().match(/(\d+)\D*$/)[1];
  const scan = async () => {
    const { token } = await t.evaluate((i) => fetch(`/api/attendance/sessions/${i}/qr`).then((r) => r.json()), id);
    await d.goto(`${B}/scan?s=${id}&t=${encodeURIComponent(token)}`);
  };
  await d.context().setGeolocation({ latitude: 39.92, longitude: 32.85, accuracy: 10 });
  await scan();
  await d.getByText(/Kampüs alanının dışındasın/).waitFor();
  await d.context().setGeolocation(CAMPUS);
  await scan();
  await d.getByText('Yoklaman alındı', { exact: true }).waitFor();
  await shot(d, '07-android-yoklama');
  await t.getByText('Katılanlar (1)').waitFor();
  await t.getByText('1 / 3').waitFor();
  await shot(t, '08-canli-yoklama');
  await button(t, 'Yoklamayı bitir').click();
});

test('UI-17 Android: görev fotoğrafı yüklenir, öğretim elemanı inceleyip onaylar', async () => {
  await d.goto(B + '/courses/1');
  await d.getByRole('link', { name: /Emniyet teli/ }).click();
  await d.locator('input[type=file]').setInputFiles(path.join(SHOTS, '01-kvkk-adimi.png'));
  await d.getByAltText('Önizleme').waitFor();
  await button(d, /Gönder|Teslim et|Yükle/).last().click();
  await d.getByText(/Kontrol bekliyor|bekleniyor/i).first().waitFor();
  await shot(d, '09-android-teslim');
  await t.goto(B + '/courses/1');
  await t.getByRole('button', { name: /Ayşe Yılmaz/ }).click();
  await t.getByAltText('Teslim fotoğrafı').waitFor();
  await t.waitForLoadState('networkidle');
  await shot(t, '10-gorev-inceleme');
  await button(t, 'Onayla').click();
  await t.getByText('Kontrol bekleyen teslimler').waitFor({ state: 'detached' });
  await d.reload();
  await d.getByText(/Onaylandı|onaylandı/).first().waitFor();
});

test('UI-18 Güvenlik: duyuru başlığına ve metnine yazılan zararlı kod çalışmaz (XSS)', async () => {
  const code = `<img src=x onerror="window.HACK=1"><script>window.HACK=1</script>`;
  await t.goto(B + '/announcements');
  await button(t, 'Herkes', true).click();
  await t.getByLabel('Başlık').fill(code);
  await t.getByLabel('Duyuru', { exact: true }).fill(code + ' javascript:alert(1)');
  await button(t, 'Yayınla').click();
  for (const p of [t, d, s]) {
    await p.goto(B + '/announcements');
    await p.getByText('onerror').first().waitFor();
    await p.waitForTimeout(300);
    xssRan ||= await p.evaluate(() => Boolean(window.HACK));
    assert.equal(await p.locator('img[src=x]').count(), 0);
  }
  assert.equal(xssRan, false);
  await shot(d, '11-xss-denemesi');
});

test('UI-19 Bütün bu işlemler sırasında ekranlarda JavaScript hatası oluşmaz', () => {
  assert.deepEqual([...new Set(errors)], []);
});
