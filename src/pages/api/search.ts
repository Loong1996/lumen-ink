import type { APIRoute } from 'astro';
import { db } from '../../lib/database';

export const GET: APIRoute = ({ url }) => {
  const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
  if (!q) {
    return Response.json({ items: [] });
  }

  const escaped = q.replace(/[\\%_]/g, '\\$&');
  const pattern = `%${escaped}%`;

  const posts = db
    .prepare(
      "SELECT slug, title, summary, access_password FROM posts WHERE draft = 0 AND (title LIKE ? ESCAPE '\\' OR (access_password = '' AND (summary LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\'))) ORDER BY id DESC LIMIT 6"
    )
    .all(pattern, pattern, pattern) as {
    slug: string;
    title: string;
    summary: string;
    access_password: string;
  }[];

  const notes = db
    .prepare(
      "SELECT id, title, content FROM notes WHERE is_private = 0 AND (title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\') ORDER BY id DESC LIMIT 4"
    )
    .all(pattern, pattern) as { id: number; title: string; content: string }[];

  const projects = db
    .prepare(
      "SELECT id, name, tagline, description FROM projects WHERE name LIKE ? ESCAPE '\\' OR tagline LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' ORDER BY id DESC LIMIT 4"
    )
    .all(pattern, pattern, pattern) as { id: number; name: string; tagline: string; description: string }[];

  const curations = db
    .prepare(
      "SELECT id, title, creator, comment FROM curations WHERE title LIKE ? ESCAPE '\\' OR creator LIKE ? ESCAPE '\\' OR comment LIKE ? ESCAPE '\\' ORDER BY id DESC LIMIT 4"
    )
    .all(pattern, pattern, pattern) as { id: number; title: string; creator: string; comment: string }[];

  const friends = db
    .prepare(
      "SELECT id, name, description, url FROM friends WHERE approved = 1 AND (name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\') ORDER BY id DESC LIMIT 3"
    )
    .all(pattern, pattern) as { id: number; name: string; description: string; url: string }[];

  const items = [
    ...posts.map((p) => ({
      type: p.access_password ? '🔒文稿' : '文稿',
      title: p.title,
      snippet: p.access_password ? '此文设有阅读暗语，解锁后可阅览全文' : p.summary,
      url: `/posts/${encodeURIComponent(p.slug)}`,
    })),
    ...projects.map((pr) => ({
      type: '项目',
      title: pr.name,
      snippet: `${pr.tagline} — ${pr.description}`,
      url: `/projects#project-${pr.id}`,
    })),
    ...curations.map((c) => ({
      type: '拾遗',
      title: `${c.title}${c.creator ? ' · ' + c.creator : ''}`,
      snippet: c.comment,
      url: `/curations#curation-${c.id}`,
    })),
    ...notes.map((n) => ({
      type: '手记',
      title: n.title || n.content.slice(0, 26),
      snippet: n.content
        .slice(Math.max(0, n.content.toLowerCase().indexOf(q.toLowerCase()) - 22))
        .slice(0, 140),
      url: `/notes#note-${n.id}`,
    })),
    ...friends.map((f) => ({
      type: '友链',
      title: f.name,
      snippet: f.description,
      url: `/friends#friend-${f.id}`,
    })),
  ];

  return Response.json({ items });
};
