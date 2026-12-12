import { sanitizeHttpUrl } from './validation';

export function siteOrigin(request: URL, siteUrl?: string) {
  for (const value of [process.env.SITE_URL, siteUrl]) {
    const url = sanitizeHttpUrl(value);
    if (url) return new URL(url).origin;
  }
  return request.origin;
}

export function escapeXml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
