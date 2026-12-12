import type { APIRoute } from 'astro';
import QRCode from 'qrcode';
import { getSettings } from '../../lib/database';
import { sanitizeHttpUrl } from '../../lib/validation';

export const GET: APIRoute = async ({ url }) => {
  const rawPath = (url.searchParams.get('path') || '/').trim();
  const safePath = rawPath.startsWith('/') && !rawPath.startsWith('//') ? rawPath.slice(0, 200) : '/';

  const settings = getSettings();
  const configuredOrigin = sanitizeHttpUrl(process.env.SITE_URL || settings.site_url || '');
  let origin = url.origin;
  if (configuredOrigin) {
    try {
      origin = new URL(configuredOrigin).origin;
    } catch {
      // fallback to url.origin
    }
  }

  const targetUrl = `${origin}${safePath}`;
  const svg = await QRCode.toString(targetUrl, {
    type: 'svg',
    margin: 1,
    width: 200,
    color: {
      dark: '#262521',
      light: '#fefdfa',
    },
  });

  return new Response(svg, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
