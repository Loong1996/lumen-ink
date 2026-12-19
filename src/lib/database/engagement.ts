import type { AstroCookies } from 'astro';
import { db } from './connection';
import { isValidAdminSession, SESSION_COOKIE } from './auth';
import { isValidPostUnlockCookie } from './passcodes';

function postTarget(slug: string, cookies: AstroCookies) {
  const post = db.prepare('SELECT id, access_password FROM posts WHERE slug=? AND draft=0').get(slug) as
    { id: number; access_password: string } | undefined;
  if (!post) return null;
  if (
    post.access_password &&
    !isValidAdminSession(cookies.get(SESSION_COOKIE)?.value) &&
    !isValidPostUnlockCookie(cookies.get('lumen_unlock_' + post.id)?.value, post.id, post.access_password)
  )
    return null;
  return { table: 'posts', id: post.id } as const;
}

export function canComment(key: string, cookies: AstroCookies) {
  return (
    key === 'guestbook' ||
    key === 'friends' ||
    (key.startsWith('post:') && key.length <= 120 && !!postTarget(key.slice(5), cookies))
  );
}

// The displayed count and the visitor's reaction must refer to the same row.
// A numeric article slug is still a slug. IDs are only used as a fallback
// when an older client did not include a target key at all.
export function reactionTarget(key: string, cookies: AstroCookies, commentsEnabled: boolean) {
  if (!key || key.length > 120) return null;
  if (key.startsWith('post:')) return postTarget(key.slice(5), cookies);
  const match = /^(note|comment):([1-9]\d*)$/.exec(key);
  if (!match) return null;
  const id = Number(match[2]);
  if (!Number.isSafeInteger(id)) return null;
  if (match[1] === 'note') {
    const note = db.prepare('SELECT is_private FROM notes WHERE id=?').get(id);
    if (!note || (note.is_private && !isValidAdminSession(cookies.get(SESSION_COOKIE)?.value))) return null;
    return { table: 'notes', id } as const;
  }
  if (!commentsEnabled) return null;
  const comment = db.prepare('SELECT target_key FROM published_comments WHERE id=?').get(id);
  if (!comment || !canComment(String(comment.target_key), cookies)) return null;
  return { table: 'comments', id } as const;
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
