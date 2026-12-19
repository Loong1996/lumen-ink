import crypto from 'node:crypto';
import { db } from './connection';
import { getSettings, updateSettings } from './settings';
import { sanitizeHttpUrl } from '../validation';
import { readPreferences } from '../privacy';
import { nowFormatted } from '../time';

export function extractClientIp(request: Request, clientAddress?: string): string {
  const trustProxy = (process.env.TRUST_PROXY || '').toLowerCase().trim();
  let candidate = '';

  if (trustProxy === 'cloudflare') {
    candidate = request.headers.get('cf-connecting-ip') || '';
  } else if (trustProxy === 'true' || trustProxy === '1') {
    const xff = request.headers.get('x-forwarded-for');
    if (xff) {
      const hops = xff
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean);
      candidate = hops[hops.length - 1] || '';
    }
    if (!candidate) {
      candidate = request.headers.get('x-real-ip')?.trim() || '';
    }
  }

  const raw = (candidate || clientAddress || '127.0.0.1').replace(/^::ffff:/, '').slice(0, 45);
  return /^[0-9a-fA-F.:]+$/.test(raw) ? raw : '127.0.0.1';
}

export function parseUserAgentSummary(ua: string): string {
  if (!ua) return '未知设备';
  if (/bot|spider|crawl|slurp|curl|python/i.test(ua)) {
    return /curl/i.test(ua) ? 'CLI · curl' : 'Bot / 爬虫';
  }
  let os = '其他系统';
  if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/micromessenger/i.test(ua)) browser = '微信内置';
  else if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/chrome\//i.test(ua) && !/edg\//i.test(ua)) browser = 'Chrome';
  else if (/firefox\//i.test(ua)) browser = 'Firefox';
  else if (/safari\//i.test(ua) && !/chrome\//i.test(ua)) browser = 'Safari';

  return `${os} · ${browser}`;
}

export function extractVisitorMeta(request: Request, clientAddress?: string, overridePath?: string) {
  const ip = extractClientIp(request, clientAddress);
  const ua = (request.headers.get('user-agent') || '').slice(0, 260);
  const device = parseUserAgentSummary(ua);
  const source = sanitizeHttpUrl(request.headers.get('referer') || '');
  const referer = source ? new URL(source).origin : '';

  const trustProxy = (process.env.TRUST_PROXY || '').toLowerCase().trim();
  const country = ['1', 'true', 'cloudflare'].includes(trustProxy)
    ? (request.headers.get('cf-ipcountry') || request.headers.get('x-vercel-ip-country') || '').slice(0, 16)
    : '';
  const city = ['1', 'true', 'cloudflare'].includes(trustProxy)
    ? (request.headers.get('cf-ipcity') || request.headers.get('x-vercel-ip-city') || '').slice(0, 30)
    : '';

  let region = [country, city].filter(Boolean).join(' ').slice(0, 48);
  if (!region) {
    if (ip === '127.0.0.1' || ip === '::1') region = '本地回环';
    else if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) region = '局域网';
    else region = '直连访问';
  }

  let pathname = '/';
  if (overridePath && overridePath.startsWith('/')) {
    pathname = overridePath.split(/[?#]/, 1)[0].slice(0, 160);
  } else {
    try {
      const u = new URL(request.url);
      pathname = u.pathname.slice(0, 160);
    } catch {
      pathname = '/';
    }
  }

  const fingerprint = crypto.createHash('sha256').update(`${ip}::${ua}`).digest('hex').slice(0, 24);
  const masked = ip.includes(':') ? ip.split(':').slice(0, 3).join(':') + '…' : ip.replace(/\.\d+$/, '.*');
  return { fingerprint, ip: masked, region, device, ua: '', referer, pathname };
}

export function getVisitorFingerprint(request: Request, clientAddress?: string): string {
  return extractVisitorMeta(request, clientAddress).fingerprint;
}

export function recordPageVisit(request?: Request, clientAddress?: string, overridePath?: string) {
  const settings = getSettings();
  const cur = parseInt(settings.total_views || '0', 10) || 0;
  if (!request || !readPreferences(request, settings).canCount) return cur;
  const next = cur + 1;
  updateSettings({ total_views: String(next) });

  if (request) {
    const meta = extractVisitorMeta(request, clientAddress, overridePath);
    const now = Date.now();
    const nowStr = nowFormatted();
    const today = nowStr.slice(0, 10);

    db.prepare(
      `INSERT INTO visitors (fingerprint, ip, region, device, user_agent, referer, last_path, first_seen, last_seen, last_day, visits)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
       ON CONFLICT(fingerprint) DO UPDATE SET
         ip = excluded.ip,
         region = excluded.region,
         device = excluded.device,
         user_agent = excluded.user_agent,
         referer = CASE WHEN excluded.referer != '' THEN excluded.referer ELSE visitors.referer END,
         last_path = excluded.last_path,
         last_seen = excluded.last_seen,
         last_day = excluded.last_day,
         visits = visitors.visits + 1`
    ).run(
      meta.fingerprint,
      meta.ip,
      meta.region,
      meta.device,
      meta.ua,
      meta.referer,
      meta.pathname,
      now,
      now,
      today
    );

    db.prepare(
      `INSERT INTO visit_logs (ip, region, path, referer, device, user_agent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(meta.ip, meta.region, meta.pathname, meta.referer, meta.device, meta.ua, nowStr);

    // Cap visit_logs at 500 and visitors at 10,000 rows to bound disk/memory growth
    db.prepare(
      'DELETE FROM visit_logs WHERE id NOT IN (SELECT id FROM visit_logs ORDER BY id DESC LIMIT 500)'
    ).run();
    db.prepare(
      'DELETE FROM visitors WHERE fingerprint NOT IN (SELECT fingerprint FROM visitors ORDER BY last_seen DESC LIMIT 10000)'
    ).run();
  }
  return next;
}

export function incrementSiteViews(): number {
  return recordPageVisit();
}

export function getSiteStats() {
  const settings = getSettings();
  const postAgg = db
    .prepare(
      "SELECT COUNT(*) as c, COALESCE(SUM(LENGTH(REPLACE(REPLACE(REPLACE(content, ' ', ''), char(10), ''), char(13), ''))), 0) as chars FROM posts WHERE draft = 0"
    )
    .get() as { c: number; chars: number };
  const noteAgg = db
    .prepare(
      "SELECT COUNT(*) as c, COALESCE(SUM(LENGTH(REPLACE(REPLACE(REPLACE(content, ' ', ''), char(10), ''), char(13), ''))), 0) as chars FROM notes WHERE is_private = 0"
    )
    .get() as { c: number; chars: number };

  const postCount = postAgg.c;
  const noteCount = noteAgg.c;
  const totalChars = postAgg.chars + noteAgg.chars;

  const wanWords = (totalChars / 10000).toFixed(1);
  const launch = new Date(settings.site_launch_date || '2026-06-01').getTime();
  const days = Math.max(1, Math.floor((Date.now() - launch) / (1000 * 60 * 60 * 24)));

  const uvRow = db.prepare('SELECT COUNT(*) as c FROM visitors').get() as { c: number };
  const todayStr = nowFormatted().slice(0, 10);
  const todayRow = db.prepare('SELECT COUNT(*) as c FROM visitors WHERE last_day = ?').get(todayStr) as {
    c: number;
  };
  const onlineCutoff = Date.now() - 5 * 60 * 1000;
  const onlineRow = db
    .prepare('SELECT COUNT(*) as c FROM visitors WHERE last_seen >= ?')
    .get(onlineCutoff) as { c: number };

  return {
    postCount,
    noteCount,
    totalChars,
    wanWords,
    days,
    totalViews: parseInt(settings.total_views || '0', 10) || 0,
    uniqueVisitors: uvRow.c,
    todayVisitors: todayRow.c,
    onlineNow: onlineRow.c,
  };
}
