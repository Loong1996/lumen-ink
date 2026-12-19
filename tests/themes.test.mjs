import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFile, mkdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { writeSnapshot } from '../scripts/snapshot.mjs';
import { readThemeZip, writeThemeZip } from '../scripts/theme-package.mjs';
import { startSite } from './fixture.mjs';

const example = await readFile(new URL('../examples/themes/tidal-notes-1.0.0.zip', import.meta.url));
const packageId = 'tidal-notes';
async function context(t) {
  const site = await startSite({ profile: true });
  t.after(() => site.close());
  const { origin, password } = site;
  const call = (path, token = '', body, source = origin) =>
    fetch(origin + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        cookie: token,
        origin: source,
        ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }),
      },
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
  const text = async (path, token = '') => {
    const r = await call(path, token);
    assert.ok(r.ok, path + ' ' + r.status);
    return r.text();
  };
  const login = async () =>
    (await call('/api/studio', '', { action: 'login', password })).headers.get('set-cookie').split(';')[0];
  const token = await login();
  const studio = async (data) => {
    const r = await call('/api/studio', token, data);
    assert.equal(r.status, 200);
    return r.json();
  };
  const state = async () => (await (await call('/api/themes', token)).json()).state;
  const send = async (action, id, options, revision) =>
    call('/api/themes', token, { action, id, options, revision: revision ?? (await state()).revision });
  const doAction = async (...args) => {
    const r = await send(...args);
    const reply = await r.json();
    assert.equal(r.status, 200, args[0] + ' ' + reply.error);
    return reply;
  };
  const upload = async (bytes, action = 'install', id = '', revision) => {
    const form = new FormData();
    form.set('action', action);
    form.set('id', id);
    form.set('revision', String(revision ?? (await state()).revision));
    form.set('file', new Blob([bytes]), 'theme.zip');
    return call('/api/themes', token, form);
  };
  const getItem = async (id) => (await state()).themes.find((item) => item.id === id);
  return { site, token, login, call, studio, state, send, doAction, text, upload, getItem };
}

test('unconfigured sites use the edition default and an explicit choice survives restart', async (t) => {
  const { state, site, doAction, text } = await context(t);
  const initial = await state();
  const expected = initial.paperOnly ? 'washi' : 'ink';
  const alternative = initial.paperOnly ? 'ink' : 'lumen';
  assert.equal(initial.defaultId, expected);
  assert.equal(initial.active, expected);
  assert.ok((await text('/')).includes(`data-lumen-theme="${expected}"`));
  await doAction('activate', alternative);
  await site.restart();
  assert.equal((await state()).active, alternative);
  assert.ok((await text('/')).includes(`data-lumen-theme="${alternative}"`));
  const { state: restored } = await doAction('restore');
  assert.equal(restored.active, expected);
  assert.equal(restored.previous, alternative);
  assert.ok((await text('/posts')).includes(`data-lumen-theme="${expected}"`));
});

test('theme management requires a current owner session and rejects concurrent edits', async (t) => {
  const { state, call, token, send, text } = await context(t);
  for (const path of [
    '/api/themes',
    '/api/themes?download=settings&id=lumen',
    '/api/themes?download=zip&id=test',
  ])
    assert.equal((await call(path)).status, 401);
  const initial = await state();
  const payload = { action: 'activate', id: 'minimal', revision: initial.revision };
  assert.equal((await call('/api/themes', '', payload)).status, 401);
  assert.equal((await call('/api/themes', token, payload, 'https://elsewhere.example')).status, 403);
  assert.equal((await send('activate', 'missing')).status, 404);
  const a = await send('activate', 'minimal', undefined, initial.revision);
  assert.equal(a.status, 200);
  assert.equal((await send('activate', 'folio', undefined, initial.revision)).status, 409);
  assert.match(await text('/'), /data-lumen-theme="minimal"/);
  assert.equal((await send('uninstall', 'folio')).status, 400);
  assert.equal((await state()).active, 'minimal');
});

test('built-ins support per-theme settings, safe CSS, navigation and account-only preview', async (t) => {
  const { state, getItem, call, token, login, send, doAction, text } = await context(t);
  const first = await state();
  const options = {
    ...(await getItem('folio')).options,
    heroTitle: '试阅风景',
    showToc: false,
    home: ['intro', 'projects', 'posts'],
    menu: [
      { label: '主页入口', href: '/' },
      { label: '文稿入口', href: '/posts' },
    ],
    css: '.lumen-prose p { line-height: 1.94; }',
  };
  const { previewUrl } = await doAction('preview', 'folio', options);
  assert.equal((await state()).revision, first.revision);
  for (const auth of ['', await login()]) {
    assert.doesNotMatch(await text(previewUrl, auth), /试阅风景/);
  }
  const preview = await call(previewUrl, token);
  assert.match(preview.headers.get('x-robots-tag'), /noindex/);
  assert.match(preview.headers.get('cache-control'), /no-store/);
  assert.equal(preview.headers.get('referrer-policy'), 'no-referrer');
  const rendered = await preview.text();
  assert.match(rendered, /data-lumen-theme="folio"/);
  assert.match(rendered, /试阅风景/);
  assert.doesNotMatch(await text('/'), /试阅风景/);
  for (const item of [
    { css: 'body {display:none}' },
    { css: 'p {color:url(https://assets.invalid)}' },
    { css: '@import "style.css";' },
    { css: 'h1 {position:fixed}' },
    { css: 'p{color:red}</style>' },
    { menu: [{ href: '//example.org', label: '站外' }] },
    { menu: [{ href: 'javascript:void(0)', label: '站外' }] },
    { menu: [] },
    { home: ['posts', 'posts'] },
    { home: [] },
    { home: ['unknown'] },
    { accent: '#xyz' },
    { cover: '/uploads/file.jpg' },
    { font: 'x' },
    { width: 99999 },
    { radius: 1.5 },
    { showToc: 'true' },
    { injected: true },
  ])
    assert.equal((await send('save', 'folio', { ...options, ...item })).status, 400, JSON.stringify(item));
  assert.equal((await state()).revision, first.revision);
  await doAction('save', 'folio', options);
  assert.doesNotMatch(await text(previewUrl, token), /试阅风景/);
  const enabled = await doAction('activate', 'folio');
  assert.equal(enabled.state.previous, first.active);
  assert.match(await text('/'), /主页入口/);
  const article = await text('/posts/timewheel-remainder');
  assert.match(article, /#theme-content \.lumen-prose p/);
  assert.doesNotMatch(article, /data-toc-link=/);
  const config = JSON.parse(await text('/api/themes?download=settings&id=folio', token));
  assert.deepEqual(config, { id: 'folio', themeApi: 1, options });
  await doAction('reset', 'folio');
  assert.doesNotMatch(await text('/'), /试阅风景/);
  await doAction('import', 'folio', config.options);
  await doAction('activate', 'minimal');
  assert.doesNotMatch(await text('/'), /试阅风景/);
  await doAction('activate', 'folio');
  assert.match(await text('/'), /试阅风景/);
  await doAction('restore');
  assert.equal((await state()).active, first.defaultId);
});

test('theme ZIP has transactional installation, versioned assets, export, rollback, uninstall and snapshot recovery', async (t) => {
  const { upload, call, getItem, doAction, send, token, text, site, state } = await context(t);
  const initial = await state();
  const ok = await upload(example);
  assert.equal(ok.status, 200, await ok.text());
  assert.equal((await state()).active, initial.active);
  assert.equal((await upload(example)).status, 409);
  assert.equal((await upload(example, 'update', 'wrong-id')).status, 400);
  assert.equal((await upload(example, 'update', packageId)).status, 409);
  const { manifest, assets } = await readThemeZip(example);
  const next = await writeThemeZip(
    { ...manifest, version: '1.1.0', defaults: { ...manifest.defaults, accent: '#087661' } },
    assets
  );
  const first = await getItem(packageId);
  await doAction('save', packageId, { ...first.options, heroTitle: '收藏的标题' });
  await doAction('activate', packageId);
  assert.equal((await send('uninstall', packageId)).status, 409);
  assert.match(await text('/'), /收藏的标题/);
  const cover = await call(first.preview);
  assert.match(cover.headers.get('content-type'), /^image\//);
  assert.equal(cover.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(Buffer.from(await cover.arrayBuffer()).equals(Buffer.from(assets.get(manifest.preview))));
  const path = '/api/themes?download=zip&id=' + packageId;
  const bytes = new Uint8Array(await (await call(path, token)).arrayBuffer());
  assert.deepEqual((await readThemeZip(bytes)).manifest, manifest);
  assert.equal((await upload(next, 'update', packageId, initial.revision)).status, 409);
  const update = await upload(next, 'update', packageId);
  assert.equal(update.status, 200, await update.text());
  const newer = await getItem(packageId);
  assert.equal(newer.version, '1.1.0');
  assert.equal(newer.options.heroTitle, '收藏的标题');
  assert.equal(newer.options.accent, '#087661');
  assert.equal(newer.canRollback, true);
  assert.equal((await call(first.preview)).status, 404);
  const snapshot = join(site.cwd, 'theme-snapshot');
  await mkdir(snapshot);
  await writeSnapshot(join(site.cwd, 'data'), snapshot);
  const copy = new DatabaseSync(join(snapshot, 'lumen.db'), { readOnly: true });
  try {
    assert.equal(copy.prepare('SELECT active FROM theme_state').get().active, packageId);
    assert.equal(copy.prepare('SELECT count(*) n FROM theme_assets').get().n, assets.size * 2);
    assert.ok(copy.prepare('SELECT prior_manifest FROM theme_packages').get().prior_manifest);
  } finally {
    copy.close();
  }
  const restored = await startSite({ restoreSnapshot: snapshot });
  try {
    const replay = await (await fetch(restored.origin + '/')).text();
    assert.match(replay, /收藏的标题/);
    assert.equal((await fetch(restored.origin + newer.preview)).status, 200);
  } finally {
    await restored.close();
  }
  await site.restart();
  assert.match(await text('/'), /收藏的标题/);
  await doAction('rollback', packageId);
  const previous = await getItem(packageId);
  assert.equal(previous.version, manifest.version);
  assert.equal(previous.canRollback, false);
  assert.equal(previous.options.heroTitle, '收藏的标题');
  assert.equal((await call(first.preview)).status, 200);
  assert.equal((await send('rollback', packageId)).status, 409);
  await doAction('restore');
  await doAction('uninstall', packageId);
  assert.equal(await getItem(packageId), undefined);
  assert.equal((await call(first.preview)).status, 404);
});

test('server safe mode suppresses broken theme overrides without changing the live selection', async (t) => {
  const { state, getItem, site, doAction, send, text } = await context(t);
  const defaultId = (await state()).defaultId;
  await doAction('save', defaultId, { ...(await getItem(defaultId)).options, heroTitle: '覆盖默认标题' });
  await doAction('activate', 'minimal');
  await site.restart({ safeTheme: true });
  const live = await state();
  assert.equal(live.forcedDefault, true);
  assert.equal(live.active, 'minimal');
  assert.match(await text('/'), new RegExp('data-lumen-theme="' + defaultId + '"'));
  assert.doesNotMatch(await text('/'), /覆盖默认标题/);
  assert.equal((await send('preview', 'folio')).status, 409);
  await site.restart({ safeTheme: false });
  assert.match(await text('/'), /data-lumen-theme="minimal"/);
});

test('the legacy accent editor invalidates stale inherited settings without overriding custom colors', async (t) => {
  const { state, getItem, studio, send, doAction } = await context(t);
  const initial = await state();
  const classicId = initial.paperOnly ? 'washi' : 'lumen';
  const defaults = (await getItem(classicId)).options;
  await studio({ action: 'save_settings', settings: { accent_color: '#123456' } });
  assert.equal((await send('save', classicId, defaults, initial.revision)).status, 409);
  assert.equal((await getItem(classicId)).options.accent, '#123456');
  await doAction('save', classicId, { ...defaults, accent: '#226633' });
  await studio({ action: 'save_settings', settings: { accent_color: '#660099' } });
  assert.equal((await getItem(classicId)).options.accent, '#226633');
  assert.equal((await getItem(classicId)).defaults.accent, '#660099');
});

test('a signed-in preview shows the visitor view of notes, drafts and locked articles', async (t) => {
  const { token, call, studio, text, doAction } = await context(t);
  await studio({ action: 'save_note', content: '不应进入预览的手记', is_private: 1 });
  await studio({
    action: 'save_post',
    slug: 'owner-draft',
    title: '作者草稿',
    content: '这段只给作者看',
    draft: 1,
  });
  await studio({
    action: 'save_post',
    slug: 'test-locked',
    title: '标题可见',
    content: '锁定文稿的正文',
    access_password: 'private-only',
  });
  const { previewUrl } = await doAction('preview', 'folio');
  const query = previewUrl.slice(1);
  assert.match(await text('/notes', token), /不应进入预览的手记/);
  assert.doesNotMatch(await text('/notes' + query, token), /不应进入预览的手记/);
  assert.match(await text('/posts/test-locked', token), /锁定文稿的正文/);
  assert.doesNotMatch(await text('/posts/test-locked' + query, token), /锁定文稿的正文/);
  assert.equal((await call('/posts/owner-draft' + query, token)).status, 404);
});

test('package style defaults, owner overrides and CSS reset remain scoped per theme', async (t) => {
  const { text, upload, getItem, doAction } = await context(t);
  const pkg = {
    themeApi: 1,
    id: 'book-shelf',
    name: '书墙',
    author: 'Example',
    version: '1.0.0',
    engine: 'folio',
    styles: { '.reader-intro h1': { 'letter-spacing': '.04em' } },
  };
  const installed = await upload(await writeThemeZip(pkg));
  assert.equal(installed.status, 200);
  const item = await getItem(pkg.id);
  assert.match(item.defaults.css, /letter-spacing: .04em/);
  await doAction('activate', pkg.id);
  assert.match(await text('/'), /#theme-content \.reader-intro h1[^{}]+\{letter-spacing:.04em\}/);
  assert.doesNotMatch(await text('/privacy'), /#theme-content \.reader-intro h1/);
  await doAction('save', pkg.id, { ...item.options, css: 'h2{letter-spacing:.25em;}' });
  assert.match(await text('/'), /letter-spacing:.25em/);
  await doAction('reset', pkg.id);
  assert.match(await text('/'), /letter-spacing:.04em/);
  await doAction('restore');
  assert.doesNotMatch(await text('/'), /letter-spacing:.04em/);
});
