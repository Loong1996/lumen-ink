import type { APIRoute } from 'astro';
import { db } from '../../../lib/database';

const types: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export const GET: APIRoute = ({ params, url }) => {
  const { id = '', path = '' } = params;
  const reject = () => new Response(null, { status: 404 });
  const mime = types[path.split('.').at(-1)?.toLowerCase() || ''];
  if (!mime || !/^[a-z0-9-]{2,40}$/.test(id) || path.includes('..') || path.includes('\\')) return reject();
  // Only the currently installed release can serve files. Historical files
  // stay in the DB for rollback and can never be addressed directly.
  const row = db
    .prepare(
      `SELECT bytes,version FROM theme_assets a JOIN theme_packages p ON a.id=p.id
     WHERE a.id=? AND a.path=? AND a.version=json_extract(p.manifest,'$.version')`
    )
    .get(id, path);
  if (
    !row ||
    !(row.bytes instanceof Uint8Array) ||
    (url.searchParams.has('v') && url.searchParams.get('v') !== row.version)
  )
    return reject();
  return new Response(new Uint8Array(row.bytes), {
    headers: {
      'Content-Type': mime,
      'Cache-Control': 'public, no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-origin',
    },
  });
};
