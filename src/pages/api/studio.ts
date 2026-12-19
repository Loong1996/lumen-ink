import type { APIRoute } from 'astro';
import { PlacementError, mutatePlacement } from '../../lib/database/placements';
import { closeRequest, logEvent } from '../../lib/database/operations';
import { saveSiteSettings, settingNames } from '../../lib/database/studio-settings';
import { completeSetup } from '../../lib/database/setup';
import {
  AiKeyError,
  checkLoginRateLimit,
  clearLoginFailures,
  createAdminSession,
  db,
  destroyAdminSession,
  extractClientIp,
  isEnvManagedPassword,
  isValidAdminSession,
  needsSetup,
  recordLoginFailure,
  SESSION_COOKIE,
  STUDIO_VIEW_COOKIE,
  setCustomAdminPassword,
  verifyAdminPassword,
} from '../../lib/database';
import { mutatePost } from '../../lib/database/studio-posts';
import { moderateComment } from '../../lib/database/studio-comments';
import { mutateEntry } from '../../lib/database/studio-entries';
import { isEntryKind } from '../../lib/studio/content';
import { renderMarkdown } from '../../lib/markdown';
import { isRequestSecure, PayloadTooLargeError, readBoundedJson } from '../../lib/http';

export const POST: APIRoute = async ({ request, cookies, clientAddress, url }) => {
  try {
    const body = await readBoundedJson<Record<string, unknown>>(request, 512 * 1024);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return Response.json({ error: '请求内容无效。' }, { status: 400 });
    }
    const action = String(body.action || '');
    const ip = extractClientIp(request, clientAddress);
    const token = cookies.get(SESSION_COOKIE)?.value;
    const signedIn = isValidAdminSession(token);
    const execute = async (): Promise<Response> => {
      const signIn = (session: string) => {
        cookies.set(SESSION_COOKIE, session, {
          path: '/',
          httpOnly: true,
          secure: isRequestSecure(request, url),
          sameSite: 'strict',
          maxAge: 60 * 60 * 24 * 14,
        });
        cookies.set(STUDIO_VIEW_COOKIE, '1', {
          path: '/',
          httpOnly: true,
          sameSite: 'lax',
          secure: isRequestSecure(request, url),
          maxAge: 60 * 60 * 24 * 14,
        });
        return Response.json({ ok: true });
      };

      if (action === 'login') {
        const limit = checkLoginRateLimit(ip);
        if (!limit.allowed) {
          const mins = Math.ceil(limit.retryAfterSec / 60);
          return Response.json(
            { error: `尝试过于频繁，当前 IP 已保护性锁定，请 ${mins} 分钟后再试` },
            { status: 429 }
          );
        }

        const pw = String(body.password || '');
        if (!(await verifyAdminPassword(pw))) {
          await new Promise((r) => setTimeout(r, 350));
          const failInfo = recordLoginFailure(ip);
          const msg = failInfo.locked
            ? '连续输错 5 次，已触发安全锁定 15 分钟'
            : `口令不正确（还可尝试 ${failInfo.remaining} 次）`;
          return Response.json({ error: msg }, { status: 401 });
        }

        clearLoginFailures(ip);
        return signIn(createAdminSession());
      }

      if (action === 'logout') {
        destroyAdminSession(token);
        cookies.delete(SESSION_COOKIE, { path: '/' });
        cookies.delete(STUDIO_VIEW_COOKIE, { path: '/' });
        return Response.json({ ok: true });
      }

      // Require valid admin session for all mutation actions below
      if (!token || !signedIn) {
        return Response.json({ error: '未登录或会话已过期，请重新验证口令' }, { status: 401 });
      }

      if (action === 'complete_setup') {
        const result = await completeSetup(body, token);
        if ('error' in result) return Response.json({ error: result.error }, { status: result.status });
        return signIn(result.session);
      }

      if (needsSetup()) {
        return Response.json({ error: '请先完成站点安装。' }, { status: 409 });
      }

      if (['save_placement', 'pause_placement', 'delete_placement'].includes(action)) {
        if (
          action === 'save_placement' &&
          body.kind === 'snippet' &&
          body.enabled === true &&
          body.format !== 'html'
        ) {
          if (!checkLoginRateLimit(ip).allowed)
            return Response.json({ error: '口令验证次数过多，请稍后再试。' }, { status: 429 });
          if (typeof body.password !== 'string' || !(await verifyAdminPassword(body.password))) {
            recordLoginFailure(ip);
            return Response.json({ error: '运行原始代码需要验证当前管理口令。' }, { status: 403 });
          }
          if (!isValidAdminSession(token)) return Response.json({ error: '请重新登录。' }, { status: 401 });
          clearLoginFailures(ip);
        }
        return mutatePlacement(action, body);
      }
      if (action === 'close_request') return closeRequest(body);

      if (action === 'save_settings') return saveSiteSettings(body.settings);

      if (action === 'preview_markdown') {
        const md = String(body.content || '');
        return Response.json({ ok: true, html: renderMarkdown(md) });
      }

      if (action === 'change_password') {
        if (isEnvManagedPassword()) {
          return Response.json(
            { error: '当前管理口令由环境变量 ADMIN_PASSWORD 托管，请直接修改环境变量并重启服务' },
            { status: 400 }
          );
        }
        const currentPw = String(body.current_password || '');
        const newPw = String(body.new_password || '');
        if (!(await verifyAdminPassword(currentPw))) {
          return Response.json({ error: '当前口令验证未通过' }, { status: 401 });
        }
        if (newPw === currentPw) {
          return Response.json({ error: '新口令需要与当前口令不同。' }, { status: 400 });
        }
        if (newPw.trim().length < 8 || newPw.length > 200) {
          return Response.json({ error: '新口令长度需在 8 到 200 位字符之间' }, { status: 400 });
        }
        await setCustomAdminPassword(newPw);
        return signIn(createAdminSession());
      }

      if (action === 'save_post' || action === 'toggle_post_draft' || action === 'delete_post') {
        return mutatePost(action, body);
      }
      if (
        ['reply_comment', 'delete_comment', 'approve_comment', 'withdraw_comment', 'reject_comment'].includes(
          action
        )
      ) {
        return moderateComment(action, body);
      }
      if (action === 'approve_friend' || action === 'unapprove_friend') {
        return mutateEntry('friend', action, body);
      }
      const kind = /^(?:save|delete)_([a-z]+)$/.exec(action)?.[1];
      if (kind && isEntryKind(kind)) return mutateEntry(kind, action, body);

      if (action === 'clear_visitors') {
        db.exec('DELETE FROM visit_logs; DELETE FROM visitors;');
        return Response.json({ ok: true });
      }
      if (action === 'clear_visit_logs') {
        db.prepare('DELETE FROM visit_logs').run();
        return Response.json({ ok: true });
      }

      return Response.json({ error: '未知操作' }, { status: 400 });
    };
    const response = await execute();
    if (
      action !== 'preview_markdown' &&
      (signedIn || action === 'login') &&
      (response.ok || ['login', 'change_password', 'save_placement'].includes(action)) &&
      response.status !== 429
    ) {
      const ref = Number(body.id || body.parent_id);
      const key = Number.isSafeInteger(ref) && ref > 0 ? '#' + ref : '';
      const detail = action === 'save_settings' && response.ok ? settingNames(body.settings as object) : key;
      logEvent(action, ip, response.status, detail);
    }
    return response;
  } catch (err) {
    if (err instanceof PlacementError) return Response.json({ error: err.message }, { status: 400 });
    if (err instanceof AiKeyError || err instanceof SyntaxError) {
      return Response.json(
        { error: err instanceof AiKeyError ? err.message : '请求内容无效。' },
        { status: 400 }
      );
    }
    if (err instanceof PayloadTooLargeError) {
      return Response.json({ error: err.message }, { status: 413 });
    }
    return Response.json({ error: '服务端处理失败' }, { status: 500 });
  }
};
