import type { APIRoute } from 'astro';
import { db } from '../../lib/db';

export const GET: APIRoute = ({ url }) => {
  const q = (url.searchParams.get('q') || '').trim();
  if (!q) {
    return Response.json({ items: [] });
  }

  const pattern = `%${q}%`;

  const posts = db
    .prepare(
      'SELECT slug, title, summary FROM posts WHERE title LIKE ? OR summary LIKE ? OR content LIKE ? ORDER BY id DESC LIMIT 6'
    )
    .all(pattern, pattern, pattern) as { slug: string; title: string; summary: string }[];

  const notes = db
    .prepare('SELECT id, title, content FROM notes WHERE title LIKE ? OR content LIKE ? ORDER BY id DESC LIMIT 4')
    .all(pattern, pattern) as { id: number; title: string; content: string }[];

  const projects = db
    .prepare(
      'SELECT name, tagline, description FROM projects WHERE name LIKE ? OR tagline LIKE ? OR description LIKE ? ORDER BY id DESC LIMIT 4'
    )
    .all(pattern, pattern, pattern) as { name: string; tagline: string; description: string }[];

  const curations = db
    .prepare(
      'SELECT title, creator, comment FROM curations WHERE title LIKE ? OR creator LIKE ? OR comment LIKE ? ORDER BY id DESC LIMIT 4'
    )
    .all(pattern, pattern, pattern) as { title: string; creator: string; comment: string }[];

  const friends = db
    .prepare(
      'SELECT name, description, url FROM friends WHERE approved = 1 AND (name LIKE ? OR description LIKE ?) ORDER BY id DESC LIMIT 3'
    )
    .all(pattern, pattern) as { name: string; description: string; url: string }[];

  const items = [
    ...posts.map((p) => ({
      type: '文稿',
      title: p.title,
      snippet: p.summary,
      url: `/posts/${p.slug}`,
    })),
    ...projects.map((pr) => ({
      type: '造物',
      title: pr.name,
      snippet: `${pr.tagline} — ${pr.description}`,
      url: '/projects',
    })),
    ...curations.map((c) => ({
      type: '拾遗',
      title: `${c.title}${c.creator ? ' · ' + c.creator : ''}`,
      snippet: c.comment,
      url: '/curations',
    })),
    ...notes.map((n) => ({
      type: '手记',
      title: n.title || n.content.slice(0, 26),
      snippet: n.content,
      url: '/notes',
    })),
    ...friends.map((f) => ({
      type: '友链',
      title: f.name,
      snippet: f.description,
      url: '/friends',
    })),
  ];

  return Response.json({ items });
};
