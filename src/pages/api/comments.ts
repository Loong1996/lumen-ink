import type { APIRoute } from 'astro';
import { checkActionRateLimit, db, extractClientIp, getSettings, isValidAdminSession, isValidTargetKey, SESSION_COOKIE } from '../../lib/database';
import { nowFormatted } from '../../lib/time';
import { sanitizeHttpUrl } from '../../lib/validation';
import { PayloadTooLargeError, readBoundedJson } from '../../lib/http';

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  try {
    const token = cookies.get(SESSION_COOKIE)?.value;
    const isOwner = isValidAdminSession(token) ? 1 : 0;
    const ip = extractClientIp(request, clientAddress);

    const body = await readBoundedJson<Record<string, unknown>>(request, 32 * 1024);
    const targetKey = String(body.target_key || '').trim();
    const content = String(body.content || '').trim();
    const email = String(body.email || '').trim().slice(0, 80);
    const rawWebsite = String(body.website || '').trim();
    const parentIdRaw =
      body.parent_id !== undefined && body.parent_id !== null && body.parent_id !== ''
        ? Number(body.parent_id)
        : null;

    if (!isValidTargetKey(targetKey, 'comment')) {
      return Response.json({ error: '评论归属目标无效' }, { status: 400 });
    }

    let website = '';
    if (rawWebsite) {
      if (isOwner && rawWebsite === '/') {
        website = '/';
      } else {
        website = sanitizeHttpUrl(rawWebsite);
        if (!website) {
          return Response.json(
            { error: '个人站点请填写以 http:// 或 https:// 开头的有效网址' },
            { status: 400 }
          );
        }
      }
    }

    const settings = getSettings();
    if (!isOwner && settings.enable_comments === '0') {
      return Response.json({ error: '当前站点已关闭评论与留言功能' }, { status: 403 });
    }
    const author =
      isOwner && !String(body.author || '').trim()
        ? settings.owner_name
        : String(body.author || '').trim().slice(0, 32);

    if (!author || !content) {
      return Response.json({ error: '请填写你的称呼与留言内容' }, { status: 400 });
    }

    if (content.length > 800) {
      return Response.json({ error: '内容请精简至 800 字以内' }, { status: 400 });
    }

    if (parentIdRaw !== null) {
      if (!Number.isInteger(parentIdRaw) || parentIdRaw <= 0) {
        return Response.json({ error: '回复目标无效' }, { status: 400 });
      }
      const parentRow = db
        .prepare('SELECT 1 FROM comments WHERE id = ? AND target_key = ? AND parent_id IS NULL')
        .get(parentIdRaw, targetKey);
      if (!parentRow) {
        return Response.json({ error: '回复的原评论不存在' }, { status: 400 });
      }
    }

    if (!isOwner && !checkActionRateLimit(`comment:${ip}`, 10_000)) {
      return Response.json({ error: '发言过快，请歇息片刻再投递' }, { status: 429 });
    }

    db.prepare(
      `INSERT INTO comments (target_key, author, email, website, content, is_owner, parent_id, likes, ip, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    ).run(targetKey, author, email, website, content, isOwner, parentIdRaw, ip, nowFormatted());

    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return Response.json({ error: err.message }, { status: 413 });
    }
    return Response.json({ error: '提交失败' }, { status: 400 });
  }
};
