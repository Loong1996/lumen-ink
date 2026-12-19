// Run against a LUMEN_PAPER_ONLY=true build. Keep out of the full-edition suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { startSite } from './fixture.mjs';

test('paper distribution contains no 3D renderer, demo materials, or Draco decoders', async () => {
  const files = await readdir(new URL('../dist/client/', import.meta.url), { recursive: true });
  assert.ok(!files.includes('themes/ink/cun.webp'));
  assert.ok(files.includes('themes/ink/day.webp'));
  assert.ok(files.includes('paper-leaf.svg'), 'Build the paper edition before running this suite');
  assert.deepEqual(
    files.filter((file) => /(^|[/\\])(lettra|three-|draco_|engine\.)|\.(?:glb|mp4|mp3)$/i.test(file)),
    []
  );
});

test('paper install, public pages and Studio stay usable without scene resources', async (t) => {
  const site = await startSite();
  t.after(() => site.close());
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const problems = [];
  const base = site.origin;
  page.setDefaultTimeout(8500);
  page.on('pageerror', (err) => problems.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().endsWith('/not-present'))
      problems.push(res.status() + ' ' + res.url());
  });
  await page.route('**/*', (r) => {
    const address = r.request().url();
    if (/\/lettra\/|three-core|three-renderer|draco_/.test(address)) problems.push(address);
    return address.startsWith(base + '/') ? r.continue() : r.abort();
  });
  await page.goto(base + '/');
  await expect(page.locator('#setup-login')).toBeVisible();
  await page.fill('#password', site.password);
  await page.click('#setup-login button[type=submit]');
  await page.fill('#owner', '随笔测试');
  await page.click('#continue');
  await expect(page.locator('[name=scene_style]')).toHaveCount(1);
  await expect(page.locator('[name=scene_style][value=washi]')).toBeChecked();
  await page.click('#preferences button[type=submit]');
  await expect(page.locator('#success')).toBeVisible();
  const post = await page.request.post(base + '/api/studio', {
    data: {
      action: 'save_post',
      title: '纸上测试',
      content: '这是一篇纯宣纸版的文稿。',
      slug: 'paper',
    },
  });
  assert.equal(post.status(), 200);
  await page.addInitScript(() => localStorage.setItem('lumen-scene', 'sky'));
  for (const path of ['/?scene=sky#scene-pond', '/posts/paper', '/not-present', '/about', '/']) {
    await page.goto(base + path, { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('data-scene', 'washi');
    await expect(
      page.locator(
        '#scene-toggle-btn,#footer-scene-btn,#mob-scene-btn,#hero-scroll-btn,#scene-loader,#ambient-sound-btn'
      )
    ).toHaveCount(0);
    assert.equal(
      await page.evaluate(
        () => [...document.images].filter((img) => img.complete && img.currentSrc && !img.naturalWidth).length
      ),
      0
    );
    if (path === '/posts/paper') await expect(page.locator('#essay-prose')).toContainText('纯宣纸版');
  }
  await page.locator('#skip-journey').click();
  await expect(page.locator('#scene-sheet')).toBeInViewport();
  await page.locator('#hero-cmd-pill').click();
  await expect(page.locator('#search-input')).toBeVisible();
  await page.goto(base + '/studio#tab-profile/home', { waitUntil: 'networkidle' });
  await expect(page.locator('#settings-home [name=scene_style]')).toBeDisabled();
  await expect(page.locator('[data-switch-key=enable_ambient_sound]')).toHaveCount(0);
  await page.fill('[name=hero_badge]', '轻量阅读');
  await page.click('#settings-home button[type=submit]');
  await expect(page.locator('#settings-home .save-state')).toHaveText('已保存');
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await expect(page.locator('#hero-stage')).toContainText('轻量阅读');
  const response = await page.request.get(base + '/api/themes');
  const { state } = await response.json();
  const switched = await page.request.post(base + '/api/themes', {
    data: { action: 'activate', id: 'ink', revision: state.revision },
  });
  assert.equal(switched.status(), 200);
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await expect(page.locator('.ink-journey[data-paper]')).toBeVisible();
  await expect(page.locator('#ink-world')).toHaveCount(0);
  await expect(page.locator('.ink-still')).toBeHidden();
  await page.locator('.ink-read').click();
  await expect(page.locator('.reader-post').first()).toContainText('纸上测试');
  assert.deepEqual(problems, []);
});
