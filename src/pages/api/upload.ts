import type { APIRoute } from 'astro';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { isValidAdminSession, SESSION_COOKIE, UPLOADS_DIR } from '../../lib/db';

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

export const POST: APIRoute = async ({ request, cookies }) => {
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (!isValidAdminSession(token)) {
    return Response.json({ error: '未登录创作台，无法上传图片' }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return Response.json({ error: '未检测到上传文件' }, { status: 400 });
    }

    const ext = MIME_TO_EXT[file.type];
    if (!ext) {
      return Response.json({ error: '仅支持 PNG / JPG / WebP / GIF / SVG 图片格式' }, { status: 400 });
    }

    if (file.size > MAX_BYTES) {
      return Response.json({ error: '单张图片大小请控制在 10MB 以内' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const filename = `${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
    const dest = path.join(UPLOADS_DIR, filename);
    fs.writeFileSync(dest, buf);

    return Response.json({
      ok: true,
      url: `/uploads/${filename}`,
      filename,
    });
  } catch {
    return Response.json({ error: '图片保存失败' }, { status: 500 });
  }
};
