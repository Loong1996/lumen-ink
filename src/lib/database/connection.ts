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

  CREATE TABLE IF NOT EXISTS theme_state (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    active TEXT NOT NULL DEFAULT '',
    previous TEXT NOT NULL DEFAULT '',
    revision INTEGER NOT NULL DEFAULT 1
  );
  INSERT OR IGNORE INTO theme_state(singleton) VALUES(1);
  -- The original settings editor and the theme editor can be open in two tabs.
  -- Invalidate inherited colors in the same statement that changes the default.
  CREATE TRIGGER IF NOT EXISTS theme_default_accent
    AFTER UPDATE OF value ON site_settings
    WHEN NEW.key='accent_color' AND OLD.value<>NEW.value
  BEGIN
    UPDATE theme_state SET revision=revision+1 WHERE singleton=1;
  END;

  CREATE TABLE IF NOT EXISTS theme_options (
    id TEXT PRIMARY KEY,
    overrides TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS theme_packages (
    id TEXT PRIMARY KEY,
    manifest TEXT NOT NULL,
    files TEXT NOT NULL,
    prior_manifest TEXT,
    prior_files TEXT,
    prior_options TEXT
  );

  CREATE TABLE IF NOT EXISTS theme_assets (
    id TEXT NOT NULL,
    version TEXT NOT NULL,
    path TEXT NOT NULL,
    bytes BLOB NOT NULL,
    PRIMARY KEY(id,version,path)
  );

  CREATE TABLE IF NOT EXISTS placements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL CHECK (kind IN ('ad', 'snippet')),
    enabled INTEGER NOT NULL DEFAULT 0,
    revision INTEGER NOT NULL DEFAULT 1,
    config TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ad_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    placement_id INTEGER NOT NULL,
    event TEXT NOT NULL,
    snapshot TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS security_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    result INTEGER NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_security_expiry ON security_events(created_at);

  CREATE TABLE IF NOT EXISTS requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    closed_at INTEGER NOT NULL DEFAULT 0,
    resolution TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS rate_limits (
    bucket_key TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
  );
`);

const safeMigrations = [
  'ALTER TABLE login_attempts ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE posts ADD COLUMN ai_generated INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE posts ADD COLUMN revision INTEGER NOT NULL DEFAULT 1',
  'ALTER TABLE posts ADD COLUMN draft INTEGER NOT NULL DEFAULT 0',
  "ALTER TABLE posts ADD COLUMN ai_summary TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE posts ADD COLUMN access_password TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE notes ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0',
  'CREATE INDEX IF NOT EXISTS idx_posts_pub ON posts(draft, pinned, id)',
  'CREATE INDEX IF NOT EXISTS idx_comments_target ON comments(target_key, id)',
  "ALTER TABLE comments ADD COLUMN status TEXT NOT NULL DEFAULT 'published'",
  "ALTER TABLE comments ADD COLUMN verified_id TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE comments ADD COLUMN ai_generated INTEGER NOT NULL DEFAULT 0',
  'CREATE INDEX IF NOT EXISTS idx_comment_moderation ON comments(status, id)',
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
  } catch (error) {
    // ALTER TABLE has no ADD COLUMN IF NOT EXISTS. Never hide other migration errors.
    if (!/duplicate column name/i.test(String(error))) throw error;
  }
}

// One visibility rule for threads, the home page, reactions and reply targets.
// Withdrawing an ancestor hides its entire branch without erasing earlier decisions.
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_comments_parent ON comments(parent_id);
  CREATE VIEW IF NOT EXISTS published_comments AS
    WITH RECURSIVE visible(id,target_key) AS (
      SELECT id,target_key FROM comments WHERE parent_id IS NULL AND status='published'
      UNION ALL
      SELECT c.id,c.target_key FROM comments c JOIN visible v ON c.parent_id=v.id AND c.target_key=v.target_key
        WHERE c.status='published'
    )
    SELECT c.* FROM comments c JOIN visible v ON v.id=c.id;
`);

export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
