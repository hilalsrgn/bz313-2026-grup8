import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { DATA_DIR } from './config.js';

export const db = new DatabaseSync(path.join(DATA_DIR, 'havacilik.db'));
db.exec(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;`);

const NOW = `(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  role          TEXT NOT NULL CHECK (role IN ('admin','teacher','student')),
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  student_no    TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS courses (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  code          TEXT,
  term          TEXT,
  teacher_id    INTEGER NOT NULL REFERENCES users(id),
  join_code     TEXT NOT NULL UNIQUE,
  absence_limit INTEGER,
  created_at    TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS enrollments (
  course_id  INTEGER NOT NULL REFERENCES courses(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT ${NOW},
  PRIMARY KEY (course_id, student_id)
);

CREATE TABLE IF NOT EXISTS tasks (
  id          INTEGER PRIMARY KEY,
  course_id   INTEGER NOT NULL REFERENCES courses(id),
  title       TEXT NOT NULL,
  description TEXT,
  due_at      TEXT,
  created_at  TEXT NOT NULL DEFAULT ${NOW}
);

-- Görev teslimleri (logbook). Kontrol edilmiş kayıt değiştirilemez / silinemez.
CREATE TABLE IF NOT EXISTS submissions (
  id          INTEGER PRIMARY KEY,
  task_id     INTEGER NOT NULL REFERENCES tasks(id),
  student_id  INTEGER NOT NULL REFERENCES users(id),
  photo       TEXT NOT NULL,
  thumb       TEXT NOT NULL,
  note        TEXT,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  feedback    TEXT,
  markup      TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  created_at  TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX IF NOT EXISTS idx_sub_task ON submissions(task_id, student_id);

CREATE TRIGGER IF NOT EXISTS submissions_lock_update BEFORE UPDATE ON submissions
WHEN OLD.status <> 'pending'
BEGIN SELECT RAISE(ABORT, 'Kontrol edilmiş teslim değiştirilemez'); END;

CREATE TRIGGER IF NOT EXISTS submissions_lock_delete BEFORE DELETE ON submissions
WHEN OLD.status <> 'pending'
BEGIN SELECT RAISE(ABORT, 'Kontrol edilmiş teslim silinemez'); END;

CREATE TABLE IF NOT EXISTS attendance_sessions (
  id         INTEGER PRIMARY KEY,
  course_id  INTEGER NOT NULL REFERENCES courses(id),
  teacher_id INTEGER NOT NULL REFERENCES users(id),
  secret     TEXT NOT NULL,
  lat        REAL,
  lng        REAL,
  accuracy   REAL,
  radius_m   INTEGER NOT NULL,
  started_at TEXT NOT NULL DEFAULT ${NOW},
  ended_at   TEXT
);

CREATE TABLE IF NOT EXISTS attendance_records (
  id         INTEGER PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES attendance_sessions(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  method     TEXT NOT NULL CHECK (method IN ('qr','manual')),
  lat        REAL,
  lng        REAL,
  accuracy   REAL,
  distance_m INTEGER,
  device_id  TEXT,
  ip         TEXT,
  created_at TEXT NOT NULL DEFAULT ${NOW},
  UNIQUE (session_id, student_id)
);

-- Reddedilen yoklama denemeleri (suistimal takibi)
CREATE TABLE IF NOT EXISTS attendance_attempts (
  id         INTEGER PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES attendance_sessions(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  reason     TEXT NOT NULL,
  distance_m INTEGER,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS announcements (
  id         INTEGER PRIMARY KEY,
  course_id  INTEGER NOT NULL REFERENCES courses(id),
  author_id  INTEGER NOT NULL REFERENCES users(id),
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS polls (
  id         INTEGER PRIMARY KEY,
  course_id  INTEGER NOT NULL REFERENCES courses(id),
  author_id  INTEGER NOT NULL REFERENCES users(id),
  question   TEXT NOT NULL,
  closed     INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS poll_options (
  id       INTEGER PRIMARY KEY,
  poll_id  INTEGER NOT NULL REFERENCES polls(id),
  text     TEXT NOT NULL,
  position INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS poll_votes (
  poll_id    INTEGER NOT NULL REFERENCES polls(id),
  option_id  INTEGER NOT NULL REFERENCES poll_options(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT ${NOW},
  PRIMARY KEY (poll_id, student_id)
);

-- Bir derse birden fazla öğretim elemanı atanabilir (courses.teacher_id = dersin sahibi)
CREATE TABLE IF NOT EXISTS course_teachers (
  course_id  INTEGER NOT NULL REFERENCES courses(id),
  teacher_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT ${NOW},
  PRIMARY KEY (course_id, teacher_id)
);

-- Site geneli görev kartı kütüphanesi (TK-01 … ). Öğretim elemanları buradan kendi derslerine görev ekler.
CREATE TABLE IF NOT EXISTS task_cards (
  id          INTEGER PRIMARY KEY,
  card_no     TEXT UNIQUE,
  title       TEXT NOT NULL,
  description TEXT,
  pdf         TEXT,
  created_by  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT ${NOW},
  updated_at  TEXT
);

-- Ders grupları (şubeler). Her grubun kendi katılım kodu vardır.
CREATE TABLE IF NOT EXISTS course_groups (
  id         INTEGER PRIMARY KEY,
  course_id  INTEGER NOT NULL REFERENCES courses(id),
  name       TEXT NOT NULL,
  join_code  TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT ${NOW},
  UNIQUE (course_id, name)
);

-- Değerlendirme anketi soruları (polls.kind = 'survey')
CREATE TABLE IF NOT EXISTS poll_questions (
  id       INTEGER PRIMARY KEY,
  poll_id  INTEGER NOT NULL REFERENCES polls(id),
  text     TEXT NOT NULL,
  type     TEXT NOT NULL CHECK (type IN ('rating','choice','text')),
  options  TEXT,            -- choice: JSON dizi
  required INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL
);

-- Bir öğrencinin ankete tek gönderimi
CREATE TABLE IF NOT EXISTS poll_responses (
  poll_id    INTEGER NOT NULL REFERENCES polls(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT ${NOW},
  PRIMARY KEY (poll_id, student_id)
);

-- Yanıtlar. Öğretim elemanına yalnızca toplu sonuç gösterilir (kimin ne verdiği gösterilmez).
CREATE TABLE IF NOT EXISTS poll_answers (
  question_id INTEGER NOT NULL REFERENCES poll_questions(id),
  student_id  INTEGER NOT NULL REFERENCES users(id),
  score       INTEGER CHECK (score BETWEEN 1 AND 5),
  choice      INTEGER,
  text        TEXT,
  PRIMARY KEY (question_id, student_id)
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);
`);

// ---- Göçler: eski veritabanına yeni sütunları ekler ----
function addColumn(table, column, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
}
addColumn('tasks', 'card_no', 'TEXT');      // TK-01 … (task kartı numarası)
addColumn('tasks', 'pdf', 'TEXT');          // task kartı PDF dosyası (DATA_DIR/uploads)
addColumn('tasks', 'updated_at', 'TEXT');
addColumn('tasks', 'created_by', 'INTEGER REFERENCES users(id)');
addColumn('tasks', 'card_id', 'INTEGER REFERENCES task_cards(id)');
addColumn('enrollments', 'group_id', 'INTEGER REFERENCES course_groups(id)');
addColumn('attendance_sessions', 'group_id', 'INTEGER REFERENCES course_groups(id)');
addColumn('polls', 'kind', `TEXT NOT NULL DEFAULT 'choice'`);
addColumn('polls', 'description', 'TEXT');
addColumn('polls', 'due_at', 'TEXT');
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_card ON tasks(course_id, card_no) WHERE card_no IS NOT NULL`);
// Dersin sahibi her zaman öğretim elemanı listesinde de olsun
db.exec(`INSERT OR IGNORE INTO course_teachers (course_id, teacher_id) SELECT id, teacher_id FROM courses`);

const cache = new Map();
function stmt(sql) {
  let s = cache.get(sql);
  if (!s) {
    s = db.prepare(sql);
    cache.set(sql, s);
  }
  return s;
}
export const get = (sql, ...params) => stmt(sql).get(...params);
export const all = (sql, ...params) => stmt(sql).all(...params);
export const run = (sql, ...params) => stmt(sql).run(...params);

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// ---- Tek seferlik göç: v0.2'de derse toplu eklenen task kartlarını kütüphaneye taşı ----
// (yalnızca içe aktarmayla gelmiş, kimsenin teslim yapmadığı ve kimsenin oluşturmadığı kayıtlar)
tx(() => {
  const rows = db
    .prepare(
      `SELECT * FROM tasks t WHERE t.card_no LIKE 'TK-%' AND t.pdf IS NOT NULL AND t.created_by IS NULL AND t.card_id IS NULL
         AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.task_id = t.id)`,
    )
    .all();
  for (const t of rows) {
    db.prepare(`INSERT OR IGNORE INTO task_cards (card_no, title, description, pdf) VALUES (?, ?, ?, ?)`).run(t.card_no, t.title, t.description, t.pdf);
    db.prepare('DELETE FROM tasks WHERE id = ?').run(t.id);
  }
});
