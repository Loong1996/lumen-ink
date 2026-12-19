import type { APIRoute } from 'astro';
import { logEvent } from '../../lib/database/operations';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { extractClientIp, isValidAdminSession, SESSION_COOKIE, UPLOADS_DIR } from '../../lib/database';

const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

function detectRasterImageExt(buf: Buffer): 'png' | 'jpg' | 'webp' | 'gif' | null {
  if (buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg';
  }

  // GIF87a / GIF89a: 47 49 46 38 (37|39) 61
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return 'gif';
  }

  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'webp';
  }

  return null;
}

export const POST: APIRoute = async ({ request, cookies,clientAddress }) => {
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

    if (!ALLOWED_MIMES.has(file.type)) {
      return Response.json({ error: '出于安全策略，仅支持 PNG / JPG / WebP / GIF 位图格式' }, { status: 400 });
    }

    if (file.size <= 0 || file.size > MAX_BYTES) {
      return Response.json({ error: '单张图片大小请控制在 10MB 以内' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const detectedExt = detectRasterImageExt(buf);
    if (!detectedExt) {
      return Response.json({ error: '文件头校验未通过，请上传真实有效的位图文件' }, { status: 400 });
    }

    const filename = `${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${detectedExt}`;
    const dest = path.join(UPLOADS_DIR, filename);
    fs.writeFileSync(dest, buf, { mode: 0o644 });
    logEvent('upload',extractClientIp(request,clientAddress),200,filename);

    return Response.json({
      ok: true,
      url: `/uploads/${filename}`,
      filename,
    });
  } catch {
    return Response.json({ error: '图片保存失败' }, { status: 500 });
  }
};
