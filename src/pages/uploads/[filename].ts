import type { APIRoute } from 'astro';
import fs from 'node:fs';
import path from 'node:path';
import { UPLOADS_DIR } from '../../lib/database';

const EXT_TO_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export const GET: APIRoute = ({ params }) => {
  const raw = params.filename || '';
  const safeName = path.basename(raw);
  if (!safeName || safeName !== raw || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
    return new Response('Invalid filename', { status: 400 });
  }

  const ext = path.extname(safeName).toLowerCase();
  const mime = EXT_TO_MIME[ext];
  if (!mime) {
    return new Response('Unsupported media type', { status: 403 });
  }

  const fullPath = path.join(UPLOADS_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    return new Response('Not found', { status: 404 });
  }

  const data = fs.readFileSync(fullPath);

  return new Response(data, {
    headers: {
      'Content-Type': mime,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
};
