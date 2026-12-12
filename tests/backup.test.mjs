import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startSite } from './fixture.mjs';

test('live backup, rotation, isolated restore and corruption checks', async () => {
  const site = await startSite({ demo: true });
  const { cwd } = site;
  const cli = (...args) =>
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL('../scripts/backup.mjs', import.meta.url)), ...args],
      { cwd, stdio: 'pipe', env: { ...process.env, BACKUP_DIR: 'backups', BACKUP_KEEP: '2' } }
    );
  try {
    await writeFile(join(cwd, 'data/uploads', 'picture.webp'), 'uploaded bytes');
    cli('create');
    for (let i = 0; i < 3; i++) cli('scheduled');
    const names = await readdir(join(cwd, 'backups'));
    assert.equal(names.filter((n) => n.startsWith('auto-')).length, 2);
    const snapshot = join(
      cwd,
      'backups',
      names.find((n) => n.startsWith('manual-'))
    );
    cli('verify', snapshot);
    cli('restore', snapshot, 'restored');
    assert.equal(await readFile(join(cwd, 'restored/uploads/picture.webp'), 'utf8'), 'uploaded bytes');
    const db = new DatabaseSync(join(cwd, 'restored/lumen.db'), { readOnly: true });
    try {
      assert.ok(db.prepare('SELECT count(*) AS n FROM posts').get().n > 0);
    } finally {
      db.close();
    }
    assert.throws(() => cli('restore', snapshot, 'restored'));
    assert.throws(() => cli('restore', snapshot, 'data'));
    await writeFile(join(snapshot, 'uploads/picture.webp'), 'changed bytes');
    assert.throws(() => cli('verify', snapshot), /Checksum mismatch/);
    assert.throws(() => cli('restore', snapshot, 'invalid'), /Checksum mismatch/);
  } finally {
    await site.close();
  }
});
