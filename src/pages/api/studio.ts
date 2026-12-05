import type { APIRoute } from 'astro';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  createAdminSession,
  db,
  destroyAdminSession,
  isValidAdminSession,
  nowFormatted,
  recordLoginFailure,
  SESSION_COOKIE,
  setCustomAdminPassword,
  updateSettings,
  verifyAdminPassword,
} from '../../lib/db';

const ALLOWED_SETTING_KEYS = new Set([
  'owner_name',
  'brand_title',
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
  'about_markdown',
]);

export const POST: APIRoute = async ({ request, cookies, clientAddress, url }) => {
  try {
    const body = await request.json();
    const action = String(body.action || '');
    const forwarded = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for');
    const ip = (forwarded ? forwarded.split(',')[0].trim() : clientAddress) || 'local';
    const isHttps = url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';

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
      if (!verifyAdminPassword(pw)) {
        // Anti-brute-force delay
        await new Promise((r) => setTimeout(r, 350));
        const failInfo = recordLoginFailure(ip);
        const msg = failInfo.locked
          ? '连续输错 5 次，已触发安全锁定 15 分钟'
          : `口令不正确（还可尝试 ${failInfo.remaining} 次）`;
        return Response.json({ error: msg }, { status: 401 });
      }

      clearLoginFailures(ip);
      const token = createAdminSession();
      cookies.set(SESSION_COOKIE, token, {
        path: '/',
        httpOnly: true,
        secure: isHttps,
        sameSite: 'strict',
        maxAge: 60 * 60 * 24 * 14,
      });
      return Response.json({ ok: true });
    }

    if (action === 'logout') {
      const token = cookies.get(SESSION_COOKIE)?.value;
      destroyAdminSession(token);
      cookies.delete(SESSION_COOKIE, { path: '/' });
      return Response.json({ ok: true });
    }

    // Require valid admin session for all mutation actions below
    const token = cookies.get(SESSION_COOKIE)?.value;
    if (!isValidAdminSession(token)) {
      return Response.json({ error: '未登录或会话已过期，请重新验证口令' }, { status: 401 });
    }

    if (action === 'save_settings') {
      const raw = (body.settings || {}) as Record<string, string>;
      const filtered: Record<string, string> = {};
      for (const [k, v] of Object.entries(raw)) {
        if (ALLOWED_SETTING_KEYS.has(k) && typeof v === 'string') {
          filtered[k] = v;
        }
      }
      updateSettings(filtered);
      return Response.json({ ok: true });
    }

    if (action === 'change_password') {
      const currentPw = String(body.current_password || '');
      const newPw = String(body.new_password || '');
      if (!verifyAdminPassword(currentPw)) {
        return Response.json({ error: '当前口令验证未通过' }, { status: 401 });
      }
      if (newPw.length < 8) {
        return Response.json({ error: '新口令长度至少需要 8 位字符' }, { status: 400 });
      }
      setCustomAdminPassword(newPw);
      const freshToken = createAdminSession();
      cookies.set(SESSION_COOKIE, freshToken, {
        path: '/',
        httpOnly: true,
        secure: isHttps,
        sameSite: 'strict',
        maxAge: 60 * 60 * 24 * 14,
      });
      return Response.json({ ok: true });
    }

    if (action === 'save_post') {
      const id = body.id ? Number(body.id) : 0;
      const title = String(body.title || '').trim();
      const rawSlug = String(body.slug || '').trim();
      const slug = (rawSlug || `post-${Date.now()}`)
        .toLowerCase()
        .replace(/[^a-z0-9\u4e00-\u9fa5-_]/g, '-')
        .replace(/-+/g, '-');
      const summary = String(body.summary || '').trim() || title;
      const category = String(body.category || '技术思考').trim();
      const tags = String(body.tags || '').trim();
      const content = String(body.content || '').trim();
      const pinned = body.pinned ? 1 : 0;

      if (!title || !content) {
        return Response.json({ error: '文稿标题与正文不能为空' }, { status: 400 });
      }

      const now = nowFormatted();
      if (id > 0) {
        db.prepare(
          `UPDATE posts SET slug=?, title=?, summary=?, category=?, tags=?, content=?, pinned=?, updated_at=? WHERE id=?`
        ).run(slug, title, summary, category, tags, content, pinned, now, id);
      } else {
        db.prepare(
          `INSERT INTO posts (slug, title, summary, category, tags, content, pinned, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(slug, title, summary, category, tags, content, pinned, now, now);
      }
      return Response.json({ ok: true, slug });
    }

    if (action === 'delete_post') {
      const id = Number(body.id);
      db.prepare('DELETE FROM posts WHERE id = ?').run(id);
      return Response.json({ ok: true });
    }

    if (action === 'save_note') {
      const kind = body.kind === 'thinking' ? 'thinking' : 'note';
      const title = String(body.title || '').trim();
      const mood = String(body.mood || '').trim();
      const weather = String(body.weather || '').trim();
      const location = String(body.location || '').trim();
      const content = String(body.content || '').trim();
      if (!content) {
        return Response.json({ error: '手记内容不能为空' }, { status: 400 });
      }
      db.prepare(
        `INSERT INTO notes (kind, title, mood, weather, location, content, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(kind, title, mood, weather, location, content, nowFormatted());
      return Response.json({ ok: true });
    }

    if (action === 'delete_note') {
      const id = Number(body.id);
      db.prepare('DELETE FROM notes WHERE id = ?').run(id);
      return Response.json({ ok: true });
    }

    if (action === 'save_project') {
      const name = String(body.name || '').trim();
      const tagline = String(body.tagline || '').trim();
      const description = String(body.description || '').trim();
      const status = ['running', 'experiment', 'shipped'].includes(body.status) ? body.status : 'running';
      const techStack = String(body.tech_stack || '').trim();
      const demoUrl = String(body.demo_url || '').trim();
      const repoUrl = String(body.repo_url || '').trim();
      const sortOrder = Number(body.sort_order || 0);

      if (!name || !tagline) {
        return Response.json({ error: '项目名称与一句话简介不能为空' }, { status: 400 });
      }
      db.prepare(
        `INSERT INTO projects (name, tagline, description, status, tech_stack, demo_url, repo_url, featured, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      ).run(name, tagline, description, status, techStack, demoUrl, repoUrl, sortOrder, nowFormatted().slice(0, 10));
      return Response.json({ ok: true });
    }

    if (action === 'delete_project') {
      const id = Number(body.id);
      db.prepare('DELETE FROM projects WHERE id = ?').run(id);
      return Response.json({ ok: true });
    }

    if (action === 'save_timeline') {
      const dateLabel = String(body.date_label || '').trim();
      const title = String(body.title || '').trim();
      const description = String(body.description || '').trim();
      const tag = String(body.tag || '纪事').trim();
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
      const content = String(body.content || '').trim();
      if (!parentId || !targetKey || !content) {
        return Response.json({ error: '回复内容不能为空' }, { status: 400 });
      }
      const ownerRow = db
        .prepare("SELECT value FROM site_settings WHERE key = 'owner_name'")
        .get() as { value: string } | undefined;
      const author = ownerRow?.value || 'Loong';
      db.prepare(
        `INSERT INTO comments (target_key, author, email, website, content, is_owner, parent_id, likes, created_at)
         VALUES (?, ?, '', '/', ?, 1, ?, 0, ?)`
      ).run(targetKey, author, content, parentId, nowFormatted());
      return Response.json({ ok: true });
    }

    if (action === 'save_friend') {
      const name = String(body.name || '').trim();
      const urlStr = String(body.url || '').trim();
      const avatar = String(body.avatar || '').trim();
      const description = String(body.description || '').trim();
      if (!name || !urlStr) {
        return Response.json({ error: '友链名称与网址不能为空' }, { status: 400 });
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
      const title = String(body.title || '').trim();
      const creator = String(body.creator || '').trim();
      const status = String(body.status || '已阅').trim();
      const rating = Math.min(5, Math.max(1, Number(body.rating || 5)));
      const comment = String(body.comment || '').trim();
      const link = String(body.link || '').trim();
      const coverUrl = String(body.cover_url || '').trim();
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
  } catch {
    return Response.json({ error: '服务端处理失败' }, { status: 500 });
  }
};
