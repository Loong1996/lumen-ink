// Loaded by the production entry point only. Keep disk work off the web server.
import { spawn } from 'node:child_process';
import { readdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const interval = Number(process.env.BACKUP_INTERVAL_HOURS || 24) * 3600000;
const root = resolve(process.env.BACKUP_DIR || 'backups');
const worker = fileURLToPath(new URL('./backup.mjs', import.meta.url));

async function tick() {
  try {
    if (!(await stat('data/lumen.db').catch(() => null))) return;
    const files = await readdir(root, { withFileTypes: true }).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const last = files
      .filter((e) => e.isDirectory() && /^auto-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z$/.test(e.name))
      .map((e) => e.name)
      .sort()
      .at(-1);
    const manifest =
      last &&
      (await stat(resolve(root, last, 'manifest.json')).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
        return null;
      }));
    if (manifest && Date.now() - manifest.mtimeMs < interval) return;
    await new Promise((done, fail) => {
      const task = spawn(process.execPath, [worker, 'scheduled'], { stdio: 'inherit' });
      task.once('error', fail);
      task.once('exit', (code) => (code === 0 ? done() : fail(new Error('Backup exit code ' + code))));
    });
  } catch (error) {
    console.error('Automatic backup failed', error);
  } finally {
    setTimeout(tick, Math.max(1000, Math.min(interval, 60000))).unref();
  }
}
if (Number.isFinite(interval) && interval > 0) setTimeout(tick, 5000).unref();
else if (interval !== 0) console.warn('Invalid BACKUP_INTERVAL_HOURS, automatic backups disabled');
