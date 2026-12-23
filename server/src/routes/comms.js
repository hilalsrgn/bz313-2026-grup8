import { Router } from 'express';
import { all, get, run, tx } from '../db.js';
import { HttpError, parseId, str } from '../errors.js';
import { requireRole } from '../auth.js';
import { loadCourse, loadCourseAsTeacher } from '../access.js';
import { csvCell } from '../csv.js';
import { notifyCourseStudents } from '../push.js';

const r = Router();

// ---- Anketler (çoktan seçmeli) ----

function pollsFor(courseId, user, isTeacher) {
  const polls = all(
    `SELECT p.*, u.name AS author_name FROM polls p JOIN users u ON u.id = p.author_id
     WHERE p.course_id = ? ORDER BY p.id DESC`,
    courseId,
  );
  return polls.map((p) => {
    const { form_url, form_edit_url, ...rest } = p;
    if (p.kind === 'gform') return { ...rest, closed: !isPollOpen(p), formUrl: isTeacher || isPollOpen(p) ? form_url : null, ...(isTeacher && { formEditUrl: form_edit_url }) };
    return p.kind === 'survey' ? surveyOut(rest, user, isTeacher) : choiceOut(rest, user, isTeacher);
  });
}

const isPollOpen = (p) => !p.closed && !(p.due_at && new Date(p.due_at).getTime() < Date.now());

/** Değerlendirme anketi: öğretim elemanına yalnızca toplu sonuçlar (kimin ne verdiği gösterilmez) */
function surveyOut(p, user, isTeacher) {
  const questions = all('SELECT id, text, type, options, required, position FROM poll_questions WHERE poll_id = ? ORDER BY position', p.id).map((q) => ({
    ...q,
    required: Boolean(q.required),
    options: q.options ? JSON.parse(q.options) : null,
  }));
  const responses = get('SELECT COUNT(*) AS n FROM poll_responses WHERE poll_id = ?', p.id).n;
  const out = {
    ...p,
    closed: !isPollOpen(p),
    closedManually: Boolean(p.closed),
    responses,
    questions,
  };
  if (isTeacher) {
    out.questions = questions.map((q) => {
      if (q.type === 'rating') {
        const dist = [1, 2, 3, 4, 5].map((v) => get('SELECT COUNT(*) AS n FROM poll_answers WHERE question_id = ? AND score = ?', q.id, v).n);
        const count = dist.reduce((a, b) => a + b, 0);
        const avg = count ? dist.reduce((a, n, i) => a + n * (i + 1), 0) / count : null;
        return { ...q, result: { count, avg: avg && Math.round(avg * 100) / 100, dist } };
      }
      if (q.type === 'choice') {
        const counts = (q.options ?? []).map((_, i) => get('SELECT COUNT(*) AS n FROM poll_answers WHERE question_id = ? AND choice = ?', q.id, i).n);
        return { ...q, result: { count: counts.reduce((a, b) => a + b, 0), counts } };
      }
      // Açık uçlu yanıtlar isimsiz ve karışık sırada
      const texts = all(`SELECT text FROM poll_answers WHERE question_id = ? AND text IS NOT NULL AND text <> '' ORDER BY random()`, q.id).map((x) => x.text);
      return { ...q, result: { count: texts.length, texts } };
    });
  } else {
    out.answered = Boolean(get('SELECT 1 FROM poll_responses WHERE poll_id = ? AND student_id = ?', p.id, user.id));
  }
  return out;
}

function choiceOut(p, user, isTeacher) {
  const options = all(
    `SELECT o.id, o.text, (SELECT COUNT(*) FROM poll_votes v WHERE v.option_id = o.id) AS votes
     FROM poll_options o WHERE o.poll_id = ? ORDER BY o.position`,
    p.id,
  );
  const myVote = isTeacher ? null : get('SELECT option_id FROM poll_votes WHERE poll_id = ? AND student_id = ?', p.id, user.id)?.option_id ?? null;
  const totalVotes = options.reduce((n, o) => n + o.votes, 0);
  // Öğrenci sonuçları oy verdikten veya anket kapandıktan sonra görür
  const showResults = isTeacher || myVote !== null || p.closed;
  return {
    ...p,
    closed: Boolean(p.closed),
    myVote,
    totalVotes: showResults ? totalVotes : null,
    options: options.map((o) => ({ id: o.id, text: o.text, votes: showResults ? o.votes : null })),
  };
}

r.get('/courses/:id/polls', (req, res) => {
  const { course, isTeacher } = loadCourse(req.params.id, req.user);
  const enrolled = get('SELECT COUNT(*) AS n FROM enrollments WHERE course_id = ?', course.id).n;
  res.json({ polls: pollsFor(course.id, req.user, isTeacher), enrolled });
});

r.post('/courses/:id/polls', (req, res) => {
  const course = loadCourseAsTeacher(req.params.id, req.user);
  if (req.body?.kind === 'survey') return createSurvey(course, req, res);
  if (req.body?.kind === 'gform') return createGoogleForm(course, req, res);
  const question = str(req.body?.question, { field: 'Soru', max: 300 });
  const options = (Array.isArray(req.body?.options) ? req.body.options : [])
    .map((o) => (typeof o === 'string' ? o.trim() : ''))
    .filter(Boolean);
  if (options.length < 2) throw new HttpError(400, 'En az iki seçenek girin');
  if (options.length > 10) throw new HttpError(400, 'En fazla 10 seçenek olabilir');
  if (options.some((o) => o.length > 200)) throw new HttpError(400, 'Seçenekler en fazla 200 karakter olabilir');

  const pollId = tx(() => {
    const { lastInsertRowid } = run('INSERT INTO polls (course_id, author_id, question) VALUES (?, ?, ?)', course.id, req.user.id, question);
    options.forEach((text, i) => run('INSERT INTO poll_options (poll_id, text, position) VALUES (?, ?, ?)', lastInsertRowid, text, i));
    return lastInsertRowid;
  });
  notifyCourseStudents(course.id, {
    title: `📊 ${course.name}: yeni anket`,
    body: question,
    url: `/courses/${course.id}?tab=anketler`,
  });
  res.status(201).json({ id: pollId });
});

const QTYPES = ['rating', 'choice', 'text'];

/** Anket başlığı, açıklaması ve son tarihi (değerlendirme anketi ve Google Forms için ortak) */
function surveyHead(b) {
  const title = str(b.title, { field: 'Anket başlığı', max: 200 });
  const description = str(b.description, { field: 'Açıklama', max: 2000, required: false });
  let dueAt = null;
  if (b.dueAt) {
    const d = new Date(b.dueAt);
    if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Geçersiz son tarih');
    dueAt = d.toISOString();
  }
  return { title, description, dueAt };
}

/**
 * Google Forms bağlantısını doğrular. Öğretim elemanı yanlışlıkla düzenleme (/edit) bağlantısını yapıştırırsa
 * öğrenciye yanıt (/viewform) bağlantısı verilir.
 */
export function parseFormUrl(value) {
  const bad = new HttpError(400, 'Geçerli bir Google Forms bağlantısı girin (docs.google.com/forms/… veya forms.gle/…)');
  let u;
  try {
    u = new URL(String(value ?? '').trim());
  } catch {
    throw bad;
  }
  if (u.protocol !== 'https:' || u.username || u.port) throw bad;
  if (u.hostname === 'forms.gle' && /^\/[\w-]+$/.test(u.pathname)) return { url: `https://forms.gle${u.pathname}`, editUrl: null };
  const m = u.hostname === 'docs.google.com' && u.pathname.match(/^(?:\/a\/[\w.-]+)?\/forms(?:\/u\/\d+)?\/d\/(e\/)?([\w-]+)/);
  if (!m) throw bad;
  return {
    url: `https://docs.google.com/forms/d/${m[1] ?? ''}${m[2]}/viewform`,
    editUrl: m[1] ? null : `https://docs.google.com/forms/d/${m[2]}/edit`,
  };
}

function createGoogleForm(course, req, res) {
  const { title, description, dueAt } = surveyHead(req.body);
  const { url, editUrl } = parseFormUrl(req.body.formUrl);
  const edit = req.body.formEditUrl ? parseFormUrl(req.body.formEditUrl).editUrl : editUrl;
  const { lastInsertRowid } = run(
    `INSERT INTO polls (course_id, author_id, question, kind, description, due_at, form_url, form_edit_url) VALUES (?, ?, ?, 'gform', ?, ?, ?, ?)`,
    course.id, req.user.id, title, description, dueAt, url, edit,
  );
  notifyCourseStudents(course.id, { title: `📝 ${course.name}: yeni anket`, body: title, url: `/courses/${course.id}?tab=anketler` });
  res.status(201).json({ id: Number(lastInsertRowid) });
}

function createSurvey(course, req, res) {
  const b = req.body;
  const { title, description, dueAt } = surveyHead(b);
  const raw = Array.isArray(b.questions) ? b.questions : [];
  if (!raw.length) throw new HttpError(400, 'En az bir soru ekleyin');
  if (raw.length > 40) throw new HttpError(400, 'En fazla 40 soru olabilir');
  const questions = raw.map((q, i) => {
    const text = str(q?.text, { field: `${i + 1}. soru`, max: 300 });
    const type = QTYPES.includes(q?.type) ? q.type : 'rating';
    let options = null;
    if (type === 'choice') {
      options = (Array.isArray(q.options) ? q.options : []).map((o) => (typeof o === 'string' ? o.trim() : '')).filter(Boolean);
      if (options.length < 2) throw new HttpError(400, `${i + 1}. soru için en az iki seçenek girin`);
      if (options.length > 10 || options.some((o) => o.length > 200)) throw new HttpError(400, `${i + 1}. sorunun seçenekleri çok uzun veya fazla`);
    }
    return { text, type, options, required: q?.required === false ? 0 : 1 };
  });
  const pollId = tx(() => {
    const { lastInsertRowid } = run(
      `INSERT INTO polls (course_id, author_id, question, kind, description, due_at) VALUES (?, ?, ?, 'survey', ?, ?)`,
      course.id, req.user.id, title, description, dueAt,
    );
    questions.forEach((q, i) =>
      run(
        'INSERT INTO poll_questions (poll_id, text, type, options, required, position) VALUES (?, ?, ?, ?, ?, ?)',
        lastInsertRowid, q.text, q.type, q.options ? JSON.stringify(q.options) : null, q.required, i,
      ),
    );
    return lastInsertRowid;
  });
  notifyCourseStudents(course.id, {
    title: `📝 ${course.name}: değerlendirme anketi`,
    body: title,
    url: `/courses/${course.id}?tab=anketler`,
  });
  res.status(201).json({ id: Number(pollId) });
}

// Değerlendirme anketini yanıtla: tüm yanıtlar tek seferde, bir kez
r.post('/polls/:id/respond', requireRole('student'), (req, res) => {
  const poll = get('SELECT * FROM polls WHERE id = ?', parseId(req.params.id));
  if (!poll || poll.kind !== 'survey') throw new HttpError(404, 'Anket bulunamadı');
  loadCourse(poll.course_id, req.user);
  if (!isPollOpen(poll)) throw new HttpError(409, 'Anket kapandı');
  if (get('SELECT 1 FROM poll_responses WHERE poll_id = ? AND student_id = ?', poll.id, req.user.id)) {
    throw new HttpError(409, 'Bu anketi zaten yanıtladın');
  }
  const answers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
  const questions = all('SELECT * FROM poll_questions WHERE poll_id = ? ORDER BY position', poll.id);
  const rows = [];
  questions.forEach((q, i) => {
    const v = answers[q.id];
    const empty = v === undefined || v === null || v === '';
    if (empty) {
      if (q.required) throw new HttpError(400, `${i + 1}. soruyu yanıtlayın`);
      return;
    }
    if (q.type === 'rating') {
      const score = Number(v);
      if (!Number.isInteger(score) || score < 1 || score > 5) throw new HttpError(400, `${i + 1}. soru için 1-5 arası puan verin`);
      rows.push([q.id, score, null, null]);
    } else if (q.type === 'choice') {
      const c = Number(v);
      const n = JSON.parse(q.options || '[]').length;
      if (!Number.isInteger(c) || c < 0 || c >= n) throw new HttpError(400, `${i + 1}. soru için geçerli bir seçenek seçin`);
      rows.push([q.id, null, c, null]);
    } else {
      const text = str(String(v), { field: `${i + 1}. soru`, max: 2000, required: Boolean(q.required) });
      if (text) rows.push([q.id, null, null, text]);
    }
  });
  tx(() => {
    run('INSERT INTO poll_responses (poll_id, student_id) VALUES (?, ?)', poll.id, req.user.id);
    for (const [qid, score, choice, text] of rows) {
      run('INSERT INTO poll_answers (question_id, student_id, score, choice, text) VALUES (?, ?, ?, ?, ?)', qid, req.user.id, score, choice, text);
    }
  });
  res.json({ ok: true });
});

// Değerlendirme anketi sonuçları (Excel/CSV) – yalnızca toplu sonuçlar
r.get('/polls/:id/results.csv', (req, res) => {
  const poll = get('SELECT * FROM polls WHERE id = ?', parseId(req.params.id));
  if (!poll || poll.kind !== 'survey') throw new HttpError(404, 'Anket bulunamadı');
  loadCourseAsTeacher(poll.course_id, req.user);
  const out = surveyOut(poll, req.user, true);
  const lines = [['Anket', poll.question], ['Yanıt sayısı', out.responses], [], ['#', 'Soru', 'Tür', 'Yanıt', 'Ortalama', '1', '2', '3', '4', '5', 'Seçenekler / yanıtlar']];
  out.questions.forEach((q, i) => {
    const r1 = q.result;
    if (q.type === 'rating') lines.push([i + 1, q.text, 'Puan (1-5)', r1.count, r1.avg ?? '', ...r1.dist, '']);
    else if (q.type === 'choice') lines.push([i + 1, q.text, 'Seçmeli', r1.count, '', '', '', '', '', '', q.options.map((o, j) => `${o}: ${r1.counts[j]}`).join(' | ')]);
    else lines.push([i + 1, q.text, 'Açık uçlu', r1.count, '', '', '', '', '', '', r1.texts.join(' | ')]);
  });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="anket-${poll.id}.csv"`);
  res.send('\uFEFF' + lines.map((l) => l.map(csvCell).join(';')).join('\r\n'));
});

r.post('/polls/:id/vote', requireRole('student'), (req, res) => {
  const poll = get('SELECT * FROM polls WHERE id = ?', parseId(req.params.id));
  if (!poll || poll.kind !== 'choice') throw new HttpError(404, 'Anket bulunamadı');
  loadCourse(poll.course_id, req.user);
  if (poll.closed) throw new HttpError(409, 'Anket kapandı');
  const optionId = parseId(req.body?.optionId);
  if (!get('SELECT 1 FROM poll_options WHERE id = ? AND poll_id = ?', optionId, poll.id)) throw new HttpError(400, 'Geçersiz seçenek');
  const { changes } = run('INSERT OR IGNORE INTO poll_votes (poll_id, option_id, student_id) VALUES (?, ?, ?)', poll.id, optionId, req.user.id);
  if (!changes) throw new HttpError(409, 'Bu ankete zaten oy verdin');
  res.json({ ok: true });
});

r.post('/polls/:id/close', (req, res) => {
  const poll = get('SELECT * FROM polls WHERE id = ?', parseId(req.params.id));
  if (!poll) throw new HttpError(404, 'Anket bulunamadı');
  loadCourseAsTeacher(poll.course_id, req.user);
  run('UPDATE polls SET closed = 1 WHERE id = ?', poll.id);
  res.json({ ok: true });
});

export default r;
