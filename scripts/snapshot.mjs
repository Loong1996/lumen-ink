// Shared by the offline CLI and Studio. Opening the source read-only keeps a
// missing volume from being mistaken for a new site.
import { DatabaseSync, backup } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function checksum(file) {
  if (!(await lstat(file)).isFile()) throw new Error('Expected a regular file: ' + file);
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function filesIn(dir) {
  const uploads = join(dir, 'uploads');
  if (!(await lstat(uploads)).isDirectory()) throw new Error('Missing uploads directory');
  const files = await readdir(uploads);
  return ['lumen.db', ...files.sort().map((name) => 'uploads/' + name)];
}

export function checkDatabase(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok')
      throw new Error('SQLite integrity check failed');
    for (const table of [
      'site_settings',
      'posts',
      'notes',
      'projects',
      'comments',
      'friends',
      'curations',
      'timeline',
      'sessions',
    ]) {
      db.prepare('SELECT 1 FROM ' + table + ' LIMIT 1').get();
    }
  } finally {
    db.close();
  }
}

export async function verifySnapshot(dir) {
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
  const list = await filesIn(dir);
  if (manifest.format !== 1 || Object.keys(manifest.hashes).length !== list.length) {
    throw new Error('Unexpected backup format or missing files');
  }
  // Iterate the local directory, never take a path from the manifest.
  for (const file of list) {
    if ((await checksum(join(dir, file))) !== manifest.hashes[file])
      throw new Error('Checksum mismatch: ' + file);
  }
  checkDatabase(join(dir, 'lumen.db'));
  return list;
}

export async function writeSnapshot(data, dir, timestamp = new Date().toISOString()) {
  const sourceFile = join(data, 'lumen.db');
  if (!(await lstat(sourceFile)).isFile()) throw new Error('No database to back up');
  const targetFile = join(dir, 'lumen.db');
  await mkdir(join(dir, 'uploads'), { mode: 0o700 });
  const source = new DatabaseSync(sourceFile, { readOnly: true });
  try {
    await backup(source, targetFile);
  } finally {
    source.close();
  }

  // The copy is self-contained. Only an encrypted AI credential can travel
  // with it, and the separately held master key is never copied.
  const snapshot = new DatabaseSync(targetFile);
  try {
    snapshot.exec('PRAGMA journal_mode=DELETE; DELETE FROM sessions;');
    const omitted = snapshot.prepare("DELETE FROM site_settings WHERE key='ai_api_key' AND value<>''").run();
    if (omitted.changes) console.warn('Skipped legacy plaintext AI key. Restore it separately in Studio.');
    snapshot.exec('VACUUM');
  } finally {
    snapshot.close();
  }

  const hashes = {};
  for (const file of await filesIn(data)) {
    if (file !== 'lumen.db') {
      if (!(await lstat(join(data, file))).isFile()) throw new Error('Unexpected upload: ' + file);
      await copyFile(join(data, file), join(dir, file));
    }
    hashes[file] = await checksum(join(dir, file));
  }
  await writeFile(join(dir, 'manifest.json'), JSON.stringify({ format: 1, timestamp, hashes }, null, 2));
  await verifySnapshot(dir);
}
