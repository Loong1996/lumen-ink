import type { APIRoute } from 'astro';
import { db, isValidAdminSession, SESSION_COOKIE, extractClientIp } from '../../lib/database';
import { logEvent } from '../../lib/database/operations';

export const GET: APIRoute = ({ url, cookies, request, clientAddress }) => {
  if (!isValidAdminSession(cookies.get(SESSION_COOKIE)?.value)) return new Response(null, { status: 401 });
  const type = url.searchParams.get('type');
  if (type !== 'ads' && type !== 'security') return new Response(null, { status: 400 });
  logEvent('export_' + type, extractClientIp(request, clientAddress), 200);
  const query =
    type === 'ads' ? 'SELECT * FROM ad_history ORDER BY id' : 'SELECT * FROM security_events ORDER BY id';
  const records = db.prepare(query).iterate();
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    pull(controller) {
      const { value, done } = records.next();
      if (done) {
        controller.close();
        return;
      }
      if (type === 'ads') value.snapshot = JSON.parse(String(value.snapshot));
      controller.enqueue(encoder.encode(JSON.stringify(value) + '\n'));
    },
    cancel() {
      records.return?.();
    },
  });
  return new Response(body, {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Disposition':
        'attachment; filename="lumen-' + type + '-' + new Date().toISOString().slice(0, 10) + '.jsonl"',
      'Content-Type': 'application/x-ndjson; charset=utf-8',
    },
  });
};
