import type { APIRoute } from 'astro';
import { checkActionRateLimit, db, extractClientIp } from '../../lib/database';
import { readBoundedJson } from '../../lib/http';
import { isPublicEmail } from '../../lib/validation';

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const body = await readBoundedJson<Record<string, unknown>>(request, 8192).catch(() => null);
  const text = (key: string) => (typeof body?.[key] === 'string' ? body[key].trim() : '');
  const email = text('email');
  const content = text('content');
  const category = text('category');
  const subject = text('subject');
  if (
    !['举报', '申诉', '个人信息请求', '广告反馈'].includes(category) ||
    !content ||
    content.length > 1000 ||
    (email && !isPublicEmail(email)) ||
    subject.length > 200 ||
    text('accept') !== 'yes'
  )
    return Response.json({ error: '请填写请求内容，核对邮箱并确认隐私说明。' }, { status: 400 });
  const ip = extractClientIp(request, clientAddress);
  if (!checkActionRateLimit('feedback:' + ip, 60000))
    return Response.json({ error: '请等待一分钟再提交。' }, { status: 429 });
  const result = db
    .prepare('INSERT INTO requests(category,subject,content,email,created_at) VALUES(?,?,?,?,?)')
    .run(category, subject, content, email, Date.now());
  return Response.json({ ok: true, id: Number(result.lastInsertRowid) });
};
