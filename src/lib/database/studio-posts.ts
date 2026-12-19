import { db } from './connection';
import { hashPostPasscode } from './passcodes';
import { nowFormatted } from '../time';
import type { PostRow } from './studio';

type Input = Record<string, unknown>;
const error = (message: string, status = 400) => Response.json({ error: message }, { status });
const flag = (value: unknown) => Number(value === true || value === 'true' || value === '1' || value === 1);

function readPost(id: number) {
  return db.prepare('SELECT * FROM posts WHERE id = ?').get(id) as PostRow | undefined;
}

function result(id: number) {
  const { access_password, ...fields } = readPost(id)!;
  const post = { ...fields, has_password: Number(Boolean(access_password)) };
  return Response.json({ ok: true, id, slug: post.slug, revision: post.revision, post });
}

// The entire read/compare/write happens under a single SQLite write lock. Neither
// a changed slug nor a failed update should detach a discussion from its post.
export function mutatePost(action: string, body: Input): Response {
  db.exec('BEGIN IMMEDIATE');
  try {
    const response = write(action, body);
    db.exec(response.ok ? 'COMMIT' : 'ROLLBACK');
    return response;
  } catch (err) {
    db.exec('ROLLBACK');
    if (String(err).includes('UNIQUE constraint failed: posts.slug')) {
      return error('这个文稿别名已被使用，请换一个。', 409);
    }
    throw err;
  }
}

function write(action: string, body: Input) {
  const inserting = action === 'save_post' && (body.id === undefined || body.id === '' || body.id === null);
  const id = Number(body.id);
  if (!inserting && (!Number.isSafeInteger(id) || id < 1)) return error('请选择有效的文稿。');
  const current = inserting ? undefined : readPost(id);
  if (!inserting && !current) return error('这篇文稿已被删除，请将内容另存为新稿。', 404);
  if (current && body.revision !== undefined && Number(body.revision) !== current.revision) {
    return error('这篇文稿已在别处更新。请保留当前修改，刷新后核对最新版本。', 409);
  }
  const now = nowFormatted();
  if (action === 'delete_post' && current) {
    const key = 'post:' + current.slug;
    db.prepare(
      "DELETE FROM reactions WHERE target_key = ? OR target_key IN (SELECT 'comment:' || id FROM comments WHERE target_key = ?)"
    ).run(key, key);
    db.prepare('DELETE FROM comments WHERE target_key = ?').run(key);
    db.prepare('DELETE FROM posts WHERE id = ?').run(id);
    return Response.json({ ok: true, id });
  }
  if (action === 'toggle_post_draft') {
    if (body.draft === undefined) return error('请选择文稿的发布状态。');
    db.prepare('UPDATE posts SET draft = ?, updated_at = ?, revision = revision + 1 WHERE id = ?').run(
      flag(body.draft),
      now,
      id
    );
    return result(id);
  }

  const text = (key: string) => String(body[key] ?? '').trim();
  const title = text('title');
  const content = String(body.content ?? '');
  if (!title || !content.trim()) return error('文稿标题与正文不能为空。');
  if (title.length > 180) return error('标题最多 180 个字符。');
  const raw = text('slug') || current?.slug || '';
  const slug =
    raw
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100) || 'post-' + Date.now();
  const summary = text('summary') || title;
  const category = text('category') || '技术思考';
  const tags = text('tags');
  const digest = text('ai_summary');
  if (summary.length > 400 || category.length > 40 || tags.length > 160 || digest.length > 1200) {
    return error('摘要、分类、标签或导读超出长度限制，请缩短后保存。');
  }
  const pass = text('access_password');
  const access = flag(body.clear_password)
    ? ''
    : pass
      ? hashPostPasscode(pass)
      : current?.access_password || '';
  const pinned = flag(body.pinned ?? current?.pinned);
  const draft = flag(body.draft ?? current?.draft);
  const generated = flag(body.ai_generated ?? current?.ai_generated);
  const values = [
    slug,
    title,
    summary,
    category,
    tags,
    content,
    digest,
    access,
    pinned,
    draft,
    generated,
    now,
  ];
  if (current) {
    db.prepare(
      `UPDATE posts SET slug=?, title=?, summary=?, category=?, tags=?, content=?, ai_summary=?,
      access_password=?, pinned=?, draft=?, ai_generated=?,updated_at=?, revision=revision+1 WHERE id=?`
    ).run(...values, id);
    if (current.slug !== slug) {
      const keys = ['post:' + slug, 'post:' + current.slug];
      db.prepare('UPDATE comments SET target_key = ? WHERE target_key = ?').run(...keys);
      db.prepare('UPDATE reactions SET target_key = ? WHERE target_key = ?').run(...keys);
    }
    return result(id);
  }
  const saved = db
    .prepare(
      `INSERT INTO posts (slug, title, summary, category, tags, content, ai_summary,
    access_password, pinned, draft,ai_generated, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,?)`
    )
    .run(...values, now);
  return result(Number(saved.lastInsertRowid));
}
