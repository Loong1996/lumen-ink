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
