import type { APIRoute } from 'astro';
import { db, getSettings, getVisitorFingerprint, reactionTarget } from '../../lib/database';
import { PayloadTooLargeError, readBoundedJson } from '../../lib/http';

export const GET: APIRoute = ({ url, request, cookies, clientAddress }) => {
  const targetKey = (url.searchParams.get('target_key') || '').trim().slice(0, 120);
  const settings = getSettings();
  if (
    settings.enable_reactions === '0' ||
    !reactionTarget(targetKey, cookies, settings.enable_comments !== '0')
  ) {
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

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  try {
    const settings = getSettings();
    if (settings.enable_reactions === '0') {
      return Response.json({ error: '当前站点已关闭点赞与共鸣互动' }, { status: 403 });
    }
    const body = await readBoundedJson<{
      type?: string;
      id?: number;
      target_key?: string;
      reaction?: string;
    }>(request, 8 * 1024);

    const fp = getVisitorFingerprint(request, clientAddress);
    const type = body.type === 'reaction' ? 'post' : body.type;
    const id = Number(body.id);
    const safeReaction = body.reaction || 'like';
    if (!['like', 'idea', 'tea', 'clap'].includes(safeReaction)) {
      return Response.json({ error: '请选择有效的互动。' }, { status: 400 });
    }
    let computedKey = String(body.target_key || '').trim();
    if (!computedKey && type && Number.isSafeInteger(id) && id > 0) {
      if (type === 'post') {
        const post = db.prepare('SELECT slug FROM posts WHERE id=?').get(id);
        if (post) computedKey = 'post:' + post.slug;
      } else computedKey = type + ':' + id;
    }
    const target = reactionTarget(computedKey, cookies, settings.enable_comments !== '0');
    if (
      !target ||
      (type && type + 's' !== target.table) ||
      (body.id !== undefined && id !== target.id) ||
      (target.table !== 'posts' && safeReaction !== 'like')
    ) {
      return Response.json({ error: '互动目标已变化或不可用，请重新打开页面。' }, { status: 400 });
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
        db.prepare(
          'INSERT INTO reactions (target_key, fingerprint, reaction, created_at) VALUES (?, ?, ?, ?)'
        ).run(computedKey, fp, safeReaction, Date.now());
        delta = 1;
        active = true;
      }

      if (safeReaction === 'like') {
        const row = db
          .prepare('UPDATE ' + target.table + ' SET likes = MAX(0, likes + ?) WHERE id = ? RETURNING likes')
          .get(delta, target.id)!;
        totalLikes = Number(row.likes);
      }

      reactionCount = (
        db
          .prepare('SELECT COUNT(*) as c FROM reactions WHERE target_key = ? AND reaction = ?')
          .get(computedKey, safeReaction) as { c: number }
      ).c;

      if (safeReaction !== 'like') {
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
