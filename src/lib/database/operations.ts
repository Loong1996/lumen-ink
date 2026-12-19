import { db } from './connection';
import { getSettings } from './settings';
import { nowFormatted } from '../time';

export const day = 86400000;
let nextPrune = 0;

// Security events, request handling and opt-in audience statistics have separate lifetimes.
export function pruneRecords(force = false) {
  const now = Date.now();
  if (!force && now < nextPrune) return;
  const settings = getSettings();
  const retention = Number(settings.visit_retention_days);
  const limit = now - ([7, 30, 90, 180].includes(retention) ? retention : 30) * day;
  if (limit >= Number(settings.retention_since || 0)) {
    db.prepare('DELETE FROM visitors WHERE last_seen < ?').run(limit);
    db.prepare('DELETE FROM visit_logs WHERE created_at < ?').run(nowFormatted(limit));
  }
  db.prepare('DELETE FROM requests WHERE closed_at > 0 AND closed_at < ?').run(now - 90 * day);
  db.prepare('DELETE FROM security_events WHERE created_at < ?').run(now - 200 * day);
  db.prepare('DELETE FROM login_attempts WHERE locked_until<=? AND updated_at<?').run(now, now - day);
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  db.prepare('DELETE FROM rate_limits WHERE expires_at <= ?').run(now);
  nextPrune = now + 3600000;
}

export function logEvent(action: string, ip: string, result: number, subject = '') {
  db.prepare('INSERT INTO security_events(action,result,ip,subject,created_at) VALUES(?,?,?,?,?)').run(
    action,
    result,
    ip,
    subject.slice(0, 120),
    Date.now()
  );
}

export function readOperations() {
  return {
    events: db.prepare('SELECT * FROM security_events ORDER BY id DESC LIMIT 40').all(),
    requests: db.prepare('SELECT * FROM requests ORDER BY (closed_at=0) DESC, id DESC LIMIT 100').all(),
    open: Number(db.prepare('SELECT COUNT(*) n FROM requests WHERE closed_at=0').get()?.n || 0),
  };
}

export function closeRequest(body: Record<string, unknown>) {
  const id = Number(body.id);
  const note = typeof body.resolution === 'string' ? body.resolution.trim() : '';
  if (!Number.isSafeInteger(id) || id < 1 || !note || note.length > 500)
    return Response.json({ error: '请填写 1 至 500 字的处理记录。' }, { status: 400 });
  const result = db
    .prepare('UPDATE requests SET closed_at=?,resolution=? WHERE id=? AND closed_at=0')
    .run(Date.now(), note, id);
  if (!result.changes) return Response.json({ error: '记录已处理或不存在，请刷新列表。' }, { status: 409 });
  return Response.json({ ok: true });
}
