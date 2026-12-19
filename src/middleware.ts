import { resolveRequestTheme } from './lib/themes/store';
import { needsSetup, getSettings } from './lib/database';
import { defineMiddleware } from 'astro:middleware';

import { pageCsp, nonceBuiltModules } from './lib/public-extensions';
import { pruneRecords } from './lib/database/operations';

const UPLOAD_MAX_BYTES = 11 * 1024 * 1024; // 11 MB ceiling for /api/upload
const STUDIO_MAX_BYTES = 512 * 1024; // 512 KB ceiling for long Markdown posts in /api/studio
const PUBLIC_API_MAX_BYTES = 32 * 1024; // 32 KB ceiling for public JSON APIs

function getAllowedOrigins(requestUrl: URL): Set<string> {
  const allowed = new Set<string>([requestUrl.origin]);
  const configured = (process.env.SITE_URL || '').trim();
  if (configured) {
    try {
      allowed.add(new URL(configured).origin);
    } catch {
      // ignore invalid env URL
    }
  }
  return allowed;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { request, url } = context;
  const method = request.method.toUpperCase();
  const isApi = url.pathname.startsWith('/api/');

  // 1. CSRF Origin check across all mutating API calls (including application/json)
  if (isApi && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const origin = request.headers.get('origin');
    if (origin) {
      const allowedOrigins = getAllowedOrigins(url);
      if (!allowedOrigins.has(origin)) {
        return new Response(JSON.stringify({ ok: false, error: 'Cross-origin request forbidden' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        });
      }
    }

    // 2. Fast Content-Length body size gate before parsing
    const contentLength = Number(request.headers.get('content-length') || '0');
    const maxBytes =
      url.pathname === '/api/upload' || url.pathname === '/api/themes'
        ? UPLOAD_MAX_BYTES
        : url.pathname === '/api/studio'
          ? STUDIO_MAX_BYTES
          : PUBLIC_API_MAX_BYTES;

    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return new Response(JSON.stringify({ ok: false, error: '请求体积超出安全上限' }), {
        status: 413,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }
  }

  pruneRecords();
  const pending = needsSetup();
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const installing = path === '/setup';
  const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };
  if (pending) {
    if (path === '/robots.txt') {
      return new Response('User-agent: *\nDisallow: /\n', { headers: privateHeaders });
    }
    if (isApi && path !== '/api/studio' && path !== '/api/upload') {
      return Response.json({ error: '站点尚未完成安装。' }, { status: 503, headers: privateHeaders });
    }
    // The empty RSS feed is also the container's health probe.
    if (!isApi && !installing && path !== '/rss.xml' && !path.startsWith('/uploads/')) {
      return new Response(null, { status: 302, headers: { ...privateHeaders, Location: '/setup' } });
    }
  } else if (installing) {
    return new Response(null, { status: 302, headers: { ...privateHeaders, Location: '/' } });
  }

  if (
    !pending &&
    !isApi &&
    !installing &&
    path !== '/studio' &&
    !path.startsWith('/uploads/') &&
    !path.startsWith('/theme-assets/') &&
    !['/rss.xml', '/sitemap.xml', '/robots.txt', '/ads.txt'].includes(path)
  ) {
    context.locals.theme = resolveRequestTheme(url, context.cookies, getSettings());
  }
  const response = await next();
  const headers = new Headers(response.headers);
  if (pending || installing) {
    for (const [key, value] of Object.entries(privateHeaders)) headers.set(key, value);
  }

  if (!headers.has('Content-Security-Policy')) {
    headers.set('Content-Security-Policy', pageCsp(context.locals.publicPage));
  }
  if (!headers.has('X-Content-Type-Options')) {
    headers.set('X-Content-Type-Options', 'nosniff');
  }
  if (!headers.has('X-Frame-Options')) {
    headers.set('X-Frame-Options', 'DENY');
  }
  if (context.locals.theme?.preview || url.searchParams.has('themePreview')) {
    headers.set('Referrer-Policy', 'no-referrer');
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    headers.set('Cache-Control', 'private, no-store');
  } else if (!headers.has('Referrer-Policy')) {
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  }
  if (!headers.has('Permissions-Policy')) {
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  }

  // Prevent browser/proxy caching of sensitive Studio pages & responses
  if (path === '/studio' || isApi) {
    headers.set('Cache-Control', 'private, no-store, max-age=0');
  }

  let body: BodyInit | null = response.body;
  if (context.locals.publicPage && headers.get('Content-Type')?.includes('text/html')) {
    headers.set('Cache-Control', 'private, no-store');
    headers.append('Vary', 'Cookie');
    const nonce = context.locals.publicPage.nonce;
    if (nonce && body) {
      body = nonceBuiltModules(await response.text(), nonce);
      headers.delete('Content-Length');
    }
  }
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});
