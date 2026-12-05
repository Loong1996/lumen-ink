import type { APIRoute } from 'astro';
import { db, getVisitorFingerprint } from '../../lib/db';

export const GET: APIRoute = ({ url, request, clientAddress }) => {
  const targetKey = (url.searchParams.get('target_key') || '').trim();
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
    const body = await request.json();
    const fp = getVisitorFingerprint(request, clientAddress);
    const { type, id, target_key, reaction = 'like' } = body as {
      type?: string;
      id?: number;
      target_key?: string;
      reaction?: string;
    };

    const safeReaction = ['like', 'idea', 'tea', 'clap'].includes(reaction) ? reaction : 'like';
    const computedKey = target_key || (type && id ? `${type}:${id}` : '');
    if (!computedKey) {
      return Response.json({ error: '参数无效' }, { status: 400 });
    }

    const existing = db
      .prepare('SELECT 1 FROM reactions WHERE target_key = ? AND fingerprint = ? AND reaction = ?')
      .get(computedKey, fp, safeReaction);

    let delta = 0;
    let active = false;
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

    if (type === 'post' && id) {
      db.prepare('UPDATE posts SET likes = MAX(0, likes + ?) WHERE id = ?').run(delta, id);
      const row = db.prepare('SELECT likes FROM posts WHERE id = ?').get(id) as { likes: number } | undefined;
      const reactionCount = (
        db
          .prepare('SELECT COUNT(*) as c FROM reactions WHERE target_key = ? AND reaction = ?')
          .get(computedKey, safeReaction) as { c: number }
      ).c;
      return Response.json({ likes: row?.likes ?? 0, reactionCount, active, reaction: safeReaction });
    }

    if (type === 'note' && id) {
      db.prepare('UPDATE notes SET likes = MAX(0, likes + ?) WHERE id = ?').run(delta, id);
      const row = db.prepare('SELECT likes FROM notes WHERE id = ?').get(id) as { likes: number } | undefined;
      return Response.json({ likes: row?.likes ?? 0, active });
    }

    if (type === 'comment' && id) {
      db.prepare('UPDATE comments SET likes = MAX(0, likes + ?) WHERE id = ?').run(delta, id);
      const row = db.prepare('SELECT likes FROM comments WHERE id = ?').get(id) as { likes: number } | undefined;
      return Response.json({ likes: row?.likes ?? 0, active });
    }

    const count = (
      db
        .prepare('SELECT COUNT(*) as c FROM reactions WHERE target_key = ? AND reaction = ?')
        .get(computedKey, safeReaction) as { c: number }
    ).c;

    return Response.json({ likes: count, reactionCount: count, active, reaction: safeReaction });
  } catch {
    return Response.json({ error: '请求解析失败' }, { status: 400 });
  }
};
