import type { APIRoute } from 'astro';
import { db, nowFormatted } from '../../lib/db';

const recentFriendSubmits = new Map<string, number>();

export const POST: APIRoute = async ({ request, clientAddress }) => {
  try {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || clientAddress || 'local';
    const last = recentFriendSubmits.get(ip) || 0;
    if (Date.now() - last < 30_000) {
      return Response.json({ error: '提交过于频繁，请稍后再试' }, { status: 429 });
    }

    const body = await request.json();
    const name = String(body.name || '').trim().slice(0, 40);
    const url = String(body.url || '').trim().slice(0, 160);
    const avatar = String(body.avatar || '').trim().slice(0, 220);
    const description = String(body.description || '').trim().slice(0, 140);

    if (!name || !url.startsWith('http')) {
      return Response.json({ error: '请填写站点名称与以 http(s):// 开头的有效网址' }, { status: 400 });
    }

    recentFriendSubmits.set(ip, Date.now());
    db.prepare(
      'INSERT INTO friends (name, url, avatar, description, approved, created_at) VALUES (?, ?, ?, ?, 0, ?)'
    ).run(name, url, avatar, description, nowFormatted().slice(0, 10));

    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: '提交失败' }, { status: 400 });
  }
};
