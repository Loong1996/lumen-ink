import type { APIRoute } from 'astro';
import {
  db,
  extractClientIp,
  getSettings,
  isValidAdminSession,
  nowFormatted,
  SESSION_COOKIE,
} from '../../lib/db';

const recentCommentSubmits = new Map<string, number>();

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  try {
    const token = cookies.get(SESSION_COOKIE)?.value;
    const isOwner = isValidAdminSession(token) ? 1 : 0;

    const ip = extractClientIp(request, clientAddress);
    if (!isOwner) {
      const last = recentCommentSubmits.get(ip) || 0;
      if (Date.now() - last < 10_000) {
        return Response.json({ error: '发言过快，请歇息片刻再投递' }, { status: 429 });
      }
    }

    const body = await request.json();
    const targetKey = String(body.target_key || '').trim();
    const content = String(body.content || '').trim();
    const email = String(body.email || '').trim().slice(0, 80);
    const website = String(body.website || '').trim().slice(0, 150);
    const parentIdRaw = body.parent_id ? Number(body.parent_id) : null;

    const settings = getSettings();
    const author =
      isOwner && !String(body.author || '').trim()
        ? settings.owner_name
        : String(body.author || '').trim().slice(0, 32);

    if (!targetKey || !author || !content) {
      return Response.json({ error: '请填写你的称呼与留言内容' }, { status: 400 });
    }

    if (content.length > 1000) {
      return Response.json({ error: '内容请精简至 1000 字以内' }, { status: 400 });
    }

    if (!isOwner) {
      recentCommentSubmits.set(ip, Date.now());
    }

    db.prepare(
      `INSERT INTO comments (target_key, author, email, website, content, is_owner, parent_id, likes, ip, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    ).run(targetKey, author, email, website, content, isOwner, parentIdRaw, ip, nowFormatted());

    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: '提交失败' }, { status: 400 });
  }
};
