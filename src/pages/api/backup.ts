import type { APIRoute } from 'astro';
import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import { writeSnapshot } from '../../../scripts/snapshot.mjs';
import { logEvent } from '../../lib/database/operations';
import {
  DATA_DIR,
  extractClientIp,
  getSettings,
  isValidAdminSession,
  SESSION_COOKIE,
} from '../../lib/database';

const run = promisify(execFile);
const noStore = { 'Cache-Control': 'private, no-store, max-age=0' };

function yamlEscape(str: string): string {
  return JSON.stringify(str || '');
}

// Read from the verified copy, so a concurrent edit cannot put different
// versions of an article into the SQLite database and its Markdown export.
async function exportContent(db: DatabaseSync, contentDir: string) {
  const postsDir = path.join(contentDir, 'markdown', 'posts');
  await mkdir(postsDir, { recursive: true });
  const usedNames = new Set<string>();
  // Keep the full slug in the frontmatter even when the filename is shortened.
  const posts = db.prepare('SELECT * FROM posts ORDER BY id ASC').iterate() as Iterable<
    Record<string, unknown>
  >;
  for (const p of posts) {
    const safeSlug = String(p.slug || `post-${p.id}`).replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '-');
    const md = [
      '---',
      `title: ${yamlEscape(String(p.title || ''))}`,
      `slug: ${yamlEscape(String(p.slug || ''))}`,
      `category: ${yamlEscape(String(p.category || ''))}`,
      `tags: ${yamlEscape(String(p.tags || ''))}`,
      `summary: ${yamlEscape(String(p.summary || ''))}`,
      `date: ${yamlEscape(String(p.created_at || ''))}`,
      `draft: ${Number(p.draft) === 1 ? 'true' : 'false'}`,
      `pinned: ${Number(p.pinned) === 1 ? 'true' : 'false'}`,
      `ai_generated: ${Number(p.ai_generated) === 1 ? 'true' : 'false'}`,
      '---',
      '',
      String(p.content || ''),
      '',
    ].join('\n');
    // A valid 100-character Chinese slug can exceed a 255-byte file name.
    const name =
      Buffer.byteLength(safeSlug) > 240 || usedNames.has(safeSlug)
        ? `${safeSlug.slice(0, 72)}.${p.id}`
        : safeSlug;
    usedNames.add(name);
    await writeFile(path.join(postsDir, `${name}.md`), md, 'utf-8');
  }

  const notes = db.prepare('SELECT * FROM notes ORDER BY id DESC').all() as Record<string, unknown>[];
  const notesMd = notes
    .map(
      (n) =>
        `## ${n.created_at}${n.title ? ` · ${n.title}` : ''}${Number(n.is_private) === 1 ? ' [私密]' : ''}\n\n${n.content}\n`
    )
    .join('\n---\n\n');
  await writeFile(path.join(contentDir, 'markdown', 'notes.md'), notesMd || '# 手记归档\n', 'utf-8');

  const exportJson = {
    exported_at: new Date().toISOString(),
    settings: getSettings(db),
    projects: db.prepare('SELECT * FROM projects ORDER BY sort_order ASC, id DESC').all(),
    curations: db.prepare('SELECT * FROM curations ORDER BY id DESC').all(),
    friends: db.prepare('SELECT * FROM friends ORDER BY id ASC').all(),
    timeline: db.prepare('SELECT * FROM timeline ORDER BY id DESC').all(),
  };
  await writeFile(path.join(contentDir, 'metadata.json'), JSON.stringify(exportJson, null, 2), 'utf-8');
}

export const GET: APIRoute = async ({ cookies, request, clientAddress }) => {
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (!isValidAdminSession(token)) {
    return new Response('Unauthorized', { status: 401, headers: noStore });
  }

  logEvent('request_backup', extractClientIp(request, clientAddress), 200);
  const root = await mkdtemp(path.join(tmpdir(), 'lumen-ink-backup-'));
  const contents = path.join(root, 'lumen-ink-backup');
  const data = path.join(contents, 'data');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const name = `lumen-ink-backup-${stamp}.tar.gz`;
  const output = path.join(root, name);
  const cleanup = () =>
    rm(root, { recursive: true, force: true }).catch(() => {
      console.warn('[Lumen Ink] 无法清理临时归档目录。');
    });
  let streaming = false;
  try {
    await mkdir(data, { recursive: true, mode: 0o700 });
    await writeSnapshot(DATA_DIR, data);
    const snapshot = new DatabaseSync(path.join(data, 'lumen.db'), { readOnly: true });
    try {
      await exportContent(snapshot, contents);
    } finally {
      snapshot.close();
    }

    await run('tar', ['-czf', output, '-C', root, 'lumen-ink-backup'], {
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
      signal: request.signal,
    });
    // Stream large photo archives instead of retaining the entire gzip in RAM.
    const file = await stat(output);
    const stream = createReadStream(output, { signal: request.signal });
    stream.once('close', cleanup);
    const body = Readable.toWeb(stream, { strategy: { highWaterMark: 4 } });
    const response = new Response(body as ReadableStream<Uint8Array>, {
      headers: {
        ...noStore,
        'Content-Type': 'application/gzip',
        'Content-Length': String(file.size),
        'Content-Disposition': `attachment; filename="${name}"`,
      },
    });
    streaming = true;
    return response;
  } catch {
    return new Response('归档失败，请检查磁盘空间、上传目录和 tar 命令。', { status: 500, headers: noStore });
  } finally {
    if (!streaming) await cleanup();
  }
};
