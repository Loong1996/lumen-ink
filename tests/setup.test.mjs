import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { startSite } from './fixture.mjs';

const call = (site, data, cookie = '') =>
  fetch(site.origin + '/api/studio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', origin: site.origin, cookie },
    body: JSON.stringify(data),
  });
const get = (site, path, cookie = '') =>
  fetch(site.origin + path, { redirect: 'manual', headers: { cookie } });
const session = (response) => response.headers.get('set-cookie').split(';')[0];
const login = (site, password) => call(site, { action: 'login', password });
const data = {
  action: 'complete_setup',
  owner_name: '小满',
  brand_title: '我的手记',
  intro: '山中有信。',
  scene_style: 'washi',
};

test('new site stays private until the owner verifies credentials and completes setup exactly once', async () => {
  const site = await startSite({ managed: false, ignoreEnvUrl: true });
  try {
    for (const path of ['/', '/posts', '/studio', '/about']) {
      const response = await get(site, path);
      assert.equal(response.status, 302, path);
      assert.equal(response.headers.get('location'), '/setup');
    }
    const setup = await get(site, '/setup');
    assert.match(setup.headers.get('cache-control'), /no-store/);
    assert.match(setup.headers.get('x-robots-tag'), /noindex/);
    const html = await setup.text();
    const file = join(site.cwd, 'data', 'INITIAL_ADMIN_PASSWORD.txt');
    const initial = (await readFile(file, 'utf8')).trim().split('\n').at(-1);
    assert.ok(!html.includes(initial));
    assert.match(html, /id="setup-login"/);
    assert.doesNotMatch(html, /id="setup-form"|Loong|龙小江|gmail/);
    assert.equal((await get(site, '/rss.xml')).status, 200);
    assert.match(await (await get(site, '/robots.txt')).text(), /Disallow: \/\n/);
    assert.equal((await get(site, '/api/search?q=hello')).status, 503);
    assert.equal((await call(site, data)).status, 401);
    assert.equal((await login(site, randomUUID())).status, 401);
    const token = session(await login(site, initial));
    assert.match(await (await get(site, '/setup', token)).text(), /id="setup-form"/);
    assert.equal(
      (await call(site, { action: 'save_settings', settings: { setup_pending: '0' } }, token)).status,
      409
    );
    assert.equal((await call(site, { ...data, new_password: initial }, token)).status, 400);
    const newPassword = randomUUID();
    const input = {
      ...data,
      site_url: 'https://garden.test/',
      email: 'writer@garden.test',
      new_password: newPassword,
    };
    for (const change of [
      { email: 'oops' },
      { brand_title: ' ' },
      { owner_name: ' ' },
      { avatar_url: '/profile/loong.jpg' },
      { site_url: 'https://example.org/posts' },
      { scene_style: 'unknown' },
      { theme_id: 'unknown' },
      { new_password: 'abc' },
    ]) {
      const result = await call(site, { ...input, ...change }, token);
      assert.equal(result.status, 400);
    }
    await site.restart();
    assert.equal((await get(site, '/')).headers.get('location'), '/setup');
    assert.equal((await readFile(file, 'utf8')).trim().split('\n').at(-1), initial);
    const submissions = await Promise.all([call(site, input, token), call(site, input, token)]);
    const accepted = submissions.filter((r) => r.status === 200);
    assert.equal(accepted.length, 1);
    assert.ok(submissions.some((r) => [409, 401].includes(r.status)));
    await assert.rejects(stat(file), { code: 'ENOENT' });
    const signed = session(accepted[0]);
    assert.match(await (await get(site, '/studio', signed)).text(), /id="tab-post"/);
    assert.doesNotMatch(await (await get(site, '/studio', token)).text(), /id="tab-post"/);
    assert.equal((await call(site, { ...input, owner_name: '另一人' }, signed)).status, 409);
    assert.equal((await login(site, initial)).status, 401);
    assert.equal((await login(site, newPassword)).status, 200);
    assert.equal(
      (await call(site, { action: 'save_settings', settings: { setup_pending: '1' } }, signed)).status,
      200
    );
    await site.restart();
    const home = await (await get(site, '/')).text();
    assert.match(home, /小满/);
    assert.match(home, /我的手记/);
    assert.match(home, /山中有信/);
    assert.match(home, /mailto:writer@garden.test/);
    assert.match(home, /data-lumen-theme="lumen"/);
    assert.match(home, /data-default-scene="washi"/);
    assert.match(home, /https:\/\/garden.test\/profile\/autumn.png/);
    assert.doesNotMatch(home, /Loong|龙小江|另一人|@gmail/);
    assert.equal((await get(site, '/setup')).headers.get('location'), '/');
    assert.match(await (await get(site, '/rss.xml')).text(), /<title>我的手记<\/title>/);
  } finally {
    await site.close();
  }
});

test('omitting the initial theme opens an empty ink site with the landscape share card', async (t) => {
  const site = await startSite();
  t.after(() => site.close());
  const token = session(await login(site, site.password));
  const result = await call(
    site,
    { action: 'complete_setup', owner_name: '夏至', brand_title: '小卷' },
    token
  );
  assert.equal(result.status, 200);
  await site.restart();
  const home = await (await get(site, '/')).text();
  assert.match(home, /data-lumen-theme="ink"/);
  assert.match(home, /id="ink-world"/);
  assert.match(home, /第一篇文稿还在酝酿中/);
  assert.ok(home.includes('property="og:image" content="' + site.origin + '/themes/ink/day.webp"'));
  assert.equal((await get(site, '/themes/ink/day.webp')).status, 200);
  assert.doesNotMatch(home, /id="lumen-webgl-back"|id="scene-loader"/);
});

test('installation respects env-managed password and origin', async () => {
  const site = await startSite();
  try {
    const token = session(await login(site, site.password));
    const form = await (await get(site, '/setup', token)).text();
    assert.doesNotMatch(form, /id="new-password"/);
    assert.ok(!form.includes(site.password));
    const response = await call(
      site,
      { ...data, site_url: 'https://other.test', new_password: randomUUID() },
      token
    );
    assert.equal(response.status, 200);
    assert.equal((await login(site, site.password)).status, 200);
    assert.ok((await (await get(site, '/rss.xml')).text()).includes(site.origin));
    await assert.rejects(stat(join(site.cwd, 'data', 'INITIAL_ADMIN_PASSWORD.txt')), { code: 'ENOENT' });
  } finally {
    await site.close();
  }
});
