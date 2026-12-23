import { useRef, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { api, downloadBase64 } from '../api';
import { Badge, Button, ErrorBox, Field, Modal, Select, classLabel } from './ui';

const STATUS = {
  new: ['Yeni hesap', 'green'],
  enroll: ['Derse eklenecek', 'blue'],
  exists: ['Zaten kayıtlı', 'gray'],
  error: ['Atlanacak', 'red'],
};

/** Excel/CSV listesinden toplu öğrenci ekleme. course verilirse o derse; verilmezse (yönetici) ders isteğe bağlı. */
export default function StudentImportModal({ course, courses, onClose, onDone }) {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [courseId, setCourseId] = useState(course?.id ?? '');
  const [groupId, setGroupId] = useState('');
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const groups = course?.groups ?? [];

  const send = async (f, isPreview, target = { courseId, groupId }) => {
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', f);
      if (target.courseId) form.append('courseId', target.courseId);
      if (target.groupId) form.append('groupId', target.groupId);
      if (isPreview) form.append('preview', '1');
      return await api('/students/import', { method: 'POST', form });
    } catch (err) {
      setError(err);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const choose = async (f, target) => {
    if (!f) return;
    setFile(f);
    setPreview(null);
    setPreview(await send(f, true, target));
  };
  const save = async () => {
    const r = await send(file, false);
    if (!r) return;
    setResult(r);
    if (r.credentialsXlsx) downloadBase64(r.credentialsXlsx, 'gecici-sifreler.xlsx');
    onDone();
  };

  const shown = result ?? preview;
  const todo = preview ? preview.counts.new + preview.counts.enroll : 0;
  return (
    <Modal open onClose={busy ? undefined : onClose} title="Excel’den öğrenci ekle" wide>
      {!result && (
        <>
          <p className="mb-3 text-sm text-slate-600">
            Dosyada <b>Öğrenci No</b> ve <b>Ad Soyad</b> (ya da ayrı Ad / Soyad) sütunları olmalı; <b>Sınıf</b> ve <b>E-posta</b> varsa onlar da okunur.
            OBS’den indirdiğin liste de olur. E-posta yoksa öğrenci numarasından <span className="whitespace-nowrap">numara@erciyes.edu.tr</span> oluşturulur.{' '}
            <a href="/api/students/import-template.xlsx" className="font-medium text-sky-700 hover:underline">Örnek şablonu indir</a>
          </p>
          {courses && (
            <div className="mb-3">
              <Field label="Derse kaydet (isteğe bağlı)" hint="Ders seçmezsen öğrencilerin yalnızca hesabı açılır.">
                <Select
                  value={courseId}
                  onChange={(e) => {
                    setCourseId(e.target.value);
                    choose(file, { courseId: e.target.value });
                  }}
                >
                  <option value="">Ders seçme, yalnızca hesap aç</option>
                  {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
            </div>
          )}
          {groups.length > 0 && (
            <div className="mb-3">
              <Field label="Grup (isteğe bağlı)" hint="Zaten bir grubu olan öğrencinin grubu değişmez.">
                <Select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                  <option value="">Grupsuz</option>
                  {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </Select>
              </Field>
            </div>
          )}
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
            className="hidden"
            onChange={(e) => {
              choose(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current.click()}
            className="mb-3 flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-sky-300 bg-sky-50 py-6 text-sky-800 hover:bg-sky-100"
          >
            <FileSpreadsheet className="size-8" />
            <span className="font-medium">{file ? file.name : 'Excel dosyasını seç (.xlsx, .xls, .csv)'}</span>
          </button>
        </>
      )}
      <ErrorBox error={error} className="mb-3" />
      {result && (
        <div className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900 ring-1 ring-emerald-200">
          <p className="font-medium">
            {result.counts.new} yeni hesap açıldı{result.counts.enroll > 0 && `, ${result.counts.enroll} mevcut öğrenci derse eklendi`}.
          </p>
          {result.credentialsXlsx && (
            <>
              <p className="mt-1">
                Geçici şifre listesi bilgisayarına indirildi. Bu liste <b>bir daha gösterilmez</b>; her öğrenciye yalnızca kendi şifresini ilet.
                Öğrenci ilk girişte şifresini değiştirir.
              </p>
              <Button size="sm" variant="secondary" className="mt-2" onClick={() => downloadBase64(result.credentialsXlsx, 'gecici-sifreler.xlsx')}>
                <Download className="size-4" /> Şifre listesini yeniden indir
              </Button>
            </>
          )}
        </div>
      )}
      {shown && (
        <>
          <div className="mb-2 flex flex-wrap gap-2 text-sm">
            <Badge tone="green">{shown.counts.new} yeni</Badge>
            {shown.counts.enroll > 0 && <Badge tone="blue">{shown.counts.enroll} mevcut öğrenci derse</Badge>}
            {shown.counts.exists > 0 && <Badge>{shown.counts.exists} zaten kayıtlı</Badge>}
            {shown.counts.error > 0 && <Badge tone="red">{shown.counts.error} hatalı satır</Badge>}
          </div>
          <div className="mb-3 max-h-[40dvh] overflow-auto rounded-lg ring-1 ring-slate-200">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">Satır</th>
                  <th className="px-3 py-2">Öğrenci No</th>
                  <th className="px-3 py-2">Ad Soyad</th>
                  <th className="px-3 py-2">Sınıf</th>
                  <th className="px-3 py-2">Durum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.rows.map((x) => (
                  <tr key={x.row}>
                    <td className="px-3 py-1.5 text-slate-500">{x.row}</td>
                    <td className="px-3 py-1.5 tabular-nums">{x.studentNo}</td>
                    <td className="px-3 py-1.5">{x.name}</td>
                    <td className="px-3 py-1.5">{classLabel(x.classYear) || '-'}</td>
                    <td className="px-3 py-1.5">
                      <Badge tone={STATUS[x.status][1]}>{result && x.status === 'enroll' ? 'Derse eklendi' : result && x.status === 'error' ? 'Atlandı' : STATUS[x.status][0]}</Badge>
                      {x.message && <span className="ml-2 text-xs text-red-700">{x.message}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={onClose} disabled={busy} className={result ? 'col-span-2' : ''}>Kapat</Button>
        {!result && (
          <Button onClick={save} loading={busy} disabled={!preview || !(todo || preview.counts.exists)}>
            {todo ? `${todo} öğrenciyi ekle` : 'Listeyi işle'}
          </Button>
        )}
      </div>
    </Modal>
  );
}
