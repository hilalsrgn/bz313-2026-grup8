import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { useAuth } from '../auth';
import { Button, Card, cx } from '../components/ui';

export function PublicShell({ children }) {
  const nav = useNavigate();
  return (
    <div className="mx-auto min-h-dvh max-w-3xl px-4 py-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <button onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav('/'))} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700 print:hidden">
        <ArrowLeft className="size-4" /> Geri
      </button>
      {children}
    </div>
  );
}

const GUIDE = {
  student: {
    label: 'Öğrenci',
    sections: [
      ['Hesap açma ve giriş', [
        'Öğretim elemanın seni listeyle eklediyse sana verilen geçici şifreyle, öğrenci numaranı yazarak giriş yap. İlk girişte kendi şifreni belirlersin.',
        'Hesabın yoksa giriş ekranında “Hesap oluştur”a dokun; ad soyad, öğrenci numarası, sınıf, okul e-postası ve şifreni gir.',
        'KVKK Aydınlatma Metni’ni okuyup kutuyu işaretlemeden devam edilmez.',
        'Şifreni unutursan yöneticiye başvur; şifreni sıfırlayabilir.',
      ]],
      ['Uygulamayı telefona kurma', [
        'Android (Chrome): tarayıcı menüsünden “Uygulamayı yükle” ya da “Ana ekrana ekle”yi seç.',
        'iPhone (Safari): Paylaş düğmesi → “Ana Ekrana Ekle”. iPhone’da bildirimler yalnızca bu şekilde çalışır.',
        'Bildirim almak için Profil → “Bildirimleri aç”a dokun.',
      ]],
      ['Derse katılma', [
        'Derslerim ekranındaki “Derse katıl” alanına öğretim elemanının verdiği 6 haneli kodu yaz.',
        'Grup kodu verildiyse onu gir; doğrudan o gruba yerleşirsin. Grubunu sonradan yalnızca öğretim elemanı değiştirir.',
      ]],
      ['QR ile yoklama verme', [
        'Alt menüden “QR Yoklama”ya dokun, kamera ve konum izni ver.',
        'Öğretim elemanının ekranındaki kodu okut. Kod 15 saniyede bir değişir; fotoğrafı işe yaramaz.',
        'Kampüs alanında olman gerekir. Konum alınamazsa telefonun konum ayarını aç, pencere kenarında tekrar dene; yine olmazsa öğretim elemanı seni elle ekleyebilir.',
        'Her öğrenci kendi telefonunu kullanır. Aynı derste iki kez yoklama alınırsa ikisine de katılman gerekir.',
        'Devam durumunu ders içindeki “Yoklama” sekmesinden izle.',
      ]],
      ['Görev teslim etme', [
        'Dersin “Görevler” sekmesinden görevi aç, varsa görev kartı PDF’ini oku.',
        'Fotoğraf çek ya da seç, istersen not ekle ve gönder.',
        'Öğretim elemanı kontrol edene kadar teslimini geri çekebilirsin. Kontrol edilen teslim değiştirilemez.',
        'Reddedilirse açıklamayı ve fotoğraf üzerindeki işaretleri okuyup yeniden teslim et.',
      ]],
      ['Duyurular ve anketler', [
        '“Duyurular”da herkese, sınıfına ve derslerine yapılan duyuruları görürsün; listeyi derse veya sınıfa göre süzebilirsin.',
        'Anketler dersin “Anketler” sekmesindedir. Uygulama içindeki değerlendirme anketlerinde öğretim elemanı kimin ne yanıt verdiğini görmez. Google Forms anketleri Google’da açılır.',
        'Sınıfın her yıl 1 Eylül’de kendiliğinden bir artar. Sınıfta kaldıysan ya da bilgi yanlışsa Profil → “Yanlış mı? Düzelt”.',
      ]],
    ],
  },
  teacher: {
    label: 'Öğretim elemanı',
    sections: [
      ['Giriş ve ders açma', [
        'Hesabını yönetici açar; öğrencilerle aynı giriş ekranını kullanırsın.',
        'Derslerim → “Yeni ders”: ders adı, kodu, dönemi, haftalık ders saati ve devamsızlık sınırını gir.',
        'Bilgileri sonradan ders adının yanındaki kalem simgesinden düzeltebilirsin.',
        'Yanlışlıkla açtığın dersi aynı pencereden “Dersi sil” ile kaldır. Öğrencilerin yoklama, teslim veya anket kaydı olan ders silinemez.',
      ]],
      ['Öğrenci ekleme', [
        'Ders → “Öğrenciler & Rapor” → “Excel’den öğrenci ekle”. Dosyada Öğrenci No ve Ad Soyad sütunları olmalı; Sınıf ve E-posta isteğe bağlıdır.',
        'Dosyayı seçince önizleme gelir. Hatalı satırlar atlanır; kontrol edip onayla.',
        'Hesabı olmayan öğrenciler için geçici şifre listesi iner. Liste bir daha gösterilmez; her öğrenciye yalnızca kendi şifresini ilet.',
        'İstersen Excel yerine dersin katılım kodunu paylaş; öğrenci kendisi katılır.',
        'Dersi ayrı gruplar alıyorsa aynı sekmede “Gruplar” oluştur.',
      ]],
      ['Yoklama alma', [
        'Ders → “Yoklama” → “Yoklamayı başlat”. Kodu projeksiyona “Tam ekran” ile yansıt.',
        'Aynı gün ikinci kez başlattığında yoklama otomatik olarak “2. yoklama” olur. Sırayı başlatırken ya da yoklama ekranında değiştirebilirsin.',
        'Aynı gün alınan her yoklama devamsızlıkta ayrı sayılır.',
        'Konum sorunu yaşayan öğrenciyi “elle ekle” listesinden ekle; kayıtta “Manuel” görünür.',
        'Bitince “Yoklamayı bitir”e bas. Kapatılmayan yoklama 4 saat sonra kendiliğinden kapanır.',
      ]],
      ['Yoklamayı Excel’e aktarma', [
        '“Yoklama” ya da “Öğrenciler & Rapor” sekmesindeki “Yoklamayı Excel’e aktar” düğmesini kullan.',
        '“Yoklama çizelgesi” sayfasında her yoklama ayrı sütundur: hafta, tarih, saat ve kaçıncı yoklama olduğu yazar. İlk yoklamanın alındığı hafta 1. hafta sayılır.',
        '“Kayıtlar” sayfası tarihe, öğrenciye veya duruma göre süzmek içindir; “Özet” sayfasında dönem toplamları bulunur.',
        'Devam eden yoklamalar, bitirilince dosyaya girer.',
      ]],
      ['Görevler', [
        'Ders → “Görevler” → “Kütüphaneden ekle” ile hazır görev kartlarını seç.',
        '“Manuel görev kartı ekle” ile kendi görevini yaz, istersen PDF ekle. “Kütüphaneye de kaydet”i işaretlersen diğer öğretim elemanları da kullanabilir.',
        'Bekleyen teslimleri görev sekmesinin üstünden aç; onayla ya da açıklama yazarak reddet. Fotoğrafın üzerine çizerek hatayı gösterebilirsin.',
      ]],
      ['Duyurular', [
        'Alt menüden “Duyurular”: önce kimlerin göreceğini seç — dersi alanlar, sınıf ya da herkes.',
        'Yalnızca seçtiğin öğrenciler görür. Kendi duyurunu çöp kutusu simgesiyle silebilirsin.',
      ]],
      ['Anketler', [
        'Ders → “Anketler” → “Değerlendirme anketi oluştur”: 1–5 puan, çoktan seçmeli ve açık uçlu sorular ekle ya da hazır şablon seç.',
        '“Google Forms”u seçersen aynı sorularla Google hesabında form oluşur ve derste paylaşılır (yönetici Google bağlantısını kurduysa).',
        'Google’da hazırladığın formu “Google Forms bağlantısı ekle” ile paylaş. Yanıtları Google Forms’ta görürsün.',
      ]],
    ],
  },
  admin: {
    label: 'Yönetici',
    sections: [
      ['Kullanıcılar', [
        'Yönetim → “Kullanıcılar” → “Kullanıcı ekle” ile öğretim elemanı, öğrenci veya yönetici hesabı aç.',
        'Hesabı silmek için “Düzenle” → “Kullanıcıyı sil”. Öğrencinin yoklama, teslim ve anket kayıtları da silinir, geri alınamaz. Silinen öğretim elemanının dersleri dersin diğer öğretim elemanına, yoksa sana geçer.',
        '“Excel’den öğrenci ekle” ile toplu öğrenci hesabı aç; istersen aynı anda bir derse kaydet. Sınıflar her yıl 1 Eylül’de kendiliğinden bir artar; toplu düzeltme gerekirse yüklediğin listedeki sınıf mevcut sınıfın yerine geçer.',
        'Şifresini unutan kullanıcı için “Düzenle” → yeni şifre gir.',
      ]],
      ['Dersler', [
        '“Dersler & öğretim elemanları” sekmesinden ders aç, haftalık ders saatini gir, sorumlu öğretim elemanını seç.',
        'Bir derse birden fazla öğretim elemanı eklenebilir; hepsi aynı yetkiye sahiptir.',
      ]],
      ['Takip', [
        '“Devamsızlık”: tüm derslerin devam durumu. Ders seçince “Yoklamayı Excel’e aktar” düğmesi çıkar.',
        '“Teslim fotoğrafları”: tüm teslimler; buradan onay veya ret verilebilir.',
        '“Duyurular”: herkese, sınıfa veya derse duyuru; tüm duyuruları silme.',
      ]],
      ['Görev kartları', [
        '“Görev kartı kütüphanesi”: PDF yükle ya da “Manuel kart ekle”. Kütüphanedeki kart öğrenciye doğrudan görünmez.',
        '“Derslerdeki görevler” → “Manuel görev kartı ekle” ile bir derse doğrudan görev ver.',
      ]],
      ['Ayarlar & KVKK', [
        'KVKK metnini buradan düzenle. Metin değişince tüm kullanıcılar bir sonraki girişte yeniden okur.',
        'Google Forms bağlantısını buradaki adımlarla bir kez kur.',
        'Sunucudaki “server/data” klasörünü düzenli yedekle; tüm kayıtlar ve fotoğraflar oradadır.',
      ]],
    ],
  },
};

export default function Guide() {
  const { user } = useAuth();
  const [role, setRole] = useState(null);
  const active = role ?? user?.role ?? 'student';
  return (
    <PublicShell>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Kullanım kılavuzu</h1>
          <p className="text-sm text-slate-500">ERÜ Havacılık Fakültesi · {GUIDE[active].label}</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => window.print()} className="shrink-0 print:hidden">
          <Printer className="size-4" /> Yazdır / PDF
        </Button>
      </div>
      <div className="mb-5 flex gap-1 rounded-xl bg-slate-200/70 p-1 print:hidden">
        {Object.entries(GUIDE).map(([k, g]) => (
          <button
            key={k}
            onClick={() => setRole(k)}
            aria-pressed={active === k}
            className={cx('flex-1 rounded-lg px-2 py-1.5 text-sm font-medium transition', active === k ? 'bg-white text-sky-800 shadow-sm' : 'text-slate-600 hover:text-slate-900')}
          >
            {g.label}
          </button>
        ))}
      </div>
      <div className="space-y-4">
        {GUIDE[active].sections.map(([title, items], i) => (
          <Card key={title} className="break-inside-avoid">
            <h2 className="mb-2 font-semibold">{i + 1}. {title}</h2>
            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700">
              {items.map((x) => <li key={x}>{x}</li>)}
            </ul>
          </Card>
        ))}
      </div>
      <p className="mt-5 text-center text-sm text-slate-500 print:hidden">
        <Link to="/kvkk" className="text-sky-700 hover:underline">KVKK Aydınlatma Metni</Link>
      </p>
    </PublicShell>
  );
}
