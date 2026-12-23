# ERÜ Havacılık Fakültesi

Erciyes Üniversitesi Havacılık ve Uzay Bilimleri Fakültesi için uygulamalı ders takip sistemi (BZ 313, Grup 8).
Mobil ve masaüstünde çalışan, telefona kurulabilen bir **PWA**.

## v0.4'te gelenler

| Konu | Ne değişti |
|---|---|
| **Duyuru hedefi** | Öğretim elemanı ve yönetici duyuruyu **dersi alanlara**, **sınıfa** (hazırlık, 1–4) ya da **herkese** yayınlar; yalnızca hedefteki öğrenciler görür ve bildirim alır. Yeni **Duyurular** sayfası derse/sınıfa göre süzülür. |
| **Excel'den öğrenci** | Ders → Öğrenciler & Rapor ya da Yönetim → Kullanıcılar → *Excel'den öğrenci ekle*. `.xlsx`, `.xls`, `.csv`; sütunlar başlıktan tanınır, önizleme gösterilir. Yeni hesapların geçici şifreleri bir kez indirilir, ilk girişte değiştirilir. |
| **Google Forms** | Hazır form bağlantısı paylaşma; Yönetim → Ayarlar'dan OAuth istemci kimliği girilirse formu siteden oluşturma. İstemci kimliği alan adı ister (IP adresiyle çalışmaz). |
| **Manuel görev kartı** | Yönetici derse doğrudan görev ekler; öğretim elemanı elle eklediği görevi kütüphaneye de kaydedebilir. |
| **Yoklama Excel'i** | Hafta / tarih / saat / kaçıncı yoklama sütunlu `.xlsx` çizelge, süzülebilir kayıt listesi ve özet. Aynı gün alınan ikinci yoklama "2. yoklama" olur. |
| **Ders** | Haftalık ders saati, ders düzenleme ve yanlış açılan dersi silme (öğrenci kaydı yoksa). |
| **KVKK** | Aydınlatma metni (yönetici düzenler, değişince yeniden okutulur), "Verilerimi indir". Yoklamada koordinat artık saklanmaz, yalnızca uzaklık yazılır. Metin taslaktır, üniversitenin KVKK birimince onaylanmalıdır. |
| **Sınıf bilgisi** | Kayıtta ve ilk girişte zorunlu; her yıl 1 Eylül'de kendiliğinden bir artar (4. sınıf 4'te kalır). |
| **Kullanım kılavuzu** | `/kilavuz`: öğrenci, öğretim elemanı ve yönetici için; yazdırılabilir. |

## v0.3'te gelenler

| Konu | Ne değişti |
|---|---|
| **Görev kartı kütüphanesi** | Task kartı PDF'leri artık bir derse değil, site geneli **kütüphaneye** yüklenir (Yönetim → Görev kartı kütüphanesi). Öğretim elemanı kendi dersinde **Kütüphaneden ekle** ile kart seçer ya da **Yeni görev** ile elle ekler; eklenen görevi derse özel düzenleyebilir. Öğrenciler yalnızca kayıtlı oldukları derslere eklenen görevleri görür. |
| **Gruplar (şubeler)** | Aynı dersi farklı gruplarda alanlar için: Öğrenciler & Rapor → Gruplar. Her grubun kendi katılım kodu vardır; öğrenci grup koduyla katılınca o gruba yerleşir (öğretim elemanı da elle atayabilir). Yoklama "tüm ders" ya da "yalnızca X grubu" için açılır; diğer gruptaki öğrenci okutursa reddedilir ve ona devamsızlık yazılmaz. |
| **Değerlendirme anketi** | Çok sorulu anket: 1–5 puan (Kesinlikle katılmıyorum … Kesinlikle katılıyorum), çoktan seçmeli ve açık uçlu sorular, zorunlu/isteğe bağlı, son tarih, hazır şablonlar (ders / uygulama değerlendirme). Sonuçlar isimsiz: soru bazında ortalama, dağılım, yorumlar ve Excel (CSV). Eski tek soruluk oylama "Hızlı oylama" olarak duruyor. |
| **Resmî dil** | "Hoca" ifadeleri "Öğretim elemanı" olarak değiştirildi; panel adı **Öğretim Elemanı Paneli**. |

## v0.2'de gelenler

| Konu | Ne değişti |
|---|---|
| **3 panel** | **Yönetici paneli** (`/admin`): genel bakış, tüm derslerin devamsızlıkları, tüm teslim fotoğrafları (inceleme/onay dahil), görevler, duyurular (çoklu derse yayın, silme), ders–hoca atama, kullanıcı ekleme ve şifre sıfırlama. **Hoca paneli**: kendi dersleri. **Öğrenci paneli**: dersler + her derste devam/devamsızlık özeti. |
| **Task kartları** | `TK-01 … TK-50` PDF'leri siteden (Görevler → *PDF'ten içe aktar* veya Yönetim → Görevler) ya da komutla toplu eklenir. Kart no, başlık, amaç, ATA, süre, personel PDF'ten okunur; PDF görevle saklanır ve öğrenci açıp okuyabilir. Aynı kart no tekrar eklenmez; içe aktarmada bildirim gitmez. |
| **Görev düzenleme** | Hocalar görev ekler, **düzenler** (başlık, açıklama, kart no, son tarih, PDF) ve teslim yoksa siler. |
| **Birden çok hoca** | Bir derse birden fazla öğretim elemanı atanabilir; hepsi görevleri yönetir ve teslim fotoğraflarını görür. |
| **QR yoklama** | Dinamik QR artık **15 saniyede** bir değişir. Konum, **3 binayı kapsayan sabit kampüs çemberine** göre doğrulanır (hocanın konumu gerekmez). |

### Kampüs çemberi

| Bina | Koordinat |
|---|---|
| 1. bina | 38.70659183, 35.51918477 |
| 2. bina | 38.70532430, 35.51726790 |
| 3. bina | 38.70468321, 35.51670897 |

Üç binayı kapsayan en küçük çember 1. ve 3. binanın orta noktasında (38.705638, 35.517947), yarıçapı ~151 m
(2. bina merkeze ~68 m). GPS sapması yüzünden öğrenci mağdur olmasın diye **350 m** kullanılıyor.
`CAMPUS_LAT`, `CAMPUS_LNG`, `CAMPUS_RADIUS_M` ortam değişkenleriyle değiştirilebilir.

### Task kartlarını komutla kütüphaneye aktarma

```bash
npm run import-tasks -- --dir "C:\Users\...\Task kartlar elektronik"   # site geneli kütüphaneye
```

## Özellikler (v0.1)

| Modül | Ne yapıyor |
|---|---|
| **Görev teslimi** | Hoca pratik görev tanımlar → öğrenci kamerayla fotoğraf çekip yükler → hoca **onaylar / reddeder**, gerekirse fotoğrafın üzerine hatalı yeri **çizerek işaretler**. |
| **Kalıcı arşiv (logbook)** | Kontrol edilmiş teslim **değiştirilemez ve silinemez** (veritabanı tetikleyicisiyle de kilitli). Öğrenci yalnızca kontrol edilmemiş teslimini geri çekebilir. Tek istisna: yönetici kullanıcıyı tamamen silerse teslimleri de silinir. |
| **Fotoğraf işleme** | Telefonda küçültülür, sunucuda **WebP**'ye çevrilir (en fazla 1600 px) ve küçük resmi üretilir. EXIF/konum verisi temizlenir. Fotoğraflara sadece öğrencinin kendisi ve dersin hocası erişebilir. |
| **QR yoklama** | Hocanın ekranında **15 saniyede bir yenilenen** QR (TOTP mantığı, sır sunucuda kalır). Öğrenci uygulama içinden ya da telefonun kendi kamerasıyla okutur. |
| **Suistimal önlemleri** | Konum doğrulama (Haversine, 3 binayı kapsayan 350 m kampüs çemberi), eski/paylaşılmış QR'ı reddetme (~30 sn geçerlilik), **aynı telefondan ikinci öğrencinin** yoklama vermesini engelleme, reddedilen denemelerin hocaya listelenmesi. GPS sorunu yaşayan öğrenciyi hoca elle ekleyebilir ("manuel" olarak işaretlenir). |
| **Devamsızlık** | Öğrenci derslerdeki devamsızlık sayısını, sınıra yaklaşınca uyarıyla görür. |
| **Duyurular** | Sadece hoca yazar, **öğrenciler yanıt veremez**. Yayınlanınca öğrencilere **anlık bildirim** gider. |
| **Anketler** | Çoktan seçmeli, öğrenci başına tek oy; öğrenci sonuçları oy verince görür. Hoca anketi kapatabilir. |
| **Sene sonu rapor** | Öğrenci bazında tamamlanan görev / reddedilen / bekleyen / devamsızlık tablosu; öğrenciye tıklayınca tüm fotoğraflı teslim geçmişi. **Excel'e aktarma (CSV)**. |
| **Bildirimler** | Web Push (VAPID, Firebase gerekmez): yeni duyuru, yeni görev, yeni anket, görev sonucu. |

## Kurulum

Gereksinim: **Node.js 22.13+** (veritabanı Node'un yerleşik SQLite'ı; ayrı kurulum gerekmez).

```bash
npm install          # sunucu + istemci bağımlılıkları
npm run seed         # demo hesaplar ve örnek ders
npm run dev          # geliştirme: http://localhost:5173
```

Demo hesaplar (`npm run seed` sonrası):

| Rol | Giriş | Şifre |
|---|---|---|
| Hoca | `hoca@erciyes.edu.tr` | `hoca123` |
| Öğrenci | `ogrenci1@erciyes.edu.tr` veya `1030000001` (ogrenci2, ogrenci3 de var) | `ogrenci123` |
| Yönetici | `admin@erciyes.edu.tr` | `admin123` |

Ders katılım kodu: `DEMO01`. Yeni öğrenciler kendi kendine kayıt olur. Hoca hesapları komutla açılır:

```bash
npm run create-user -- --role teacher --name "Ad Soyad" --email hoca@erciyes.edu.tr --password gizli123
```

## Telefonda test

Kamera, konum ve bildirim **HTTPS** ister (sadece `localhost` hariç). Yerel ağda telefonla denemek için:

```bash
npm run build
npm run start:https   # https://<bilgisayarın-IP>:3000 (terminalde yazar)
```

Kendinden imzalı sertifika olduğu için telefonda "güvenli değil" uyarısında *Gelişmiş → Devam et* deyin. Bildirimler
kendinden imzalı sertifikada çalışmayabilir; gerçek testte geçerli sertifikalı bir sunucu ya da
`cloudflared tunnel --url http://localhost:3000` gibi bir tünel kullanın.
**iPhone**'da bildirim almak için uygulama Safari'den *Paylaş → Ana Ekrana Ekle* ile kurulmalıdır (iOS 16.4+).

## Üretim

```bash
npm run build && npm start      # tek port (3000): API + PWA
```

Ortam değişkenleri:

| Değişken | Açıklama |
|---|---|
| `PORT` | Varsayılan 3000 |
| `DATA_DIR` | Veritabanı, fotoğraflar ve anahtarlar (varsayılan `server/data`). **Yedeklenmesi gereken tek klasör.** |
| `STUDENT_EMAIL_DOMAIN` | Örn. `erciyes.edu.tr` → yalnızca okul e-postasıyla kayıt |
| `VAPID_SUBJECT` | Bildirim iletişim adresi, örn. `mailto:bilgiislem@erciyes.edu.tr` |
| `TRUST_PROXY=1` | Nginx/Cloudflare arkasında çalışırken |

## Test

| Komut | Ne test eder |
|---|---|
| `npm test` | API + güvenlik + performans (ek kurulum gerekmez) |
| `npm run test:api` | Sunucunun bütün işlevleri: giriş, görev, yoklama, duyuru, anket, Excel, rapor |
| `npm run test:guvenlik` | Yetkisiz erişim, SQL injection, sahte oturum, CSRF, dosya yükleme, şifre deneme sınırı, SSRF… |
| `npm run test:performans` | 150 öğrencinin aynı anda giriş yapması ve QR okutması |
| `npm run test:ui` | Gerçek tarayıcıda ekranlar (Chrome + iPhone görünümü), XSS |
| `npm run test:rapor` | Hepsini çalıştırır, `test-raporu/Test Raporu.pdf` dosyasını üretir |

UI testi ve rapor için önce `npm run build`, ayrıca bilgisayarda Google Chrome ve bir kez `npx playwright-core install webkit` gerekir.
Testler geçici bir veri klasöründe çalışır; gerçek veritabanına dokunmaz.

## Klasör yapısı (takım dağılımına göre)

```
server/src/
  routes/tasks.js        A Takımı – görev, teslim, kontrol, işaretleme
  images.js              A Takımı – WebP sıkıştırma, işaretleme birleştirme
  routes/reports.js      A Takımı – öğrenci istatistikleri, CSV
  routes/attendance.js   B Takımı – yoklama oturumu, check-in, devamsızlık
  totp.js, geo.js        B Takımı – dinamik QR token, Haversine
  auth.js, access.js     C Takımı – oturum, roller, yetki
  routes/comms.js        C Takımı – duyuru, anket, akış
  push.js                C Takımı – Web Push bildirimleri
  db.js                  Ortak – şema ve kilit tetikleyicileri
client/src/
  pages/TaskDetail.jsx, course/Tasks.jsx, components/ReviewModal.jsx, MarkupCanvas.jsx   A
  pages/Scan.jsx, pages/AttendanceLive.jsx, course/Attendance.jsx                       B
  course/Announcements.jsx, course/Polls.jsx, pages/Home.jsx, push.js, public/sw.js     C
```

## Sonraki sürüm için

- Hangarda **saha testi**: farklı noktalarda GPS sapmasını ölçüp tolerans değerini netleştirmek (fizibilite devam koşulu).
- Fizibilitedeki isteğe bağlı maddeler: İSG ön kontrol listesi, kampüs Wi-Fi (IP) doğrulaması, PDF rapor.
- Gerekirse PostgreSQL'e geçiş (SQL standart tutuldu), fotoğraflar için Cloudflare R2.
- Not: tarayıcı tabanlı konum, sahte GPS uygulamalarına karşı %100 koruma sağlamaz; dinamik QR + cihaz kontrolü + hocanın
  reddedilen denemeler listesi bu riski azaltmak içindir.
