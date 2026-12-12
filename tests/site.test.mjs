// Exercise the actual SSR build against an isolated, disposable SQLite database.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const cwd = await mkdtemp(path.join(tmpdir(), 'lumen-site-test-'));
const password = randomUUID();
let server, origin;
const get = (pathname) => fetch(origin + pathname);
const post = (pathname, body, cookie = '') =>
  fetch(origin + pathname, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin, cookie },
    body: JSON.stringify(body),
  });
const cookie = (response) => response.headers.get('set-cookie').split(';')[0];

before(async () => {
  const host = '127.0.0.1';
  const probe = net.createServer().listen(0, host);
  await once(probe, 'listening');
  const port = String(probe.address().port);
  await new Promise((resolve) => probe.close(resolve));
  origin = 'http://' + host + ':' + port;
  server = spawn(process.execPath, [fileURLToPath(new URL('../dist/server/entry.mjs', import.meta.url))], {
    cwd,
    stdio: ['ignore', 'ignore', 'inherit'],
    env: {
      ...process.env,
      HOST: host,
      PORT: port,
      SITE_URL: origin,
      ADMIN_PASSWORD: password,
      COOKIE_SECURE: 'false',
    },
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) throw new Error('SSR server exited before startup');
    const response = await get('/rss.xml').catch(() => null);
    if (response?.ok) return;
    await wait(100);
  }
  throw new Error('SSR server did not start');
});
after(async () => {
  if (server && server.exitCode === null) {
    const closed = once(server, 'exit');
    server.kill('SIGTERM');
    await closed;
  }
  await rm(cwd, { recursive: true });
});

test('public routes, scene anchors and interactive controls', async () => {
  const home = await (await get('/')).text();
  for (const id of ['hero', 'sky', 'pond', 'shore', 'finale', 'loader']) {
    assert.ok(home.includes('id="scene-' + id + '"'), id);
  }
  for (const id of ['edit-folio', 'folio-writing', 'desk-input', 'site-header', 'mobile-capsule']) {
    assert.ok(home.includes('id="' + id + '"'), id);
  }
  assert.equal(home.match(/data-monitor="/g)?.length, 4);
  for (const route of [
    '/posts',
    '/about',
    '/notes',
    '/curations',
    '/friends',
    '/projects',
    '/timeline',
    '/api/search?q=Astro',
    '/rss.xml',
  ]) {
    const response = await get(route);
    assert.equal(response.status, 200, route);
    await response.arrayBuffer();
  }
});

test('the build serves the scene models and each monitor has a poster and video file', async () => {
  const assets = [
    'models/hero-tree.glb',
    'models/hero-rocks.glb',
    'models/koi.glb',
    'models/tv-stack.glb',
    'textures/paper-edge.webp',
    'textures/message-leaf-stem.webp',
    'ui/flower-stamp.png',
  ];
  const home = await (await get('/')).text();
  for (const [, channel] of home.matchAll(/data-monitor="([^"]+)"/g)) {
    assets.push('posters/' + channel + '.webp', 'loops/' + channel + '.mp4');
  }
  for (const file of assets) {
    const response = await fetch(origin + '/lettra/' + file, { method: 'HEAD' });
    assert.equal(response.status, 200, file);
    assert.ok(Number(response.headers.get('content-length')) > 0, file);
    assert.doesNotMatch(response.headers.get('content-type'), /text\/html/, file);
  }
});

test('the studio mounts all panels only after sign-in', async () => {
  const login = await (await get('/studio')).text();
  assert.match(login, /id="studio-login-form"/);
  assert.doesNotMatch(login, /id="settings-editor-form"/);
  const auth = await post('/api/studio', { action: 'login', password });
  assert.equal(auth.status, 200);
  const session = cookie(auth);
  const studio = await (await fetch(origin + '/studio', { headers: { cookie: session } })).text();
  for (const name of ['post', 'note', 'curation', 'project', 'friend', 'timeline', 'visitors', 'profile']) {
    assert.equal(studio.split('id="tab-' + name + '"').length, 2, name);
  }
  assert.equal(studio.match(/data-switch-key=/g)?.length, 7);
});

test('private post body and summary remain private across the new list and detail modules', async () => {
  const auth = await post('/api/studio', { action: 'login', password });
  const passcode = randomUUID();
  const content = 'Private test paragraph';
  const summary = 'Private test summary';
  const result = await post(
    '/api/studio',
    {
      action: 'save_post',
      title: 'Test folio',
      slug: 'test-folio',
      category: 'sample',
      pinned: true,
      summary,
      content,
      access_password: passcode,
    },
    cookie(auth)
  );
  assert.equal(result.status, 200);
  for (const route of [
    '/',
    '/posts',
    '/posts?category=sample',
    '/rss.xml',
    '/api/search?q=folio',
    '/posts/test-folio',
  ]) {
    const html = await (await get(route)).text();
    assert.ok(!html.includes(summary) && !html.includes(content), route);
    if (route === '/rss.xml') assert.ok(!html.includes('test-folio'));
  }
  const preview = await (
    await fetch(origin + '/posts/test-folio', { headers: { cookie: cookie(auth) } })
  ).text();
  assert.ok(preview.includes(content));
});
