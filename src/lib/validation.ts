export function sanitizeHttpUrl(raw: unknown): string {
  const s = String(raw || '')
    .trim()
    .slice(0, 220);
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString();
    }
  } catch {
    // invalid URL
  }
  return '';
}

export function sanitizeSiteUrlOrPath(raw: unknown): string {
  const s = String(raw || '')
    .trim()
    .slice(0, 220);
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) {
    return s;
  }
  return sanitizeHttpUrl(s);
}

export function isPublicEmail(email: string): boolean {
  return email.length <= 200 && /^[^\s@?#,;:]+@[^\s@?#,;:]+\.[^\s@?#,;:]+$/.test(email);
}

export function sanitizeMailtoOrHttp(raw: unknown): string {
  const s = String(raw || '')
    .trim()
    .slice(0, 220);
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'mailto:' || u.protocol === 'http:' || u.protocol === 'https:') {
      return s;
    }
  } catch {
    // invalid
  }
  return '';
}

export function sanitizeHexColor(raw: unknown, fallback = '#af5744'): string {
  const s = String(raw || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

// Ignore scaffold links on public pages without overwriting saved Studio values.
const placeholders = new Set([
  'x.com',
  'twitter.com',
  't.me',
  'space.bilibili.com',
  'music.163.com',
  'github.com',
]);
export function isPublicLink(raw: string): boolean {
  if (!raw || raw === '#') return false;
  if (raw.startsWith('/')) return !raw.startsWith('//');
  if (raw.startsWith('mailto:')) return !/@example\.com(?:\?|$)/i.test(raw);
  const safe = sanitizeHttpUrl(raw);
  if (!safe) return false;
  const { hostname, pathname, hash } = new URL(safe);
  const host = hostname.replace(/^www\./, '');
  if (host === 'example.com') return false;
  return !placeholders.has(host) || pathname !== '/' || hash.length > 2;
}
