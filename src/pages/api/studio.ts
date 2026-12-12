import type { APIRoute } from 'astro';
import { completeSetup } from '../../lib/database/setup';
import {
  DEFAULT_SETTINGS,
  checkLoginRateLimit,
  clearLoginFailures,
  createAdminSession,
  db,
  destroyAdminSession,
  extractClientIp,
  hashPostPasscode,
  isEnvManagedPassword,
  isValidAdminSession,
  needsSetup,
  recordLoginFailure,
  SESSION_COOKIE,
  setCustomAdminPassword,
  updateSettings,
  verifyAdminPassword,
} from '../../lib/database';
import { nowFormatted } from '../../lib/time';
import { renderMarkdown } from '../../lib/markdown';
import {
  sanitizeHexColor,
  sanitizeHttpUrl,
  sanitizeMailtoOrHttp,
  sanitizeSiteUrlOrPath,
} from '../../lib/validation';
import { isRequestSecure, PayloadTooLargeError, readBoundedJson } from '../../lib/http';

const ALLOWED_SETTING_KEYS = new Set([
  'owner_name',
  'owner_alias',
  'brand_title',
  'site_url',
  'hero_greeting',
  'hero_verb_1',
  'hero_italic',
  'hero_verb_2',
  'hero_badge',
  'hero_subtitle',
  'hero_quote',
  'avatar_url',
  'accent_color',
  'status_emoji',
  'status_text',
  'social_github',
  'social_x',
  'social_email',
  'social_music',
  'social_bilibili',
  'social_telegram',
  'icp_beian',
  'gongan_beian',
  'enable_comments',
  'enable_reactions',
  'enable_friend_apply',
  'enable_visit_logging',
  'enable_visitor_stats',
  'enable_sponsor',
  'sponsor_title',
  'sponsor_desc',
  'sponsor_wechat_qr',
  'sponsor_alipay_qr',
  'enable_ai_assistant',
  'enable_ambient_sound',
  'scene_style',
  'ai_base_url',
  'ai_api_key',
  'ai_model',
  'about_markdown',
]);

const BOOLEAN_SETTING_KEYS = new Set([
  'enable_comments',
  'enable_reactions',
  'enable_friend_apply',
  'enable_visit_logging',
  'enable_visitor_stats',
  'enable_sponsor',
  'enable_ai_assistant',
  'enable_ambient_sound',
]);

const HTTP_SOCIAL_KEYS = new Set([
  'site_url',
  'ai_base_url',
  'social_github',
  'social_x',
  'social_music',
  'social_bilibili',
  'social_telegram',
]);

export const POST: APIRoute = async ({ request, cookies, clientAddress, url }) => {
  try {
    const body = await readBoundedJson<Record<string, any>>(request, 512 * 1024);
    const action = String(body.action || '');
    const ip = extractClientIp(request, clientAddress);
    const signIn = (session: string) => {
      cookies.set(SESSION_COOKIE, session, {
        path: '/',
        httpOnly: true,
        secure: isRequestSecure(request, url),
        sameSite: 'strict',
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
      const token = cookies.get(SESSION_COOKIE)?.value;
      destroyAdminSession(token);
      cookies.delete(SESSION_COOKIE, { path: '/' });
      return Response.json({ ok: true });
    }

    // Require valid admin session for all mutation actions below
    const token = cookies.get(SESSION_COOKIE)?.value;
    if (!token || !isValidAdminSession(token)) {
      return Response.json({ error: '未登录或会话已过期，请重新验证口令' }, { status: 401 });
    }

    if (action === 'complete_setup') {
      const result = await completeSetup(body, token);
      if ('error' in result) return Response.json({ error: result.error }, {status: result.status});
      return signIn(result.session);
    }

    if (needsSetup()) {
      return Response.json({error: '请先完成站点安装。'}, {status: 409});
    }

    if (action === 'save_settings') {
      const raw = (body.settings || {}) as Record<string, string>;
      const filtered: Record<string, string> = {};
      for (const [k, v] of Object.entries(raw)) {
        if (!ALLOWED_SETTING_KEYS.has(k) || typeof v !== 'string') continue;
        if (BOOLEAN_SETTING_KEYS.has(k)) {
          filtered[k] = v === '0' ? '0' : '1';
        } else if (k === 'scene_style') {
          filtered[k] = v === 'washi' ? 'washi' : 'sky';
        } else if (k === 'accent_color') {
          filtered[k] = sanitizeHexColor(v);
        } else if (k === 'social_email') {
          filtered[k] = v.trim() ? sanitizeMailtoOrHttp(v) : '';
        } else if (HTTP_SOCIAL_KEYS.has(k)) {
          filtered[k] = v.trim() ? sanitizeHttpUrl(v) : '';
        } else if (k === 'sponsor_wechat_qr' || k === 'sponsor_alipay_qr') {
          filtered[k] = v.trim() ? sanitizeSiteUrlOrPath(v.trim()) : '';
        } else if (k === 'avatar_url') {
          const trimmed = v.trim();
          if (trimmed.startsWith('data:image/svg+xml;utf8,')) {
            filtered[k] = trimmed.slice(0, 4096);
          } else {
            filtered[k] = trimmed ? sanitizeSiteUrlOrPath(trimmed) : '';
          }
        } else if (k === 'ai_api_key') {
          const trimmedKey = v.trim();
          if (trimmedKey === '__KEEP__') continue;
          filtered[k] = trimmedKey === '__CLEAR__' ? '' : trimmedKey.slice(0, 260);
        } else {
          filtered[k] = v.slice(0, k === 'about_markdown' ? 50_000 : 500);
        }
      }
      updateSettings(filtered);
      return Response.json({ ok: true });
    }

    if (action === 'preview_markdown') {
      const md = String(body.content || '').slice(0, 120_000);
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
      if (newPw.length < 8 || newPw.length > 200) {
        return Response.json({ error: '新口令长度需在 8 到 200 位字符之间' }, { status: 400 });
      }
      await setCustomAdminPassword(newPw);
      return signIn(createAdminSession());
    }

    if (action === 'save_post') {
      const id = body.id ? Number(body.id) : 0;
      const title = String(body.title || '')
        .trim()
        .slice(0, 180);
      const rawSlug = String(body.slug || '').trim();
      const cleanedSlug = (rawSlug || `post-${Date.now()}`)
        .toLowerCase()
        .replace(/[^a-z0-9\u4e00-\u9fa5-_]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 100);
      const slug = cleanedSlug || `post-${Date.now()}`;
      const summary = (String(body.summary || '').trim() || title).slice(0, 400);
      const category = String(body.category || '技术思考')
        .trim()
        .slice(0, 40);
      const tags = String(body.tags || '')
        .trim()
        .slice(0, 160);
      const content = String(body.content || '').trim();
      const aiSummary = String(body.ai_summary || '')
        .trim()
        .slice(0, 1200);
      const rawPass = String(body.access_password || '').trim();
      const clearPass = Boolean(body.clear_password);
      const pinned = body.pinned ? 1 : 0;
      const draft = body.draft ? 1 : 0;

      if (!title || !content) {
        return Response.json({ error: '文稿标题与正文不能为空' }, { status: 400 });
      }

      let nextAccessPassword = '';
      if (!clearPass) {
        if (rawPass) {
          nextAccessPassword = hashPostPasscode(rawPass);
        } else if (id > 0) {
          const existing = db.prepare('SELECT access_password FROM posts WHERE id = ?').get(id) as
            { access_password: string } | undefined;
          nextAccessPassword = existing?.access_password || '';
        }
      }

      const now = nowFormatted();
      try {
        if (id > 0) {
          db.prepare(
            `UPDATE posts SET slug=?, title=?, summary=?, category=?, tags=?, content=?, ai_summary=?, access_password=?, pinned=?, draft=?, updated_at=? WHERE id=?`
          ).run(
            slug,
            title,
            summary,
            category,
            tags,
            content,
            aiSummary,
            nextAccessPassword,
            pinned,
            draft,
            now,
            id
          );
        } else {
          db.prepare(
            `INSERT INTO posts (slug, title, summary, category, tags, content, ai_summary, access_password, pinned, draft, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            slug,
            title,
            summary,
            category,
            tags,
            content,
            aiSummary,
            nextAccessPassword,
            pinned,
            draft,
            now,
            now
          );
        }
      } catch (err) {
        if (String(err).includes('UNIQUE')) {
          return Response.json({ error: `URL 别名 "${slug}" 已存在，请更换其他别名` }, { status: 409 });
        }
        throw err;
      }
      return Response.json({ ok: true, slug });
    }

    if (action === 'toggle_post_draft') {
      const id = Number(body.id);
      const draft = body.draft ? 1 : 0;
      db.prepare('UPDATE posts SET draft = ?, updated_at = ? WHERE id = ?').run(draft, nowFormatted(), id);
      return Response.json({ ok: true });
    }

    if (action === 'delete_post') {
      const id = Number(body.id);
      db.prepare('DELETE FROM posts WHERE id = ?').run(id);
      return Response.json({ ok: true });
    }

    if (action === 'save_note') {
      const kind = body.kind === 'thinking' ? 'thinking' : 'note';
      const title = String(body.title || '')
        .trim()
        .slice(0, 120);
      const mood = String(body.mood || '')
        .trim()
        .slice(0, 32);
      const weather = String(body.weather || '')
        .trim()
        .slice(0, 32);
      const location = String(body.location || '')
        .trim()
        .slice(0, 48);
      const content = String(body.content || '').trim();
      const isPrivate = body.is_private ? 1 : 0;
      if (!content) {
        return Response.json({ error: '手记内容不能为空' }, { status: 400 });
      }
      db.prepare(
        `INSERT INTO notes (kind, title, mood, weather, location, content, is_private, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(kind, title, mood, weather, location, content, isPrivate, nowFormatted());
      return Response.json({ ok: true });
    }

    if (action === 'delete_note') {
      const id = Number(body.id);
      db.prepare('DELETE FROM notes WHERE id = ?').run(id);
      return Response.json({ ok: true });
    }

    if (action === 'save_project') {
      const name = String(body.name || '')
        .trim()
        .slice(0, 80);
      const tagline = String(body.tagline || '')
        .trim()
        .slice(0, 180);
      const description = String(body.description || '')
        .trim()
        .slice(0, 1000);
      const status = ['running', 'experiment', 'shipped'].includes(body.status) ? body.status : 'running';
      const techStack = String(body.tech_stack || '')
        .trim()
        .slice(0, 180);
      const demoUrl = sanitizeSiteUrlOrPath(body.demo_url);
      const repoUrl = sanitizeHttpUrl(body.repo_url);
      const sortOrder = Number(body.sort_order || 0) || 0;

      if (!name || !tagline) {
        return Response.json({ error: '项目名称与一句话简介不能为空' }, { status: 400 });
      }
      db.prepare(
        `INSERT INTO projects (name, tagline, description, status, tech_stack, demo_url, repo_url, featured, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      ).run(
        name,
        tagline,
        description,
        status,
        techStack,
        demoUrl,
        repoUrl,
        sortOrder,
        nowFormatted().slice(0, 10)
      );
      return Response.json({ ok: true });
    }

    if (action === 'delete_project') {
      const id = Number(body.id);
      db.prepare('DELETE FROM projects WHERE id = ?').run(id);
      return Response.json({ ok: true });
    }

    if (action === 'save_timeline') {
      const dateLabel = String(body.date_label || '')
        .trim()
        .slice(0, 32);
      const title = String(body.title || '')
        .trim()
        .slice(0, 120);
      const description = String(body.description || '')
        .trim()
        .slice(0, 600);
      const tag = String(body.tag || '纪事')
        .trim()
        .slice(0, 24);
      if (!dateLabel || !title) {
        return Response.json({ error: '时间标签与标题不能为空' }, { status: 400 });
      }
      db.prepare(
        `INSERT INTO timeline (date_label, title, description, tag, created_at) VALUES (?, ?, ?, ?, ?)`
      ).run(dateLabel, title, description, tag, nowFormatted().slice(0, 10));
      return Response.json({ ok: true });
    }

    if (action === 'delete_timeline') {
      const id = Number(body.id);
      db.prepare('DELETE FROM timeline WHERE id = ?').run(id);
      return Response.json({ ok: true });
    }

    if (action === 'delete_comment') {
      const id = Number(body.id);
      db.prepare('DELETE FROM comments WHERE id = ? OR parent_id = ?').run(id, id);
      return Response.json({ ok: true });
    }

    if (action === 'reply_comment') {
      const parentId = Number(body.parent_id);
      const targetKey = String(body.target_key || '').trim();
      const content = String(body.content || '')
        .trim()
        .slice(0, 800);
      if (!parentId || !targetKey || !content) {
        return Response.json({ error: '回复内容不能为空' }, { status: 400 });
      }
      const parentExists = db
        .prepare('SELECT 1 FROM comments WHERE id = ? AND target_key = ?')
        .get(parentId, targetKey);
      if (!parentExists) {
        return Response.json({ error: '原评论不存在' }, { status: 404 });
      }
      const ownerRow = db.prepare("SELECT value FROM site_settings WHERE key = 'owner_name'").get() as
        { value: string } | undefined;
      const author = ownerRow?.value || DEFAULT_SETTINGS.owner_name;
      db.prepare(
        `INSERT INTO comments (target_key, author, email, website, content, is_owner, parent_id, likes, created_at)
         VALUES (?, ?, '', '/', ?, 1, ?, 0, ?)`
      ).run(targetKey, author, content, parentId, nowFormatted());
      return Response.json({ ok: true });
    }

    if (action === 'save_friend') {
      const name = String(body.name || '')
        .trim()
        .slice(0, 48);
      const urlStr = sanitizeHttpUrl(body.url);
      const avatar = body.avatar ? sanitizeSiteUrlOrPath(body.avatar) : '';
      const description = String(body.description || '')
        .trim()
        .slice(0, 180);
      if (!name || !urlStr) {
        return Response.json({ error: '友链名称与有效的 http(s):// 网址不能为空' }, { status: 400 });
      }
      db.prepare(
        'INSERT INTO friends (name, url, avatar, description, approved, created_at) VALUES (?, ?, ?, ?, 1, ?)'
      ).run(name, urlStr, avatar, description, nowFormatted().slice(0, 10));
      return Response.json({ ok: true });
    }

    if (action === 'approve_friend') {
      const id = Number(body.id);
      db.prepare('UPDATE friends SET approved = 1 WHERE id = ?').run(id);
      return Response.json({ ok: true });
    }

    if (action === 'delete_friend') {
      const id = Number(body.id);
      db.prepare('DELETE FROM friends WHERE id = ?').run(id);
      return Response.json({ ok: true });
    }

    if (action === 'save_curation') {
      const kind = ['book', 'screen', 'music', 'gear'].includes(body.kind) ? body.kind : 'book';
      const title = String(body.title || '')
        .trim()
        .slice(0, 120);
      const creator = String(body.creator || '')
        .trim()
        .slice(0, 80);
      const status = String(body.status || '已阅')
        .trim()
        .slice(0, 24);
      const rating = Math.min(5, Math.max(1, Number(body.rating || 5) || 5));
      const comment = String(body.comment || '')
        .trim()
        .slice(0, 1000);
      const link = body.link ? sanitizeSiteUrlOrPath(body.link) : '';
      const coverUrl = body.cover_url ? sanitizeSiteUrlOrPath(body.cover_url) : '';
      if (!title) {
        return Response.json({ error: '条目标题不能为空' }, { status: 400 });
      }
      db.prepare(
        `INSERT INTO curations (kind, title, creator, status, rating, comment, link, cover_url, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(kind, title, creator, status, rating, comment, link, coverUrl, nowFormatted().slice(0, 10));
      return Response.json({ ok: true });
    }

    if (action === 'delete_curation') {
      const id = Number(body.id);
      db.prepare('DELETE FROM curations WHERE id = ?').run(id);
      return Response.json({ ok: true });
    }

    if (action === 'clear_visit_logs') {
      db.prepare('DELETE FROM visit_logs').run();
      return Response.json({ ok: true });
    }

    return Response.json({ error: '未知操作' }, { status: 400 });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return Response.json({ error: err.message }, { status: 413 });
    }
    return Response.json({ error: '服务端处理失败' }, { status: 500 });
  }
};
