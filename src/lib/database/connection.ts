import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
export const DATA_DIR = path.join(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'lumen.db');

// Singleton across HMR reloads
const globalForDb = globalThis as unknown as { __lumenDb?: DatabaseSync };
export const db: DatabaseSync = globalForDb.__lumenDb ?? new DatabaseSync(DB_PATH);
globalForDb.__lumenDb = db;

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS site_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '技术思考',
    tags TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    views INTEGER NOT NULL DEFAULT 0,
    likes INTEGER NOT NULL DEFAULT 0,
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL DEFAULT 'note',
    title TEXT NOT NULL DEFAULT '',
    mood TEXT NOT NULL DEFAULT '平静',
    weather TEXT NOT NULL DEFAULT '晴',
    location TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    likes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    tagline TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'running',
    tech_stack TEXT NOT NULL DEFAULT '',
    demo_url TEXT NOT NULL DEFAULT '',
    repo_url TEXT NOT NULL DEFAULT '',
    featured INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS timeline (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date_label TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    tag TEXT NOT NULL DEFAULT '里程碑',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_key TEXT NOT NULL,
    author TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    website TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    is_owner INTEGER NOT NULL DEFAULT 0,
    parent_id INTEGER DEFAULT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS login_attempts (
    ip TEXT PRIMARY KEY,
    fails INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS friends (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    avatar TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    approved INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS curations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL DEFAULT 'book',
    title TEXT NOT NULL,
    creator TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '已阅',
    rating INTEGER NOT NULL DEFAULT 5,
    comment TEXT NOT NULL DEFAULT '',
    link TEXT NOT NULL DEFAULT '',
    cover_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS visitors (
    fingerprint TEXT PRIMARY KEY,
    ip TEXT NOT NULL DEFAULT '',
    region TEXT NOT NULL DEFAULT '',
    device TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    referer TEXT NOT NULL DEFAULT '',
    last_path TEXT NOT NULL DEFAULT '/',
    first_seen INTEGER NOT NULL,
    last_seen INTEGER NOT NULL,
    last_day TEXT NOT NULL,
    visits INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS visit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT '',
    path TEXT NOT NULL,
    referer TEXT NOT NULL DEFAULT '',
    device TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reactions (
    target_key TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    reaction TEXT NOT NULL DEFAULT 'like',
    created_at INTEGER NOT NULL,
    PRIMARY KEY (target_key, fingerprint, reaction)
  );

  CREATE TABLE IF NOT EXISTS rate_limits (
    bucket_key TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
  );
`);

const safeMigrations = [
  'ALTER TABLE posts ADD COLUMN draft INTEGER NOT NULL DEFAULT 0',
  "ALTER TABLE posts ADD COLUMN ai_summary TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE posts ADD COLUMN access_password TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE notes ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0',
  'CREATE INDEX IF NOT EXISTS idx_posts_pub ON posts(draft, pinned, id)',
  'CREATE INDEX IF NOT EXISTS idx_comments_target ON comments(target_key, id)',
  'ALTER TABLE comments ADD COLUMN likes INTEGER NOT NULL DEFAULT 0',
  "ALTER TABLE comments ADD COLUMN ip TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE visitors ADD COLUMN ip TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE visitors ADD COLUMN region TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE visitors ADD COLUMN device TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE visitors ADD COLUMN user_agent TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE visitors ADD COLUMN referer TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE visitors ADD COLUMN last_path TEXT NOT NULL DEFAULT '/'",
];
for (const sql of safeMigrations) {
  try {
    db.exec(sql);
  } catch {
    // column already exists
  }
}

export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
