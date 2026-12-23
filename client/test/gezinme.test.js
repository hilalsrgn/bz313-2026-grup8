// UI testi: adresler, geri tuşu, yönlendirmeler ve kötü niyetli giriş bağlantıları (Android ve iPhone görünümünde).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { devices, login, openChrome, openWebkit, startServer, watch } from './ortak.js';

let srv, B;
const browsers = {};
const errors = [];
before(async () => {
  [srv, browsers.Android, browsers.iPhone] = await Promise.all([startServer(3991), openChrome(), openWebkit()]);
  B = srv.origin;
  const c = await browsers.Android.newContext();
  const p = watch(await c.newPage(), 'hazırlık', errors);
  await login(p, B, 'ogrenci1@erciyes.edu.tr', 'ogrenci123', { first: true });
  await p.getByRole('heading', { name: 'Derslerim' }).waitFor();
  await c.close();
});
after(async () => {
  await Promise.all(Object.values(browsers).map((b) => b?.close()));
  await srv?.stop();
});

const where = (p) => {
  const u = new URL(p.url());
  return u.pathname + u.search;
};

for (const [who, device] of [['Android', 'Pixel 7'], ['iPhone', 'iPhone 14']]) {
  const open = async () => {
    const c = await browsers[who].newContext(devices[device]);
    await c.route((u) => u.hostname !== 'localhost', (r) => r.fulfill({ body: 'DIŞ SİTE', contentType: 'text/html' }));
    return watch(await c.newPage(), who, errors);
  };
  const home = (p) => p.getByRole('heading', { name: 'Derslerim' }).waitFor();
  let p;

  test(`UI-20 ${who}: hazırlanmış bağlantı girişten sonra başka siteye götürmez`, async () => {
    const evil = ['https://evil.example/x', '//evil.example/x', '/\\evil.example/x', '\\\\evil.example/x', '/\t/evil.example/x', 'javascript:alert(1)', '/.//evil.example/x', '/a/..//evil.example/x'];
    const attempt = async (e) => {
      const q = await open();
      await q.goto(`${B}/login?next=${encodeURIComponent(e)}`);
      await login(q, B, 'ogrenci1@erciyes.edu.tr', 'ogrenci123');
      await home(q).catch(async () => assert.fail(`${JSON.stringify(e)} → ${q.url()} ekranda: ${(await q.locator('body').innerText()).slice(0, 300).replace(/\s+/g, ' ')}`));
      assert.equal(new URL(q.url()).origin, B, e);
      await q.context().close();
    };
    // Hepsi birden açılırsa bilgisayar yavaşken zaman aşımına düşebilir: dörder dörder
    for (let i = 0; i < evil.length; i += 4) await Promise.all(evil.slice(i, i + 4).map(attempt));
  });

  test(`UI-21 ${who}: QR bağlantısı giriş yapınca kaybolmaz`, async () => {
    p = await open();
    await p.goto(B + '/scan?s=5&t=abc%2Bd');
    await p.getByRole('heading', { name: 'Giriş yap' }).waitFor();
    assert.equal(new URL(p.url()).searchParams.get('next'), '/scan?s=5&t=abc%2Bd');
    await login(p, B, 'ogrenci1@erciyes.edu.tr', 'ogrenci123');
    await p.waitForURL('**/scan**');
  });

  test(`UI-22 ${who}: ders sekmeleri, görev detayı ve geri tuşu`, async () => {
    await p.goto(B + '/');
    await p.getByRole('link', { name: /Uçak Bakım/ }).first().click();
    await p.getByRole('button', { name: 'Yoklama', exact: true }).click();
    assert.equal(where(p), '/courses/1?tab=yoklama');
    await p.getByRole('button', { name: 'Görevler', exact: true }).click();
    await p.getByRole('link', { name: /Tork anahtarı/ }).click();
    await p.getByRole('heading', { name: /Tork anahtarı/ }).waitFor();
    await p.goBack();
    await p.getByRole('link', { name: /Perçin/ }).waitFor();
    await p.goBack();
    await home(p);
  });

  test(`UI-23 ${who}: yetkisiz ve bilinmeyen adresler ana sayfaya döner`, async () => {
    for (const u of ['/admin', '/yok/boyle']) {
      await p.goto(B + u);
      await home(p);
      assert.equal(where(p), '/');
    }
  });

  test(`UI-24 ${who}: çıkış yapınca sayfalar kapanır`, async () => {
    await p.getByRole('link', { name: 'Profil' }).click();
    await p.waitForURL('**/profile');
    await p.getByRole('button', { name: 'Çıkış yap' }).click();
    await p.getByRole('heading', { name: 'Giriş yap' }).waitFor();
    await p.goto(B + '/courses/1');
    await p.waitForURL('**/login?next=**');
  });
}

test('UI-25 Gezinme sırasında JavaScript hatası oluşmaz', () => {
  assert.deepEqual([...new Set(errors)], []);
});
