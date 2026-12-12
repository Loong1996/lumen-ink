import { db } from './connection';

export function isValidTargetKey(targetKey: string, mode: 'comment' | 'reaction'): boolean {
  if (!targetKey || targetKey.length > 120) return false;
  if (mode === 'comment') {
    if (targetKey === 'guestbook' || targetKey === 'friends') return true;
    if (targetKey.startsWith('post:')) {
      const slug = targetKey.slice(5);
      return Boolean(db.prepare('SELECT 1 FROM posts WHERE slug = ? AND draft = 0').get(slug));
    }
    return false;
  }

  // reaction mode
  if (targetKey.startsWith('post:')) {
    const rest = targetKey.slice(5);
    if (/^\d+$/.test(rest)) {
      return Boolean(db.prepare('SELECT 1 FROM posts WHERE id = ? AND draft = 0').get(Number(rest)));
    }
    return Boolean(db.prepare('SELECT 1 FROM posts WHERE slug = ? AND draft = 0').get(rest));
  }
  if (targetKey.startsWith('note:')) {
    const id = Number(targetKey.slice(5));
    return Number.isInteger(id) && Boolean(db.prepare('SELECT 1 FROM notes WHERE id = ?').get(id));
  }
  if (targetKey.startsWith('comment:')) {
    const id = Number(targetKey.slice(8));
    return Number.isInteger(id) && Boolean(db.prepare('SELECT 1 FROM comments WHERE id = ?').get(id));
  }
  return false;
}

export function checkActionRateLimit(bucketKey: string, cooldownMs: number): boolean {
  const now = Date.now();
  db.prepare('DELETE FROM rate_limits WHERE expires_at <= ?').run(now);
  const row = db.prepare('SELECT expires_at FROM rate_limits WHERE bucket_key = ?').get(bucketKey) as
    { expires_at: number } | undefined;
  if (row && row.expires_at > now) {
    return false;
  }
  db.prepare(
    `INSERT INTO rate_limits (bucket_key, expires_at) VALUES (?, ?)
     ON CONFLICT(bucket_key) DO UPDATE SET expires_at = excluded.expires_at`
  ).run(bucketKey, now + cooldownMs);
  return true;
}
