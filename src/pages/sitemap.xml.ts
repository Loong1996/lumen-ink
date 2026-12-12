import type { APIRoute } from 'astro';
import { db, getSettings } from '../lib/database';
import { siteOrigin, escapeXml } from '../lib/site-url';

export const GET: APIRoute = ({ url }) => {
  const origin = siteOrigin(url, getSettings().site_url);
  const paths = [
    '/',
    '/posts',
    '/notes',
    '/projects',
    '/curations',
    '/friends',
    '/about',
    '/timeline',
    '/privacy',
  ];
  const rows = db
    .prepare("SELECT slug, updated_at FROM posts WHERE draft = 0 AND access_password = '' ORDER BY id DESC")
    .all() as { slug: string; updated_at: string }[];
  const entries = paths.map((path) => `<url><loc>${escapeXml(origin + path)}</loc></url>`);
  for (const row of rows) {
    const loc = escapeXml(origin + '/posts/' + encodeURIComponent(row.slug));
    const date = row.updated_at.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
    entries.push(`<url><loc>${loc}</loc>${date ? '<lastmod>' + date + '</lastmod>' : ''}</url>`);
  }
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join('\n')}
</urlset>`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } }
  );
};
