import type { APIRoute } from 'astro';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { db, getSettings, isValidAdminSession, SESSION_COOKIE, UPLOADS_DIR } from '../../lib/database';

function yamlEscape(str: string): string {
  return JSON.stringify(str || '');
}

export const GET: APIRoute = ({ cookies }) => {
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (!isValidAdminSession(token)) {
    return new Response('Unauthorized', { status: 401 });
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-ink-backup-'));
  const contentDir = path.join(tmpRoot, 'lumen-ink-backup');
  const postsDir = path.join(contentDir, 'markdown', 'posts');
  const uploadsOut = path.join(contentDir, 'data', 'uploads');
  fs.mkdirSync(postsDir, { recursive: true });
  fs.mkdirSync(uploadsOut, { recursive: true });

  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const archiveName = `lumen-ink-backup-${stamp}.tar.gz`;
  const archivePath = path.join(tmpRoot, archiveName);

  try {
    // 1. Atomic online SQLite snapshot via VACUUM INTO
    const snapshotDbPath = path.join(contentDir, 'data', 'lumen.db');
    db.exec(`VACUUM INTO '${snapshotDbPath.replace(/'/g, "''")}'`);

    // 2. Export all posts as standard Markdown files with YAML Frontmatter
    const posts = db.prepare('SELECT * FROM posts ORDER BY id ASC').all() as Record<string, unknown>[];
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
        '---',
        '',
        String(p.content || ''),
        '',
      ].join('\n');
      fs.writeFileSync(path.join(postsDir, `${safeSlug}.md`), md, 'utf-8');
    }

    // 3. Export Notes as readable Markdown + JSON metadata
    const notes = db.prepare('SELECT * FROM notes ORDER BY id DESC').all() as Record<string, unknown>[];
    const notesMd = notes
      .map(
        (n) =>
          `## ${n.created_at}${n.title ? ` · ${n.title}` : ''}${Number(n.is_private) === 1 ? ' [私密]' : ''}\n\n${n.content}\n`
      )
      .join('\n---\n\n');
    fs.writeFileSync(path.join(contentDir, 'markdown', 'notes.md'), notesMd || '# 手记归档\n', 'utf-8');

    // 4. Export sanitized public settings & structured tables JSON
    const rawSettings = { ...getSettings() } as Record<string, string>;
    delete rawSettings.admin_password_hash;
    delete rawSettings.ai_api_key;
    delete rawSettings.post_unlock_secret;

    const exportJson = {
      exported_at: new Date().toISOString(),
      settings: rawSettings,
      projects: db.prepare('SELECT * FROM projects ORDER BY sort_order ASC, id DESC').all(),
      curations: db.prepare('SELECT * FROM curations ORDER BY id DESC').all(),
      friends: db.prepare('SELECT * FROM friends ORDER BY id ASC').all(),
      timeline: db.prepare('SELECT * FROM timeline ORDER BY id DESC').all(),
    };
    fs.writeFileSync(path.join(contentDir, 'metadata.json'), JSON.stringify(exportJson, null, 2), 'utf-8');

    // 5. Copy uploaded images
    if (fs.existsSync(UPLOADS_DIR)) {
      for (const file of fs.readdirSync(UPLOADS_DIR)) {
        const src = path.join(UPLOADS_DIR, file);
        if (fs.statSync(src).isFile()) {
          fs.copyFileSync(src, path.join(uploadsOut, file));
        }
      }
    }

    // 6. Create compressed tar.gz archive safely via execFileSync (no shell interpolation)
    execFileSync('tar', ['-czf', archivePath, '-C', tmpRoot, 'lumen-ink-backup']);
    const archiveBuf = fs.readFileSync(archivePath);

    return new Response(archiveBuf, {
      headers: {
        'Content-Type': 'application/gzip',
        'Content-Disposition': `attachment; filename="${archiveName}"`,
        'Cache-Control': 'private, no-store, max-age=0',
      },
    });
  } finally {
    try {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
};
