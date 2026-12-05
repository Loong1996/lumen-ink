import type { APIRoute } from 'astro';
import { db, extractVisitorMeta, getSiteStats, nowFormatted } from '../../lib/db';

export const POST: APIRoute = async ({ request, clientAddress }) => {
  let pagePath = '/';
  try {
    const body = await request.json();
    if (body?.path) pagePath = String(body.path).slice(0, 160);
  } catch {
    // ignore empty body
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

  const stats = getSiteStats();
  return Response.json({
    totalViews: stats.totalViews,
    uniqueVisitors: stats.uniqueVisitors,
    todayVisitors: stats.todayVisitors,
    onlineNow: stats.onlineNow,
  });
};
