import type { APIRoute } from 'astro';
import { db, extractVisitorMeta, getSettings, getSiteStats } from '../../lib/database';
import { readPreferences } from '../../lib/privacy';
import { nowFormatted } from '../../lib/time';
import { readBoundedJson } from '../../lib/http';

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const settings = getSettings();
  if (settings.enable_visitor_stats === '0' || !readPreferences(request, settings).canCount) {
    return new Response(null, { status: 204 });
  }
  let pagePath = '/';
  try {
    const body = await readBoundedJson<{ path?: string }>(request, 4 * 1024);
    if (body?.path && String(body.path).startsWith('/')) {
      pagePath = String(body.path).slice(0, 160);
    }
  } catch {
    // ignore empty or non-JSON heartbeat body
  }

  const meta = extractVisitorMeta(request, clientAddress, pagePath);
  const now = Date.now();
  const today = nowFormatted().slice(0, 10);

  db.prepare(
    `INSERT INTO visitors (fingerprint, ip, region, device, user_agent, referer, last_path, first_seen, last_seen, last_day, visits)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
     ON CONFLICT(fingerprint) DO UPDATE SET
       ip = excluded.ip,
       region = excluded.region,
       device = excluded.device,
       user_agent = excluded.user_agent,
       last_path = excluded.last_path,
       last_seen = excluded.last_seen,
       last_day = excluded.last_day`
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
    'DELETE FROM visitors WHERE fingerprint NOT IN (SELECT fingerprint FROM visitors ORDER BY last_seen DESC LIMIT 10000)'
  ).run();

  const stats = getSiteStats();
  return Response.json({
    totalViews: stats.totalViews,
    uniqueVisitors: stats.uniqueVisitors,
    todayVisitors: stats.todayVisitors,
    onlineNow: stats.onlineNow,
  });
};
