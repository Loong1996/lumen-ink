import type { APIRoute } from 'astro';
import { db, getSettings } from '../lib/database';
import { siteOrigin, escapeXml } from '../lib/site-url';

export const GET: APIRoute = ({ url }) => {
  const settings = getSettings();
  const origin = escapeXml(siteOrigin(url, settings.site_url));

  const posts = db
    .prepare(
      "SELECT slug, title, summary,ai_generated, created_at FROM posts WHERE draft = 0 AND access_password = '' ORDER BY id DESC LIMIT 20"
    )
    .all() as { slug: string; title: string; summary: string;ai_generated:number; created_at: string }[];

  const itemsXml = posts
    .map((p) => {
      const safeSlug = encodeURIComponent(p.slug);
      return `
    <item>
      <title>${escapeXml(p.title)}</title>
      <link>${origin}/posts/${safeSlug}</link>
      <guid>${origin}/posts/${safeSlug}</guid>
      <description>${p.ai_generated ? '【含 AI 生成内容】':''}${escapeXml(p.summary)}</description>
      <pubDate>${new Date(p.created_at.replace(' ', 'T')).toUTCString()}</pubDate>
    </item>`;
    })
    .join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(settings.brand_title)}</title>
    <link>${origin}</link>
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
