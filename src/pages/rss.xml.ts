import type { APIRoute } from 'astro';
import { db, getSettings } from '../lib/db';

export const GET: APIRoute = ({ url }) => {
  const settings = getSettings();
  const siteOrigin = url.origin;

  const posts = db
    .prepare('SELECT slug, title, summary, created_at FROM posts ORDER BY id DESC LIMIT 20')
    .all() as { slug: string; title: string; summary: string; created_at: string }[];

  const escapeXml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const itemsXml = posts
    .map(
      (p) => `
    <item>
      <title>${escapeXml(p.title)}</title>
      <link>${siteOrigin}/posts/${escapeXml(p.slug)}</link>
      <guid>${siteOrigin}/posts/${escapeXml(p.slug)}</guid>
      <description>${escapeXml(p.summary)}</description>
      <pubDate>${new Date(p.created_at.replace(' ', 'T')).toUTCString()}</pubDate>
    </item>`
    )
    .join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(settings.brand_title)}</title>
    <link>${siteOrigin}</link>
    <description>${escapeXml(settings.hero_subtitle)}</description>
    <language>zh-CN</language>${itemsXml}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
