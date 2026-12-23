// Excel (.xlsx) üretimi: yoklama çizelgesi, geçici şifre listesi, öğrenci şablonu, kişisel veri dökümü.
import writeXlsxFile from 'write-excel-file/node';
import { dateTr, dayKey, timeTr, weekNo, weekdayTr } from './time.js';

export const CLASS_LABEL = (y) => (y === null || y === undefined ? '' : y === 0 ? 'Hazırlık' : `${y}. sınıf`);

const HEAD = { fontWeight: 'bold', backgroundColor: '#0c4a6e', textColor: '#ffffff', align: 'center', alignVertical: 'center', wrap: true };
const head = (value, extra = {}) => ({ value: String(value), type: String, ...HEAD, ...extra });
const text = (value, extra = {}) => (value === null || value === undefined || value === '' ? null : { value: String(value), type: String, format: '@', ...extra });
const number = (value, extra = {}) => ({ value, type: Number, align: 'center', ...extra });

/** Basit tablo sayfası: başlık satırı + satırlar, sabit başlık ve filtre ile */
const tableSheet = (sheet, headers, rows, widths) => ({
  sheet,
  data: [headers.map((h) => head(h)), ...rows.map((r) => r.map((v) => (typeof v === 'number' ? number(v) : text(v))))],
  columns: widths.map((width) => ({ width })),
  stickyRowsCount: 1,
  ...(rows.length && { autoFilter: { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: headers.length } } }),
});

export const toBuffer = (sheets) => writeXlsxFile(sheets).toBuffer();

export function sendXlsx(res, filename, buf) {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="liste.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`);
  res.send(buf);
}

/** Ardışık aynı değerleri tek hücrede birleştirir */
function mergedRow(items, extra) {
  const out = [];
  for (let i = 0; i < items.length; ) {
    let n = 1;
    while (i + n < items.length && items[i + n].key === items[i].key) n++;
    out.push(head(items[i].label, { ...extra, columnSpan: n }), ...Array(n - 1).fill(null));
    i += n;
  }
  return out;
}

export function attendanceWorkbook(course, sessions, records, report) {
  const rec = new Map(records.map((r) => [`${r.session_id}/${r.student_id}`, r]));
  const first = sessions[0]?.started_at;
  const cols = sessions.map((s) => ({ ...s, week: weekNo(s.started_at, first), day: dayKey(s.started_at), date: dateTr(s.started_at), time: timeTr(s.started_at) }));
  // Öğrenciyi ilgilendirmeyen (başka gruba açılmış) yoklama boş bırakılır — access.js sessionAppliesSql ile aynı kural
  const state = (c, s) => {
    const r = rec.get(`${c.id}/${s.id}`);
    if (r) return r;
    return c.group_id === null || c.group_id === s.group_id ? 'absent' : null;
  };

  // 1) Çizelge: hafta > tarih > saat ve kaçıncı yoklama
  const fixed = ['Öğrenci No', 'Ad Soyad', 'Sınıf', 'Grup'];
  const tail = ['Katıldığı', 'Toplam', 'Devamsızlık'];
  const down = (h) => head(h, { rowSpan: 3 });
  const blanks = (n) => Array(n).fill(null);
  const grid = {
    sheet: 'Yoklama çizelgesi',
    data: [
      [...fixed.map(down), ...mergedRow(cols.map((c) => ({ key: c.week, label: `${c.week}. hafta` }))), ...tail.map(down)],
      [...blanks(4), ...mergedRow(cols.map((c) => ({ key: c.day, label: `${c.date} ${weekdayTr(c.started_at)}` })), { backgroundColor: '#075985' }), ...blanks(3)],
      [
        ...blanks(4),
        ...cols.map((c) => head(`${c.lesson_no}. yoklama\n${c.time}${c.group_name ? `\n${c.group_name}` : ''}`, { backgroundColor: '#0369a1', height: 48 })),
        ...blanks(3),
      ],
      ...report.students.map((s) => [
        text(s.student_no), text(s.name), text(CLASS_LABEL(s.class_year)), text(s.group_name),
        ...cols.map((c) => {
          const st = state(c, s);
          if (st === null) return null;
          return st === 'absent'
            ? { value: 'Yok', type: String, align: 'center', textColor: '#b91c1c', backgroundColor: '#fee2e2' }
            : { value: 'Var', type: String, align: 'center', textColor: '#047857', backgroundColor: '#d1fae5' };
        }),
        number(s.attended), number(s.total_sessions),
        number(s.absences, course.absence_limit !== null && s.absences >= course.absence_limit ? { fontWeight: 'bold', textColor: '#b91c1c' } : {}),
      ]),
    ],
    columns: [{ width: 14 }, { width: 26 }, { width: 11 }, { width: 14 }, ...cols.map(() => ({ width: 15 })), { width: 11 }, { width: 9 }, { width: 13 }],
    stickyRowsCount: 3,
    stickyColumnsCount: 2,
    orientation: 'landscape',
  };

  // 2) Kayıt listesi: her öğrenci × yoklama bir satır (filtrelenebilir)
  const rows = [];
  for (const c of cols) {
    for (const s of report.students) {
      const st = state(c, s);
      if (st === null) continue;
      const here = st !== 'absent';
      rows.push([
        c.week, c.date, weekdayTr(c.started_at), c.time, `${c.lesson_no}. yoklama`, c.group_name, s.student_no, s.name,
        here ? 'Var' : 'Yok', here ? timeTr(st.created_at) : null, here ? (st.method === 'manual' ? 'Elle eklendi' : 'QR') : null, c.teacher_name,
      ]);
    }
  }
  const list = tableSheet(
    'Kayıtlar',
    ['Hafta', 'Tarih', 'Gün', 'Başlangıç', 'Yoklama', 'Grup', 'Öğrenci No', 'Ad Soyad', 'Durum', 'Okutma saati', 'Yöntem', 'Öğretim elemanı'],
    rows, [8, 12, 12, 11, 12, 14, 14, 26, 9, 13, 13, 24],
  );

  // 3) Dönem özeti
  const summary = tableSheet(
    'Özet',
    ['Öğrenci No', 'Ad Soyad', 'E-posta', 'Sınıf', 'Grup', 'Onaylanan görev', 'Toplam görev', 'Reddedilen teslim', 'Bekleyen teslim', 'Katıldığı yoklama', 'Toplam yoklama', 'Devamsızlık'],
    report.students.map((s) => [
      s.student_no, s.name, s.email, CLASS_LABEL(s.class_year), s.group_name, s.approved_tasks, report.totalTasks,
      s.rejected_submissions, s.pending_submissions, s.attended, s.total_sessions, s.absences,
    ]),
    [14, 26, 30, 11, 14, 12, 12, 12, 12, 12, 12, 13],
  );
  return toBuffer([grid, list, summary]);
}

export const credentialsWorkbook = (rows) =>
  toBuffer([tableSheet('Geçici şifreler', ['Öğrenci No', 'Ad Soyad', 'E-posta', 'Geçici şifre'], rows.map((r) => [r.studentNo, r.name, r.email, r.password]), [16, 28, 34, 16])]);

export const templateWorkbook = () =>
  toBuffer([tableSheet('Öğrenciler', ['Öğrenci No', 'Ad Soyad', 'Sınıf', 'E-posta'], [['1030000000', 'Örnek Öğrenci (bu satırı silin)', '2', '1030000000@erciyes.edu.tr']], [16, 34, 10, 34])]);

export { tableSheet };
