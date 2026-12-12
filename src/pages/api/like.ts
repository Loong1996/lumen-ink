import type { APIRoute } from 'astro';
import { db, getSettings, getVisitorFingerprint, isValidTargetKey } from '../../lib/database';
import { PayloadTooLargeError, readBoundedJson } from '../../lib/http';

export const GET: APIRoute = ({ url, request, clientAddress }) => {
  const targetKey = (url.searchParams.get('target_key') || '').trim().slice(0, 120);
  if (!targetKey) {
    return Response.json({ counts: {}, active: [] });
  }

  const fp = getVisitorFingerprint(request, clientAddress);
  const rows = db
    .prepare('SELECT reaction, COUNT(*) as c FROM reactions WHERE target_key = ? GROUP BY reaction')
    .all(targetKey) as { reaction: string; c: number }[];

  const myRows = db
    .prepare('SELECT reaction FROM reactions WHERE target_key = ? AND fingerprint = ?')
    .all(targetKey, fp) as { reaction: string }[];

  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.reaction] = r.c;

  return Response.json({
    counts,
    active: myRows.map((r) => r.reaction),
  });
};

export const POST: APIRoute = async ({ request, clientAddress }) => {
  try {
    if (getSettings().enable_reactions === '0') {
      return Response.json({ error: '当前站点已关闭点赞与共鸣互动' }, { status: 403 });
    }
    const body = await readBoundedJson<{
      type?: string;
      id?: number;
      target_key?: string;
      reaction?: string;
    }>(request, 8 * 1024);

    const fp = getVisitorFingerprint(request, clientAddress);
    const type = body.type ? String(body.type) : undefined;
    const numericId = body.id !== undefined ? Number(body.id) : undefined;
    const safeId = numericId !== undefined && Number.isInteger(numericId) && numericId > 0 ? numericId : undefined;
    const safeReaction = ['like', 'idea', 'tea', 'clap'].includes(String(body.reaction || 'like'))
      ? String(body.reaction || 'like')
      : 'like';

    const computedKey = String(body.target_key || (type && safeId ? `${type}:${safeId}` : '')).trim();
    if (!computedKey || !isValidTargetKey(computedKey, 'reaction')) {
      return Response.json({ error: '互动目标不存在或参数无效' }, { status: 400 });
    }

    let delta = 0;
    let active = false;
    let totalLikes = 0;
    let reactionCount = 0;

    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = db
        .prepare('SELECT 1 FROM reactions WHERE target_key = ? AND fingerprint = ? AND reaction = ?')
        .get(computedKey, fp, safeReaction);

      if (existing) {
        db.prepare('DELETE FROM reactions WHERE target_key = ? AND fingerprint = ? AND reaction = ?').run(
          computedKey,
          fp,
          safeReaction
        );
        delta = -1;
        active = false;
      } else {
        db.prepare('INSERT INTO reactions (target_key, fingerprint, reaction, created_at) VALUES (?, ?, ?, ?)').run(
          computedKey,
          fp,
          safeReaction,
          Date.now()
        );
        delta = 1;
        active = true;
      }

      if (type === 'post' && safeId) {
        db.prepare('UPDATE posts SET likes = MAX(0, likes + ?) WHERE id = ?').run(delta, safeId);
        const row = db.prepare('SELECT likes FROM posts WHERE id = ?').get(safeId) as { likes: number } | undefined;
        totalLikes = row?.likes ?? 0;
      } else if (type === 'note' && safeId) {
        db.prepare('UPDATE notes SET likes = MAX(0, likes + ?) WHERE id = ?').run(delta, safeId);
        const row = db.prepare('SELECT likes FROM notes WHERE id = ?').get(safeId) as { likes: number } | undefined;
        totalLikes = row?.likes ?? 0;
      } else if (type === 'comment' && safeId) {
        db.prepare('UPDATE comments SET likes = MAX(0, likes + ?) WHERE id = ?').run(delta, safeId);
        const row = db.prepare('SELECT likes FROM comments WHERE id = ?').get(safeId) as { likes: number } | undefined;
        totalLikes = row?.likes ?? 0;
      }

      reactionCount = (
        db
          .prepare('SELECT COUNT(*) as c FROM reactions WHERE target_key = ? AND reaction = ?')
          .get(computedKey, safeReaction) as { c: number }
      ).c;

      if (!type || !safeId) {
        totalLikes = reactionCount;
      }

      db.exec('COMMIT');
    } catch (txErr) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw txErr;
    }

    return Response.json({
      likes: totalLikes,
      reactionCount,
      active,
      reaction: safeReaction,
    });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return Response.json({ error: err.message }, { status: 413 });
    }
    return Response.json({ error: '请求解析失败' }, { status: 400 });
  }
};
