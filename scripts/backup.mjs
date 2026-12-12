// Offline CLI and production backup worker. Never import the site's initializer
// here: if the data volume is missing we must not create an empty database.
import { DatabaseSync, backup } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

process.umask(0o077);
const data = resolve('data');
const history = resolve(process.env.BACKUP_DIR || 'backups');
const automatic = /^auto-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z$/;

async function checksum(file) {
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

function checkDatabase(file) {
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
    ]) {
      db.prepare('SELECT 1 FROM ' + table + ' LIMIT 1').get();
    }
  } finally {
    db.close();
  }
}

async function verify(dir) {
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

async function create(scheduled) {
  const source = join(data, 'lumen.db');
  const keep = Number(process.env.BACKUP_KEEP || 14);
  if (!Number.isSafeInteger(keep) || keep < 1) throw new Error('BACKUP_KEEP must be a positive integer');
  if (!(await lstat(source)).isFile()) throw new Error('No database to back up');
  if (history === data || history.startsWith(data + '/'))
    throw new Error('Keep backups outside the live data directory');
  await mkdir(history, { recursive: true, mode: 0o700 });
  const temp = await mkdtemp(join(history, '.snapshot-'));
  const timestamp = new Date().toISOString();
  const target = join(history, (scheduled ? 'auto-' : 'manual-') + timestamp.replace(/[:.]/g, '-'));
  try {
    await mkdir(join(temp, 'uploads'));
    const db = new DatabaseSync(source, { readOnly: true });
    try {
      await backup(db, join(temp, 'lumen.db'));
    } finally {
      db.close();
    }
    // The live database uses WAL. Store one self-contained file in the snapshot.
    const snapshot = new DatabaseSync(join(temp, 'lumen.db'));
    try {
      snapshot.exec('PRAGMA journal_mode=DELETE;');
    } finally {
      snapshot.close();
    }
    const hashes = {};
    for (const file of await filesIn(data)) {
      if (file !== 'lumen.db') {
        if (!(await lstat(join(data, file))).isFile()) throw new Error('Unexpected upload: ' + file);
        await copyFile(join(data, file), join(temp, file));
      }
      hashes[file] = await checksum(join(temp, file));
    }
    await writeFile(join(temp, 'manifest.json'), JSON.stringify({ format: 1, timestamp, hashes }, null, 2));
    await verify(temp);
    await rename(temp, target);
  } finally {
    await rm(temp, { force: true, recursive: true });
  }
  console.log('Verified snapshot', target);
  if (!scheduled) return;
  // Only rotate completed automatic snapshots. Never prune manual exports.
  const names = (await readdir(history, { withFileTypes: true }))
    .filter((e) => e.isDirectory() && automatic.test(e.name))
    .map((e) => e.name)
    .sort()
    .reverse();
  for (const name of names.slice(keep)) {
    const dir = join(history, name);
    try {
      const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
      if (manifest.format === 1 && manifest.timestamp.replace(/[:.]/g, '-') === name.slice(5)) {
        await rm(dir, { recursive: true });
      }
    } catch (error) {
      console.warn('Could not rotate snapshot', name, error.message);
    }
  }
}

async function restore(dir, target) {
  const files = await verify(dir);
  if (target === data || target.startsWith(data + '/'))
    throw new Error('Restore to a new directory outside live data');
  await mkdir(target, { mode: 0o700 }); // Exclusive, fail if anything already exists.
  try {
    await mkdir(join(target, 'uploads'));
    for (const file of files) await copyFile(join(dir, file), join(target, file));
    const { hashes } = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
    for (const file of files) {
      if ((await checksum(join(target, file))) !== hashes[file])
        throw new Error('Restore verification failed: ' + file);
    }
    const db = new DatabaseSync(join(target, 'lumen.db'));
    try {
      db.exec('DELETE FROM sessions;');
    } finally {
      db.close();
    }
    checkDatabase(join(target, 'lumen.db'));
    console.log('Restored and verified', target);
  } catch (error) {
    await rm(target, { recursive: true, force: true });
    throw error;
  }
}

const [action, source, destination] = process.argv.slice(2);
if (action === 'create') await create(false);
else if (action === 'scheduled') await create(true);
else if (action === 'verify' && source) {
  await verify(resolve(source));
  console.log('Verified', source);
} else if (action === 'restore' && source && destination)
  await restore(resolve(source), resolve(destination));
else throw new Error('Usage: backup.mjs create | verify SNAPSHOT | restore SNAPSHOT NEW_DIRECTORY');
