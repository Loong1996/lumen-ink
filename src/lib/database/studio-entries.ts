import { contentTypes, type EntryKind } from '../studio/content';
import { sanitizeHttpUrl, sanitizeSiteUrlOrPath } from '../validation';
import { db } from './connection';
import { nowFormatted } from '../time';

const tables = {
  note: 'notes',
  project: 'projects',
  curation: 'curations',
  timeline: 'timeline',
  friend: 'friends',
};
const error = (message: string, status = 400) => Response.json({ error: message }, { status });

export function mutateEntry(kind: EntryKind, action: string, body: Record<string, unknown>) {
  const table = tables[kind];
  const creating = action.startsWith('save_') && (body.id == null || body.id === '');
  const id = Number(body.id);
  if (!creating && (!Number.isSafeInteger(id) || id <= 0)) return error('请选择要操作的记录。');

  const read = (key: number) => db.prepare('SELECT * FROM ' + table + ' WHERE id=?').get(key);
  const row = creating ? undefined : read(id);
  if (!creating && !row) return error('记录已不存在，请刷新列表。', 404);

  if (action.startsWith('delete_')) {
    db.prepare('DELETE FROM ' + table + ' WHERE id=?').run(id);
    if (kind === 'note') db.prepare('DELETE FROM reactions WHERE target_key=?').run('note:' + id);
    return Response.json({ ok: true, id });
  }
  if (action === 'approve_friend' || action === 'unapprove_friend') {
    const approved = Number(action === 'approve_friend');
    const change = db
      .prepare('UPDATE friends SET approved=? WHERE id=? AND approved!=?')
      .run(approved, id, approved);
    if (!change.changes) return error('该友链的审核状态已变更，请刷新页面。', 409);
    return Response.json({ ok: true, entry: read(id) });
  }

  const values: Record<string, string | number> = {};
  for (const field of contentTypes[kind].fields) {
    const raw = body[field.name] ?? row?.[field.name] ?? field.initial ?? field.options?.[0][0] ?? '';
    let value = String(raw).trim();
    if (field.required && !value) return error('请填写' + field.label + '。');
    if (field.max && value.length > field.max) return error(field.label + '最多 ' + field.max + ' 个字符。');
    if (field.options && !field.options.some(([key]) => key === value))
      return error('请选择有效的' + field.label + '。');
    if (field.type === 'number') {
      if (!Number.isSafeInteger(Number(value))) return error(field.label + '应为整数。');
      values[field.name] = Number(value);
    } else if (field.type === 'checkbox') {
      values[field.name] = Number(['true', '1', 'on'].includes(value));
    } else {
      if (value && ['image', 'url', 'link'].includes(field.type || '')) {
        if (value.length > 220) return error(field.label + '最多 220 个字符。');
        value = field.type === 'url' ? sanitizeHttpUrl(value) : sanitizeSiteUrlOrPath(value);
        if (!value) return error('请检查' + field.label + '的格式。');
      }
      values[field.name] = value;
    }
  }
  // Identifiers only come from the static table/field maps above.
  if (creating) {
    values.created_at = kind === 'note' ? nowFormatted() : nowFormatted().slice(0, 10);
    const keys = Object.keys(values);
    const result = db
      .prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`)
      .run(...Object.values(values));
    return Response.json({ ok: true, entry: read(Number(result.lastInsertRowid)) });
  }
  const columns = Object.keys(values)
    .map((key) => key + '=?')
    .join(',');
  db.prepare(`UPDATE ${table} SET ${columns} WHERE id=?`).run(...Object.values(values), id);
  return Response.json({ ok: true, entry: read(id) });
}
