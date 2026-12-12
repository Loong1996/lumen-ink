import type { APIRoute } from 'astro';
import { checkActionRateLimit, db, extractClientIp, getSettings } from '../../lib/database';
import { nowFormatted } from '../../lib/time';
import { sanitizeHttpUrl } from '../../lib/validation';
import { PayloadTooLargeError, readBoundedJson } from '../../lib/http';

export const POST: APIRoute = async ({ request, clientAddress }) => {
  try {
    if (getSettings().enable_friend_apply === '0') {
      return Response.json({ error: '当前站点暂未开放友链自助申请' }, { status: 403 });
    }
    const ip = extractClientIp(request, clientAddress);
    const body = await readBoundedJson<Record<string, unknown>>(request, 16 * 1024);

    const name = String(body.name || '').trim().slice(0, 40);
    const url = sanitizeHttpUrl(body.url);
    const rawAvatar = String(body.avatar || '').trim();
    const avatar = rawAvatar ? sanitizeHttpUrl(rawAvatar) : '';
    const description = String(body.description || '').trim().slice(0, 140);

    if (!name || !url) {
      return Response.json({ error: '请填写站点名称与以 http(s):// 开头的有效网址' }, { status: 400 });
    }
    if (rawAvatar && !avatar) {
      return Response.json({ error: '头像地址需以 http(s):// 开头' }, { status: 400 });
    }

    if (!checkActionRateLimit(`friend:${ip}`, 30_000)) {
      return Response.json({ error: '提交过于频繁，请稍后再试' }, { status: 429 });
    }

    db.prepare(
      'INSERT INTO friends (name, url, avatar, description, approved, created_at) VALUES (?, ?, ?, ?, 0, ?)'
    ).run(name, url, avatar, description, nowFormatted().slice(0, 10));

    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return Response.json({ error: err.message }, { status: 413 });
    }
    return Response.json({ error: '提交失败' }, { status: 400 });
  }
};
