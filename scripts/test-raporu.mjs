// Bütün testleri çalıştırır ve sonuçlardan PDF rapor üretir: npm run test:rapor
import { run } from 'node:test';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'test-raporu');
const SHOTS = path.join(ROOT, 'client/test/ekranlar');
fs.mkdirSync(OUT, { recursive: true });

async function suite(files) {
  const tests = [];
  await new Promise((resolve, reject) => {
    const stream = run({ files: files.map((f) => path.join(ROOT, f)), concurrency: true });
    const add = (ok) => (e) => {
      if (/\.test\.js$/.test(e.name)) {
        if (!ok) tests.push({ name: `${path.basename(e.name)} çalıştırılamadı`, ok, ms: 0, error: e.details.error?.message });
        return;
      }
      tests.push({ name: e.name, ok, ms: e.details.duration_ms, error: ok ? null : String(e.details.error?.cause?.message ?? e.details.error?.message).split('\n')[0], notes: [] });
    };
    stream.on('test:pass', add(true));
    stream.on('test:fail', add(false));
    stream.on('test:diagnostic', (e) => /sn|ms/.test(e.message) && !/^duration_ms/.test(e.message) && tests.at(-1)?.notes?.push(e.message));
    stream.on('end', resolve);
    stream.on('error', reject);
    stream.resume();
  });
  return tests;
}

const audit = () => new Promise((ok) => {
  execFile('npm audit --json', { cwd: ROOT, shell: true, maxBuffer: 1e8 }, (_e, out) => {
    try {
      const v = JSON.parse(out).metadata.vulnerabilities;
      ok(v.total);
    } catch {
      ok(null);
    }
  });
});

// Güvenlik testlerinde ne denendiği ve ne beklendiği
const SECURITY = {
  'GT-01': ['Oturum açmadan sunucudaki bütün API adreslerine istek gönderildi', '401 – oturum gerekli'],
  'GT-02': ['Öğrenci ve öğretim elemanı hesabıyla bütün yönetici adresleri çağrıldı', '403 – yetki yok'],
  'GT-03': ['Kayıt olurken “role: admin” gönderildi; öğrenci hesabıyla 14 öğretim elemanı işlemi denendi', 'Rol öğrenci kalır, işlemler 403'],
  'GT-04': ['Başka öğrencinin fotoğraf adresi ve teslimleri doğrudan istendi, teslimi silinmeye çalışıldı (IDOR)', '403 / 404'],
  'GT-05': ['Dersle ilgisi olmayan öğretim elemanı 13 ders işlemini denedi', '403'],
  'GT-06': ['Giriş, arama, derse katılma ve adreslere SQL komutları yazıldı', 'Komut çalışmaz, veri değişmez'],
  'GT-07': ['Oturum anahtarı başka anahtarla, imzasız ve değiştirilmiş hâlde gönderildi (JWT)', '401'],
  'GT-08': ['Veritabanındaki şifreler ve 23 API yanıtı tarandı', 'Şifreler bcrypt özeti; gizli bilgi dönmez'],
  'GT-09': ['“../” ve kodlanmış biçimleriyle gizli dosyalar istendi (path traversal)', 'Dosya içeriği dönmez'],
  'GT-10': ['Bozuk ve hatalı istekler gönderildi', 'Yanıtta kod yolu veya sunucu bilgisi olmaz'],
  'GT-11': ['Fotoğraf/PDF yerine HTML, PHP, EXE, SVG ve 16 MB dosya yüklendi', '400 – reddedilir'],
  'GT-12': ['Aynı hesaba art arda 15 yanlış şifre denendi (brute force)', '10 denemeden sonra 429; diğer hesaplar etkilenmez'],
  'GT-13': ['Şifre sıfırlandıktan sonra eski oturumla istek yapıldı', '401 – eski oturum kapanır'],
  'GT-14': ['Yanıtlardaki güvenlik başlıkları kontrol edildi', 'CSP, nosniff, X-Frame-Options, Referrer-Policy'],
  'GT-15': ['Başka siteden gelmiş gibi istek ve form gönderildi (CSRF)', 'Çerez HttpOnly + SameSite; işlem yapılmaz'],
  'GT-16': ['Öğrenci adı ve anket yanıtına Excel formülü yazıldı (CSV injection)', 'Dosyada formül değil düz metin'],
  'GT-17': ['Bildirim adresi olarak iç ağ ve sahte adresler verildi (SSRF)', '400; yalnızca gerçek bildirim servisleri'],
  'GT-18': ['HTTPS ile giriş yapıldı, http ile bağlanıldı', 'Secure çerez, https’e yönlendirme'],
};

const FOUND = [
  ['Şifre deneme sınırı yoktu', 'GT-12', 'Yüksek', '10 yanlış denemeden sonra o hesap o ağdan 15 dakika bekletiliyor'],
  ['Şifre değişince eski oturumlar açık kalıyordu', 'GT-13', 'Orta', 'Oturum anahtarı şifreye bağlandı; şifre değişince geçersiz oluyor'],
  ['Tarayıcı güvenlik başlıkları yoktu', 'GT-14', 'Orta', 'CSP, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy eklendi'],
  ['CSV raporuna formül gömülebiliyordu', 'GT-16', 'Orta', 'Formül karakteriyle başlayan metinler düz metne çevriliyor'],
  ['Bildirim adresi olarak herhangi bir sunucu verilebiliyordu', 'GT-17', 'Orta', 'Yalnızca tarayıcıların bildirim servisleri kabul ediliyor'],
  ['Hazırlanmış giriş bağlantısı beyaz ekranda bırakıyordu', 'UI-20', 'Orta', 'Girişten sonra yalnızca site içi adreslere gidiliyor'],
  ['sharp, react-router ve node-forge kütüphanelerinde bilinen açıklar vardı', 'npm audit', 'Yüksek', 'Kütüphaneler güncellendi; yalnızca JPEG/PNG/WebP açılıyor'],
];

console.log('Testler çalışıyor (yaklaşık 1 dakika)…');
const [[api, sec], ui, vulns] = await Promise.all([
  Promise.all([suite(['server/test/e2e.test.js']), suite(['server/test/guvenlik.test.js'])]),
  suite(['client/test/ekranlar.test.js', 'client/test/gezinme.test.js']),
  audit(),
]);
const perf = await suite(['server/test/performans.test.js']); // ölçüm bozulmasın diye tek başına
const byNo = (a, b) => a.name.localeCompare(b.name, 'tr');
sec.sort(byNo);
ui.sort(byNo);

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const all = [...api, ...sec, ...ui, ...perf];
const passed = all.filter((t) => t.ok).length;
const res = (t) => (t.ok ? '<b class="ok">Geçti</b>' : `<b class="bad">Kaldı</b><br><small>${esc(t.error)}</small>`);
const split = (t) => [/^\S+/.exec(t.name)[0], t.name.replace(/^\S+\s*/, '')];
const secs = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} sn`;
const table = (cls, head, rows) => `<table class="${cls}"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const img = (f) => `data:image/png;base64,${fs.readFileSync(path.join(SHOTS, f)).toString('base64')}`;
const shots = (list, cls) => `<div class="shots ${cls}">${list.filter(([f]) => fs.existsSync(path.join(SHOTS, f))).map(([f, c]) => `<figure><img src="${img(f)}"><figcaption>${c}</figcaption></figure>`).join('')}</div>`;
const summary = (name, what, list) => [name, what, list.length, list.filter((t) => t.ok).length, list.filter((t) => !t.ok).length];
const date = new Date().toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

const html = `<!doctype html><html lang="tr"><meta charset="utf-8"><title>Test Raporu</title><style>
@page{size:A4;margin:16mm 14mm}*{box-sizing:border-box}body{font:10pt/1.45 "Segoe UI",Arial,sans-serif;color:#1e293b;margin:0}
h1{font-size:21pt;margin:0;color:#0c4a6e}h2{font-size:13.5pt;color:#0c4a6e;margin:20px 0 6px;break-after:avoid}p{margin:5px 0}
.sub{color:#64748b;margin-bottom:12px}table{width:100%;border-collapse:collapse;margin:7px 0;font-size:8.8pt}th{background:#0c4a6e;color:#fff;text-align:left}
th,td{border:1px solid #cbd5e1;padding:4px 6px;vertical-align:top}thead{display:table-header-group}tr{break-inside:avoid}tbody tr:nth-child(even){background:#f8fafc}
.ok{color:#047857}.bad{color:#b91c1c}small{color:#64748b}.box{border:1px solid ${passed === all.length ? '#6ee7b7' : '#fca5a5'};background:${passed === all.length ? '#ecfdf5' : '#fef2f2'};padding:9px 12px;border-radius:6px;font-size:11pt}
td:first-child{white-space:nowrap}.bul td:first-child{white-space:normal}.api td:nth-child(3),.ui td:nth-child(3){width:80px}
.shots{display:flex;gap:10px;flex-wrap:wrap}.shots figure{margin:6px 0;break-inside:avoid}.shots img{border:1px solid #cbd5e1;border-radius:4px;display:block;width:100%;object-fit:cover;object-position:top}
.phone figure{width:calc(25% - 8px)}.phone img{height:250px}.desk figure{width:calc(50% - 5px)}.desk img{height:215px}figcaption{font-size:8pt;color:#475569;margin-top:3px}li{margin:2px 0}
</style><body>
<h1>Test Raporu</h1><div class="sub">ERÜ Havacılık Fakültesi ders takip sistemi · BZ 313, Grup 8 · ${date}</div>
<div class="box"><b>${all.length} testin ${passed} tanesi geçti${passed === all.length ? '.' : `, ${all.length - passed} tanesi kaldı.`}</b> ${vulns === null ? 'Kütüphane açık taraması yapılamadı.' : `Kütüphane taramasında (npm audit) bilinen açık sayısı: <b>${vulns}</b>.`}</div>
<h2>1. Özet</h2>
${table('', ['Test türü', 'Ne test edildi', 'Test', 'Geçen', 'Kalan'], [
    summary('API testi', 'Sunucuya doğrudan istek gönderilip yanıtlar ve veritabanı kayıtları kontrol edildi', api),
    summary('Güvenlik testi', 'Saldırgan gibi davranılıp yetkisiz erişim ve bilinen saldırı yöntemleri denendi', sec),
    summary('UI testi', 'Gerçek tarayıcıda butonlara basılıp formlar doldurularak ekranlar kullanıldı', ui),
    summary('Performans testi', '150 öğrencinin aynı anda kullandığı yoğun durum ölçüldü', perf)])}
<h2>2. Test ortamı</h2>
<p>Node.js ${process.versions.node}, ${esc(os.version())}. API ve güvenlik testleri Node’un yerleşik test aracıyla, UI testleri Playwright ile Google Chrome (masaüstü ve Pixel 7 görünümü) ve WebKit (iPhone 14 görünümü) üzerinde yapıldı. Her test grubu kendi geçici veritabanında çalışır; gerçek öğrenci verisi kullanılmaz.</p>
<h2>3. Testlerde bulunan ve düzeltilen hatalar</h2>
${table('bul', ['Bulunan sorun', 'Test', 'Önem', 'Yapılan düzeltme'], FOUND.map((r) => r.map(esc)))}
<h2>4. API testleri</h2>
${table('api', ['No', 'Test', 'Sonuç', 'Süre'], api.map((t, i) => [`API-${String(i + 1).padStart(2, '0')}`, esc(t.name[0].toLocaleUpperCase('tr') + t.name.slice(1)), res(t), secs(t.ms)]))}
<h2>5. Güvenlik testleri</h2>
${table('sec', ['No', 'Test', 'Nasıl denendi', 'Beklenen', 'Sonuç'], sec.map((t) => { const [no, name] = split(t); return [no, esc(name), esc(SECURITY[no]?.[0]), esc(SECURITY[no]?.[1]), res(t)]; }))}
<p>Duyuruya zararlı kod yazma (XSS) denemesi gerçek tarayıcı gerektirdiği için UI-18’de, sahte bağlantıyla yönlendirme UI-20’de test edildi. Sahte ve süresi dolmuş QR, kampüs dışı konum ve aynı telefondan ikinci öğrenci denemeleri API testlerindedir.</p>
<h2>6. UI testleri</h2>
${table('ui', ['No', 'Test', 'Sonuç', 'Süre'], ui.map((t) => { const [no, name] = split(t); return [no, esc(name), res(t), secs(t.ms)]; }))}
<h2>7. Performans testleri</h2>
${table('perf', ['No', 'Test', 'Ölçülen', 'Sonuç'], perf.map((t) => { const [no, name] = split(t); return [no, esc(name), esc(t.notes?.join(' ')), res(t)]; }))}
<p>Ölçümler sunucu ve istemcinin aynı bilgisayarda çalıştığı durumdadır; gerçek kullanımda ağ gecikmesi eklenir.</p>
<h2>8. Ekran görüntüleri</h2>
${shots([['06-iphone-devamsizlik.png', 'Devamsızlık ekranı (iPhone)'], ['07-android-yoklama.png', 'QR ve konumla yoklama (Android)'], ['09-android-teslim.png', 'Görev fotoğrafı teslimi (Android)'], ['11-xss-denemesi.png', 'Zararlı kod çalışmadı, metin olarak göründü']], 'phone')}
${shots([['08-canli-yoklama.png', 'Öğretim elemanı: canlı QR yoklama'], ['10-gorev-inceleme.png', 'Öğretim elemanı: teslim inceleme'], ['02-excel-onizleme.png', 'Excel’den öğrenci ekleme önizlemesi'], ['03-yonetici-paneli.png', 'Yönetici paneli']], 'desk')}
<h2>9. Testlerin kapsamadıkları</h2>
<ul><li>Android ve iPhone testleri bilgisayardaki tarayıcı görünümleridir; gerçek telefonla kamera, GPS ve bildirim denemesi ayrıca yapılmalıdır.</li>
<li>Google Forms oluşturma, gerçek Google hesabı yerine taklit yanıtlarla test edildi.</li>
<li>Tarayıcı konumu sahte GPS uygulamalarıyla yanıltılabilir; dinamik QR ve cihaz kontrolü bu riski azaltır, tamamen kaldırmaz.</li>
<li>Bağımsız bir uzman tarafından sızma testi yapılmadı.</li></ul>
<h2>10. Testleri tekrar çalıştırma</h2>
<p><code>npm test</code> (API, güvenlik, performans) · <code>npm run test:ui</code> (ekranlar) · <code>npm run test:rapor</code> (hepsi ve bu rapor)</p>
</body></html>`;

const { chromium } = createRequire(path.join(ROOT, 'client/package.json'))('playwright-core');
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
const file = path.join(OUT, 'Test Raporu.pdf');
await page.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
if (process.env.RAPOR_HTML) fs.writeFileSync(process.env.RAPOR_HTML, html);
await browser.close();

for (const t of all.filter((x) => !x.ok)) console.log('✖', t.name, '-', t.error);
console.log(`${all.length} testin ${passed} tanesi geçti. Rapor: ${file}`);
process.exitCode = passed === all.length ? 0 : 1;
