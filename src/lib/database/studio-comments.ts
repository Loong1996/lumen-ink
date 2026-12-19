import { db } from './connection';
import { getSettings } from './settings';
import { nowFormatted } from '../time';

export function moderateComment(action: string, body: Record<string, unknown>) {
  const id = Number(action === 'reply_comment' ? body.parent_id : body.id);
  if (!Number.isSafeInteger(id) || id < 1)
    return Response.json({ error: '请选择一条评论。' }, { status: 400 });
  const comment = db
    .prepare('SELECT target_key, parent_id, author,status,is_owner FROM comments WHERE id=?')
    .get(id) as
    | { target_key: string; parent_id: number | null; author: string; status: string; is_owner: number }
    | undefined;
  if (!comment) return Response.json({ error: '原评论不存在，请刷新列表。' }, { status: 404 });
  if (action === 'delete_comment') {
    db.exec('BEGIN IMMEDIATE');
    try {
      // Include older replies to replies as well as the current two-level UI.
      const thread = `WITH RECURSIVE thread(id) AS (
        SELECT id FROM comments WHERE id=? UNION SELECT c.id FROM comments c JOIN thread t ON c.parent_id=t.id
      )`;
      db.prepare(
        thread + " DELETE FROM reactions WHERE target_key IN (SELECT 'comment:' || id FROM thread)"
      ).run(id);
      const deleted = db
        .prepare(thread + ' DELETE FROM comments WHERE id IN (SELECT id FROM thread) RETURNING id')
        .all(id);
      db.exec('COMMIT');
      return Response.json({ ok: true, removed: deleted.map((r) => r.id) });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
  if (action !== 'reply_comment') {
    const status =
      action === 'approve_comment' ? 'published' : action === 'reject_comment' ? 'rejected' : 'pending';
    if (
      comment.is_owner ||
      (status === 'published' &&
        comment.parent_id &&
        !db.prepare('SELECT 1 FROM published_comments WHERE id=?').get(comment.parent_id))
    )
      return Response.json({ error: '请先公开上级留言，再处理这条回复。' }, { status: 409 });
    if (body.status && body.status !== comment.status)
      return Response.json({ error: '评论状态已改变，请刷新核对。' }, { status: 409 });
    db.prepare('UPDATE comments SET status=? WHERE id=?').run(status, id);
    const affected = db
      .prepare(
        `WITH RECURSIVE branch(id) AS (
      SELECT id FROM comments WHERE id=?
      UNION SELECT c.id FROM comments c JOIN branch ON c.parent_id=branch.id
    ) SELECT id,id IN (SELECT id FROM published_comments) AS visible FROM branch`
      )
      .all(id);
    return Response.json({ ok: true, status, affected });
  }
  if (!db.prepare('SELECT 1 FROM published_comments WHERE id=?').get(id))
    return Response.json({ error: '只能回复已公开且上级可见的留言。' }, { status: 409 });
  if (body.target_key !== comment.target_key) {
    return Response.json({ error: '评论归属已变化，请刷新后再回复。' }, { status: 409 });
  }
  const message = String(body.content || '').trim();
  if (!message || message.length > 800) {
    return Response.json({ error: '请输入 1 至 800 字的回复。' }, { status: 400 });
  }
  // Keep every reply reachable from the top-level thread, including replies
  // to a visitor who replied to someone else.
  const content = comment.parent_id ? '@' + comment.author + ' ' + message : message;
  const parentId = comment.parent_id || id;
  const inserted = db
    .prepare(
      "INSERT INTO comments (target_key, author, content, website, is_owner, parent_id, created_at) VALUES (?, ?, ?, '/', 1, ?, ?)"
    )
    .run(comment.target_key, getSettings().owner_name, content, parentId, nowFormatted());
  const reply = db
    .prepare(
      'SELECT id,target_key,parent_id,author,content,is_owner,likes,ip,created_at,status,verified_id,website,email,ai_generated,1 AS visible FROM comments WHERE id=?'
    )
    .get(inserted.lastInsertRowid);
  return Response.json({ ok: true, reply });
}
