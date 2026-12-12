import type { APIRoute } from 'astro';
import { db, getSettings } from '../lib/database';
import { sanitizeHttpUrl } from '../lib/validation';

function resolveCanonicalOrigin(requestUrl: URL, configuredSiteUrl?: string): string {
  const candidate = sanitizeHttpUrl(process.env.SITE_URL || configuredSiteUrl || '');
  if (candidate) {
    try {
      return new URL(candidate).origin;
    } catch {
      // fall through
    }
  }
  if (requestUrl.hostname === 'localhost' || requestUrl.hostname === '127.0.0.1') {
    return requestUrl.origin;
  }
  return 'http://127.0.0.1:4321';
}

export const GET: APIRoute = ({ url }) => {
  const settings = getSettings();
  const siteOrigin = resolveCanonicalOrigin(url, settings.site_url);

  const posts = db
    .prepare("SELECT slug, title, summary, created_at FROM posts WHERE draft = 0 AND access_password = '' ORDER BY id DESC LIMIT 20")
    .all() as { slug: string; title: string; summary: string; created_at: string }[];

  const escapeXml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  const itemsXml = posts
    .map((p) => {
      const safeSlug = encodeURIComponent(p.slug);
      return `
    <item>
      <title>${escapeXml(p.title)}</title>
      <link>${siteOrigin}/posts/${safeSlug}</link>
      <guid>${siteOrigin}/posts/${safeSlug}</guid>
      <description>${escapeXml(p.summary)}</description>
      <pubDate>${new Date(p.created_at.replace(' ', 'T')).toUTCString()}</pubDate>
    </item>`;
    })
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
