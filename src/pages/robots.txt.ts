import type { APIRoute } from 'astro';
import { getSettings } from '../lib/database';
import { siteOrigin } from '../lib/site-url';

export const GET: APIRoute = ({ url }) =>
  new Response(
    `User-agent: *
Allow: /
Disallow: /api/
Disallow: /studio
Sitemap: ${siteOrigin(url, getSettings().site_url)}/sitemap.xml
`,
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
  );
