// Exercise the actual SSR build against an isolated, disposable SQLite database.
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startSite } from './fixture.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';

let origin, password, site;
const get = (pathname) => fetch(origin + pathname);
const post = (pathname, body, cookie = '') =>
  fetch(origin + pathname, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin, cookie },
    body: JSON.stringify(body),
  });
const cookie = (response) => response.headers.get('set-cookie').split(';')[0];

before(async () => {
  site = await startSite();
  ({ password, origin } = site);
  const session = cookie(await post('/api/studio', { action: 'login', password }));
  const installed = await post(
    '/api/studio',
    {
      action: 'complete_setup',
      owner_name: 'River',
      brand_title: 'River Notes',
      theme_id: 'lumen',
    },
    session
  );
  assert.equal(installed.status, 200);
});
after(async () => site?.close());

test('installation wizard starts with no demo records or placeholder contacts', async () => {
  const home = await (await get('/')).text();
  assert.doesNotMatch(
    home,
    /hello@example|href="https:\/\/(?:x.com|t.me|music.163.com|space.bilibili.com)\/?"/
  );
  assert.match(home, /第一篇文稿还在酝酿中/);
  assert.match(home, /River Notes/);
  assert.doesNotMatch(home, /loong|龙小江|@gmail|mailto:/i);
  assert.doesNotMatch(await (await get('/projects')).text(), /AgentFlow Studio/);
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
  assert.equal(studio.match(/data-switch-key=/g)?.length, 8);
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

test('only public content gets canonical URLs, social cards, related links and sitemap entries', async () => {
  const auth = cookie(await post('/api/studio', { action: 'login', password }));
  for (const [slug, extra] of [
    ['alpha', {}],
    ['beta', {}],
    ['hidden', { draft: true }],
    ['locked', { access_password: 'private' }],
    ['中文文章', {}],
  ]) {
    const result = await post(
      '/api/studio',
      {
        action: 'save_post',
        slug,
        title: slug + ' </script> & writing',
        category: '笔墨',
        tags: '技术,测试',
        summary: 'summary ' + slug,
        content: 'WebGL 测试与文稿 writing ' + slug,
        ...extra,
      },
      auth
    );
    assert.equal(result.status, 200);
  }
  const html = await (await get('/posts/alpha?theme=dark')).text();
  assert.ok(html.includes('rel="canonical" href="' + origin + '/posts/alpha"'));
  assert.ok(html.includes('property="og:image" content="' + origin + '/profile/autumn.png"'));
  assert.equal((await get('/profile/autumn.png')).status, 200);
  const ld = JSON.parse(html.match(/type="application\/ld\+json"[^>]*>(.*?)<\/script>/s)[1]);
  assert.equal(ld['@type'], 'BlogPosting');
  assert.equal(ld.headline, 'alpha </script> & writing');
  const related = html.match(/id="related-posts"(.*?)<\/nav>/s)[1];
  assert.match(related, /posts\/beta/);
  assert.doesNotMatch(related, /posts\/(?:locked|hidden|alpha)/);
  const map = await (await get('/sitemap.xml')).text();
  assert.ok(map.includes(origin + '/posts/alpha'));
  assert.doesNotMatch(map, /posts\/(?:hidden|locked|test-folio)|\/studio|\/api\//);
  assert.ok((await (await get('/robots.txt')).text()).includes('Sitemap: ' + origin + '/sitemap.xml'));
  for (const route of ['/posts/hidden', '/posts/no-such-post', '/not-found']) {
    const missing = await get(route);
    assert.equal(missing.status, 404, route);
    assert.match(await missing.text(), /这片叶子漂远了/);
  }
  assert.equal((await get('/posts/' + encodeURIComponent('中文文章'))).status, 200);
  for (const route of ['/studio', '/posts/locked']) {
    const page = await (await get(route)).text();
    assert.match(page, /noindex/);
    assert.doesNotMatch(page, /og:image|application\/ld\+json|summary locked|data-reading-key/);
  }
});

test('disabling visit collection stops statistics and article increments', async () => {
  const auth = cookie(await post('/api/studio', { action: 'login', password }));
  const result = await post(
    '/api/studio',
    { action: 'save_settings', settings: { enable_visit_logging: '0' } },
    auth
  );
  assert.equal(result.status, 200);
  const db = new DatabaseSync(join(site.cwd, 'data', 'lumen.db'), { readOnly: true });
  try {
    const read = () =>
      db
        .prepare(
          "SELECT (SELECT count(*) FROM visit_logs) AS logs, (SELECT value FROM site_settings WHERE key='total_views') AS views,(SELECT sum(views) FROM posts) AS articles"
        )
        .get();
    const initial = read();
    await get('/');
    await get('/posts/alpha');
    assert.equal((await post('/api/stats', { path: '/' })).status, 204);
    assert.deepEqual(read(), initial);
  } finally {
    db.close();
  }
});

test('demo content is opt-in and does not come back after intentional deletion', async () => {
  const demo = await startSite({ demo: true });
  try {
    const db = new DatabaseSync(join(demo.cwd, 'data', 'lumen.db'));
    try {
      assert.ok(db.prepare('SELECT count(*) AS n FROM projects').get().n > 0);
      db.exec('DELETE FROM projects; DELETE FROM posts;');
    } finally {
      db.close();
    }
    await demo.restart();
    const html = await (await fetch(demo.origin + '/')).text();
    assert.match(html, /第一篇文稿还在酝酿中/);
    assert.doesNotMatch(html, /AgentFlow Studio/);
  } finally {
    await demo.close();
  }
});

test('personal portfolio uses public contact details, real projects and editable identity', async () => {
  const personal = await startSite({ profile: true });
  const getPage = async (route) => (await fetch(personal.origin + route)).text();
  try {
    const home = await getPage('/');
    const about = await getPage('/about');
    const projects = await getPage('/projects');
    assert.match(home, /data-lumen-theme="ink"/);
    assert.ok(home.includes(personal.origin + '/themes/ink/day.webp'));
    assert.equal((await fetch(personal.origin + '/setup', { redirect: 'manual' })).status, 302);
    for (const html of [home, about]) {
      assert.match(html, /龙小江/);
      assert.match(html, /游戏开发者 · Agent 工程师 · 创作者/);
      assert.match(html, /mailto:galletzeynep481@gmail.com/);
      assert.match(html, /github.com\/Loong1996/);
      assert.match(html, /src="\/profile\/loong.jpg"/);
      assert.doesNotMatch(html, /hello@example|dsgfsdafas|AgentFlow Studio|PaperClip Reader|Yohaku/);
    }
    const avatar = await fetch(personal.origin + '/profile/loong.jpg');
    assert.equal(avatar.headers.get('content-type'), 'image/jpeg');
    assert.equal(avatar.status, 200);
    for (const repo of [
      'TimeWheel',
      'ImmortalWrt-Airoha',
      'coursera-bilingual',
      'Leaderboard',
      'jz-debug-ui',
      'lumen-ink',
    ]) {
      assert.ok(projects.includes('https://github.com/Loong1996/' + repo + '"'), repo);
    }
    const rss = await getPage('/rss.xml');
    assert.match(rss, /timewheel-remainder/);
    assert.doesNotMatch(rss, /writing-in-whitespace/);
    assert.match(await getPage('/posts/timewheel-remainder'), /25 毫秒/);
    const ask = await fetch(personal.origin + '/api/ai', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'ask_site', question: '站长是谁？' }),
    });
    const { answer } = await ask.json();
    assert.match(answer, /龙小江/);
    assert.match(answer, /游戏开发者 · Agent 工程师 · 创作者/);
    assert.match(answer, /我开发游戏和 AI Agent，也把代码背后的故事写下来。/);
    const update = (body, session = '') =>
      fetch(personal.origin + '/api/studio', {
        method: 'POST',
        headers: { origin: personal.origin, cookie: session, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    const session = cookie(await update({ action: 'login', password: personal.password }));
    const saved = await update(
      {
        action: 'save_settings',
        settings: {
          owner_name: 'OwnerTest',
          owner_alias: '测试昵称',
          brand_title: 'StudioTest',
          social_email: '',
        },
      },
      session
    );
    assert.equal(saved.status, 200);
    await personal.restart();
    const changed = await getPage('/');
    assert.match(changed, /data-brand="StudioTest"/);
    assert.match(changed, /OwnerTest/);
    assert.match(changed, /测试昵称/);
    assert.doesNotMatch(changed, /mailto:galletzeynep481@gmail.com/);
    assert.equal((await getPage('/projects')).split('id="project-').length, 7);
  } finally {
    await personal.close();
  }
});
