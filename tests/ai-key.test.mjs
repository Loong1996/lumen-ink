import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { startSite } from './fixture.mjs';

const masterKey = () => randomBytes(32).toString('hex');
const cliPath = fileURLToPath(new URL('../scripts/backup.mjs', import.meta.url));

// Every credential is synthetic. Only the loopback server receives AI requests.
async function testApp(t, ai = {}) {
  const requests = [];
  const endpoint = createServer(async (req, res) => {
    let data = '';
    for await (const chunk of req) data += chunk;
    requests.push({ auth: req.headers.authorization, path: req.url, model: JSON.parse(data).model });
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({ choices: [{ message: { content: '{"summary":"测试","slug":"local-test"}' } }] })
    );
  }).listen(0, '127.0.0.1');
  await once(endpoint, 'listening');
  t.after(() => endpoint.close());
  const baseUrl = 'http://127.0.0.1:' + endpoint.address().port + '/v1/';
  const site = await startSite({ profile: true, ai: { baseUrl, ...ai } });
  t.after(site.close);
  const { cwd, origin } = site;
  const post = (path, body, cookie = '') =>
    fetch(origin + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin, cookie },
      body: JSON.stringify(body),
    });
  const login = await post('/api/studio', { action: 'login', password: site.password });
  assert.ok(login.ok);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const database = (operation) => {
    const db = new DatabaseSync(join(cwd, 'data', 'lumen.db'));
    try {
      return operation(db);
    } finally {
      db.close();
    }
  };
  const get = (key) =>
    database((db) => db.prepare('SELECT value FROM site_settings WHERE key = ?').get(key)?.value || '');
  const cli = (...args) =>
    execFileSync(process.execPath, [cliPath, ...args], {
      cwd,
      stdio: 'pipe',
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
    });
  return {
    ...site,
    baseUrl,
    requests,
    get,
    cli,
    keyFile: join(cwd, 'data', 'ai-secret.key'),
    save: (settings) => post('/api/studio', { action: 'save_settings', settings }, cookie),
    savePost: (data) => post('/api/studio', { action: 'save_post', ...data }, cookie),
    setLegacy: (key) =>
      database((db) => db.prepare("INSERT OR REPLACE INTO site_settings VALUES ('ai_api_key', ?)").run(key)),
    async summarize() {
      const r = await post(
        '/api/ai',
        { mode: 'summarize_post', title: '山间', content: '本地测试文稿' },
        cookie
      );
      assert.ok(r.ok);
      return (await r.json()).provider;
    },
    async studio() {
      const r = await fetch(origin + '/studio', { headers: { cookie } });
      assert.ok(r.ok);
      return r.text();
    },
    async backup() {
      const r = await fetch(origin + '/api/backup', { headers: { cookie } });
      assert.ok(r.ok);
      assert.match(r.headers.get('cache-control'), /no-store/);
      assert.match(r.headers.get('content-type'), /application\/gzip/);
      const archive = Buffer.from(await r.arrayBuffer());
      assert.equal(Number(r.headers.get('content-length')), archive.length);
      return gunzipSync(archive);
    },
  };
}

test('Studio encrypts the key, survives restart, and keeps the master key out of both backup formats', async (t) => {
  const app = await testApp(t);
  const token = randomUUID();
  await assert.rejects(stat(app.keyFile), { code: 'ENOENT' });
  assert.equal(await app.summarize(), 'local');
  assert.ok((await app.save({ ai_api_key: token, ai_model: 'local-qa' })).ok);
  assert.equal(app.get('ai_api_key'), '');
  const cipher = app.get('ai_api_key_encrypted');
  assert.ok(cipher && !cipher.includes(token));
  const key = (await readFile(app.keyFile, 'utf8')).trim();
  assert.match(key, /^[0-9a-f]{64}$/);
  if (process.platform !== 'win32') assert.equal((await stat(app.keyFile)).mode & 0o777, 0o600);
  const studio = await app.studio();
  assert.ok(!studio.includes(token) && !studio.includes(key) && !studio.includes(cipher));
  assert.match(studio, /id="key-status"[^>]*data-kind="encrypted"/);
  for (const input of ['__KEEP__', '']) {
    assert.ok((await app.save({ ai_api_key: input })).ok);
    assert.equal(app.get('ai_api_key_encrypted'), cipher);
  }
  await app.restart();
  assert.equal(await app.summarize(), 'llm');
  assert.deepEqual(app.requests[0], {
    auth: 'Bearer ' + token,
    path: '/v1/chat/completions',
    model: 'local-qa',
  });
  assert.ok((await app.save({ ai_api_key: token })).ok);
  assert.notEqual(app.get('ai_api_key_encrypted'), cipher);
  const archive = await app.backup();
  app.cli('create');
  const [name] = await readdir(join(app.cwd, 'backups'));
  const snapshot = join(app.cwd, 'backups', name);
  app.cli('verify', snapshot);
  app.cli('restore', snapshot, 'restored');
  const restored = join(app.cwd, 'restored');
  assert.deepEqual((await readdir(restored)).sort(), ['lumen.db', 'uploads']);
  for (const file of [archive, await readFile(join(restored, 'lumen.db'))]) {
    assert.ok(!file.includes(token) && !file.includes(key));
    assert.ok(file.includes(app.get('ai_api_key_encrypted')));
  }
  assert.ok((await app.save({ ai_api_key: '__CLEAR__' })).ok);
  assert.equal(app.get('ai_api_key_encrypted'), '');
  assert.equal(await app.summarize(), 'local');
  assert.equal(app.requests.length, 1);
});

test('an absent or wrong master key preserves ciphertext and reading while local AI remains usable', async (t) => {
  const app = await testApp(t);
  const token = randomUUID();
  assert.ok((await app.save({ ai_api_key: token })).ok);
  const cipher = app.get('ai_api_key_encrypted');
  const original = app.keyFile + '.saved';
  await rename(app.keyFile, original);
  await app.restart();
  assert.equal(await app.summarize(), 'local');
  assert.ok((await fetch(app.origin + '/')).ok);
  assert.match(await app.studio(), /id="key-status"[^>]*data-kind="locked"/);
  assert.ok((await app.save({ ai_model: 'other-model', ai_api_key: '__KEEP__' })).ok);
  await assert.rejects(stat(app.keyFile), { code: 'ENOENT' });
  await app.restart({ ai: { baseUrl: app.baseUrl, secretKey: masterKey() } });
  assert.equal(await app.summarize(), 'local');
  assert.equal(app.get('ai_api_key_encrypted'), cipher);
  assert.equal(app.requests.length, 0);
  await rename(original, app.keyFile);
  await app.restart({ ai: { baseUrl: app.baseUrl } });
  assert.equal(await app.summarize(), 'llm');
  assert.equal(app.requests[0].auth, 'Bearer ' + token);
  await writeFile(app.keyFile, 'invalid');
  assert.equal((await app.save({ ai_model: 'do-not-save', ai_api_key: randomUUID() })).status, 400);
  assert.equal(app.get('ai_model'), 'other-model');
  assert.equal(app.get('ai_api_key_encrypted'), cipher);
});

test('legacy credentials migrate once and an environment override is never persisted', async (t) => {
  const secretKey = masterKey();
  const app = await testApp(t, { secretKey });
  const token = randomUUID();
  const override = randomUUID();
  app.setLegacy(token);
  await app.restart({ ai: { secretKey, apiKey: override, baseUrl: app.baseUrl } });
  assert.equal(app.get('ai_api_key'), '');
  const cipher = app.get('ai_api_key_encrypted');
  assert.ok(cipher);
  await assert.rejects(stat(app.keyFile), { code: 'ENOENT' });
  assert.equal(await app.summarize(), 'llm');
  assert.equal(app.requests[0].auth, 'Bearer ' + override);
  assert.match(await app.studio(), /id="key-status"[^>]*data-managed="true"/);
  assert.equal((await app.save({ ai_api_key: randomUUID() })).status, 400);
  for (const file of [
    await app.studio(),
    await app.backup(),
    await readFile(join(app.cwd, 'data/lumen.db')),
  ]) {
    assert.ok(!file.includes(token) && !file.includes(override) && !file.includes(secretKey));
  }
  await app.restart({ ai: { secretKey, baseUrl: app.baseUrl } });
  assert.equal(app.get('ai_api_key_encrypted'), cipher);
  assert.equal(await app.summarize(), 'llm');
  assert.equal(app.requests[1].auth, 'Bearer ' + token);
});

test('an invalid configuration does not leak legacy credentials into new backups or interrupt startup', async (t) => {
  const app = await testApp(t, { secretKey: 'invalid' });
  const token = randomUUID();
  app.setLegacy(token);
  await app.restart();
  assert.ok((await fetch(app.origin + '/')).ok);
  assert.equal(app.get('ai_api_key'), token);
  assert.equal(await app.summarize(), 'local');
  assert.equal(app.requests.length, 0);
  assert.ok(!(await app.studio()).includes(token));
  assert.match(await app.studio(), /id="key-status"[^>]*data-kind="legacy"/);
  assert.ok(!(await app.backup()).includes(token));
  app.cli('scheduled');
  const [name] = await readdir(join(app.cwd, 'backups'));
  assert.ok(!(await readFile(join(app.cwd, 'backups', name, 'lumen.db'))).includes(token));
  assert.equal(app.get('ai_api_key'), token);
  await app.restart({ ai: { baseUrl: app.baseUrl } });
  assert.equal(app.get('ai_api_key'), '');
  assert.equal(await app.summarize(), 'llm');
  assert.equal(app.requests[0].auth, 'Bearer ' + token);
});

test('Studio archive restores with the CLI, preserving long Chinese slugs and uploads but no sessions', async (t) => {
  const app = await testApp(t);
  const slug = '山'.repeat(100);
  const file = randomBytes(256 * 1024);
  await writeFile(join(app.cwd, 'data/uploads', 'picture.webp'), file);
  assert.equal((await fetch(app.origin + '/api/backup')).status, 401);
  assert.ok(
    (await app.savePost({ title: '长别名', slug, content: '山里的记录', access_password: randomUUID() })).ok
  );
  assert.ok((await app.save({ ai_api_key: randomUUID() })).ok);
  execFileSync('tar', ['-xf', '-', '-C', app.cwd], { input: await app.backup() });
  const root = join(app.cwd, 'lumen-ink-backup');
  const data = join(root, 'data');
  app.cli('verify', data);
  app.cli('restore', data, 'from-studio');
  assert.ok(file.equals(await readFile(join(app.cwd, 'from-studio/uploads/picture.webp'))));
  const snapshot = new DatabaseSync(join(data, 'lumen.db'), { readOnly: true });
  try {
    assert.equal(snapshot.prepare('SELECT count(*) AS n FROM sessions').get().n, 0);
    assert.ok(snapshot.prepare('SELECT 1 FROM posts WHERE slug=?').get(slug));
  } finally {
    snapshot.close();
  }
  const list = join(root, 'markdown/posts');
  const name = (await readdir(list)).find((file) => file.startsWith('山'));
  assert.ok(name && Buffer.byteLength(name) <= 255);
  assert.ok((await readFile(join(list, name), 'utf8')).includes(slug));
  const metadata = JSON.parse(await readFile(join(root, 'metadata.json'), 'utf8'));
  for (const key of ['admin_password_hash', 'post_unlock_secret', 'ai_api_key', 'ai_api_key_encrypted']) {
    assert.ok(!(key in metadata.settings));
  }
  assert.ok((await app.studio()).includes('id="tab-post"'));
  await writeFile(join(data, 'uploads', 'picture.webp'), 'changed');
  assert.throws(() => app.cli('verify', data), /Checksum mismatch/);
});

test('model URL validation prevents silent provider changes and supports explicit completion paths', async (t) => {
  const app = await testApp(t);
  const url = app.baseUrl + 'chat/completions/';
  assert.ok((await app.save({ ai_api_key: randomUUID(), ai_base_url: url })).ok);
  for (const base of ['bad_url', url + '?key=value', url + '#ref', 'http://name:pass@localhost/']) {
    assert.equal((await app.save({ ai_base_url: base })).status, 400);
  }
  assert.equal(app.get('ai_base_url'), url.slice(0, -1));
  await app.restart({ ai: {} });
  assert.equal(await app.summarize(), 'llm');
  assert.equal(app.requests[0].path, '/v1/chat/completions');
  await app.restart({ ai: { baseUrl: url + '?wrong=value' } });
  assert.equal(await app.summarize(), 'local');
  assert.equal(app.requests.length, 1);
});
