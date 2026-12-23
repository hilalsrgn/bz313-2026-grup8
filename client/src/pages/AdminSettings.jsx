import { useEffect, useState } from 'react';
import { FileText, ShieldCheck } from 'lucide-react';
import { api, useApi } from '../api';
import { PlainDoc } from '../components/Kvkk';
import { Button, Card, ErrorBox, Field, Input, Spinner, Textarea } from '../components/ui';

export default function AdminSettings() {
  const { data, error, loading, reload } = useApi('/admin/settings');
  const [text, setText] = useState('');
  const [clientId, setClientId] = useState('');
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState('');
  const [saved, setSaved] = useState('');
  const [saveError, setSaveError] = useState(null);
  useEffect(() => {
    if (!data) return;
    setText(data.kvkkText);
    setClientId(data.googleClientId);
  }, [data]);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;

  const save = async (what, body) => {
    setBusy(what);
    setSaved('');
    setSaveError(null);
    try {
      await api('/admin/settings', { method: 'PUT', body });
      setSaved(what);
      reload();
    } catch (err) {
      setSaveError(err);
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="space-y-5">
      <ErrorBox error={saveError} />
      <Card>
        <h2 className="mb-1 flex items-center gap-2 font-semibold">
          <ShieldCheck className="size-5 text-sky-700" /> KVKK Aydınlatma Metni
        </h2>
        <p className="mb-3 text-sm text-slate-600">
          Sürüm {data.kvkkVersion} · {data.kvkkPending} kullanıcı henüz okuyup işaretlemedi. Metin, uygulamanın işlediği verilere göre hazırlanmış bir
          taslaktır; yayına almadan önce üniversitenin KVKK birimine onaylatın. Metni değiştirirseniz herkes bir sonraki girişte yeniden okur.
        </p>
        {preview ? (
          <div className="max-h-[60dvh] overflow-y-auto rounded-lg p-4 ring-1 ring-slate-200"><PlainDoc text={text} /></div>
        ) : (
          <Textarea aria-label="KVKK metni" value={text} onChange={(e) => setText(e.target.value)} rows={16} maxLength={40000} />
        )}
        <p className="mt-1 text-xs text-slate-500">Başlık için satır başına “# ” veya “## ”, madde için “- ” yazın.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            loading={busy === 'kvkk'}
            disabled={text === data.kvkkText || !text.trim()}
            onClick={() => confirm('Metin kaydedilsin mi? Tüm kullanıcılar bir sonraki girişte yeni metni okuyup işaretleyecek.') && save('kvkk', { kvkkText: text })}
          >
            Metni kaydet
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setPreview((v) => !v)}>{preview ? 'Düzenle' : 'Önizle'}</Button>
          {saved === 'kvkk' && <span role="status" className="text-sm text-emerald-700">Kaydedildi</span>}
        </div>
      </Card>

      <Card>
        <h2 className="mb-1 flex items-center gap-2 font-semibold">
          <FileText className="size-5 text-sky-700" /> Google Forms bağlantısı
        </h2>
        <p className="mb-3 text-sm text-slate-600">
          Öğretim elemanlarının siteden tek tıkla Google Forms oluşturabilmesi için bir kez kurulur. Kurulmasa da hazır form bağlantısı paylaşılabilir.
        </p>
        <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-slate-700">
          <li>
            <a href="https://console.cloud.google.com/" target="_blank" rel="noreferrer" className="font-medium text-sky-700 underline">Google Cloud Console</a>’da bir proje
            açın; <b>Google Forms API</b> ve <b>Google Drive API</b>’yi etkinleştirin.
          </li>
          <li>OAuth izin ekranını doldurun ve kullanacak hesaplara açın.</li>
          <li><b>OAuth istemci kimliği → Web uygulaması</b> oluşturun.</li>
          <li>
            “Yetkilendirilmiş JavaScript kaynakları”na bu adresi ekleyin: <code className="rounded bg-slate-100 px-1">{location.origin}</code>
            {/^https?:\/\/\d+(\.\d+){3}/.test(location.origin) && (
              <span className="block text-amber-700">Google, IP adreslerini kabul etmez. Siteyi alan adıyla (https://…) yayınladıktan sonra kurun.</span>
            )}
          </li>
          <li>Oluşan istemci kimliğini aşağıya yapıştırın. İstemci gizli anahtarı gerekmez, buraya girmeyin.</li>
        </ol>
        <Field label="Google istemci kimliği">
          <Input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="…apps.googleusercontent.com" />
        </Field>
        <div className="mt-3 flex items-center gap-2">
          <Button size="sm" loading={busy === 'google'} disabled={clientId === data.googleClientId} onClick={() => save('google', { googleClientId: clientId })}>
            Kaydet
          </Button>
          {saved === 'google' && <span role="status" className="text-sm text-emerald-700">Kaydedildi</span>}
        </div>
      </Card>
    </div>
  );
}
