// Offline CLI and production backup worker. Never import the site's initializer
// here: if the data volume is missing we must not create an empty database.
import { DatabaseSync } from 'node:sqlite';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { checkDatabase, checksum, verifySnapshot, writeSnapshot } from './snapshot.mjs';

process.umask(0o077);
const data = resolve('data');
const history = resolve(process.env.BACKUP_DIR || 'backups');
const automatic = /^auto-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z$/;

async function create(scheduled) {
  const keep = Number(process.env.BACKUP_KEEP || 14);
  if (!Number.isSafeInteger(keep) || keep < 1) throw new Error('BACKUP_KEEP must be a positive integer');
  if (history === data || history.startsWith(data + '/'))
    throw new Error('Keep backups outside the live data directory');
  await mkdir(history, { recursive: true, mode: 0o700 });
  const temp = await mkdtemp(join(history, '.snapshot-'));
  const timestamp = new Date().toISOString();
  const target = join(history, (scheduled ? 'auto-' : 'manual-') + timestamp.replace(/[:.]/g, '-'));
  try {
    await writeSnapshot(data, temp, timestamp);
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
  const files = await verifySnapshot(dir);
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
      if (db.prepare("SELECT 1 FROM site_settings WHERE key='ai_api_key_encrypted' AND value<>''").get()) {
        console.log(
          'AI key is encrypted. Supply the original AI_SECRET_KEY or data/ai-secret.key separately.'
        );
      }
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
  await verifySnapshot(resolve(source));
  console.log('Verified', source);
} else if (action === 'restore' && source && destination)
  await restore(resolve(source), resolve(destination));
else throw new Error('Usage: backup.mjs create | verify SNAPSHOT | restore SNAPSHOT NEW_DIRECTORY');
