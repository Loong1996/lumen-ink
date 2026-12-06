import type { APIRoute } from 'astro';
import {
  checkActionRateLimit,
  createPostUnlockCookieValue,
  db,
  extractClientIp,
  verifyPostPasscode,
} from '../../lib/db';
import { isRequestSecure, PayloadTooLargeError, readBoundedJson } from '../../lib/http';

export const POST: APIRoute = async ({ request, cookies, clientAddress, url }) => {
  try {
    const ip = extractClientIp(request, clientAddress);
    const body = await readBoundedJson<{ post_id?: number; password?: string }>(request, 8 * 1024);
    const postId = Number(body.post_id);
    const password = String(body.password || '').trim();

    if (!Number.isInteger(postId) || postId <= 0 || !password) {
      return Response.json({ error: '请输入访问暗语' }, { status: 400 });
    }

    if (!checkActionRateLimit(`post_unlock:${ip}:${postId}`, 1500)) {
      return Response.json({ error: '尝试过快，请稍候再试' }, { status: 429 });
    }

    const row = db
      .prepare('SELECT id, access_password FROM posts WHERE id = ? AND draft = 0')
      .get(postId) as { id: number; access_password: string } | undefined;

    if (!row || !row.access_password) {
      return Response.json({ error: '文稿无需解锁或不存在' }, { status: 404 });
    }

    if (!verifyPostPasscode(password, row.access_password)) {
      await new Promise((r) => setTimeout(r, 250));
      return Response.json({ error: '访问暗语不正确，请核对后再试' }, { status: 401 });
    }

    const cookieVal = createPostUnlockCookieValue(row.id, row.access_password);
    cookies.set(`lumen_unlock_${row.id}`, cookieVal, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: isRequestSecure(request, url),
      maxAge: 60 * 60 * 24 * 7,
    });

    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return Response.json({ error: err.message }, { status: 413 });
    }
    return Response.json({ error: '解锁请求失败' }, { status: 400 });
  }
};
