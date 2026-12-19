import { test, expect } from '@playwright/test';
import { startSite } from '../fixture.mjs';

let site;
test.beforeAll(async () => {
  site = await startSite({ demo: true, theme: 'lumen' });
  const api = site.origin + '/api/studio';
  const post = (payload, cookie = '') =>
    fetch(api, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(payload),
    });
  const auth = await post({ action: 'login', password: site.password });
  const cookie = auth.headers.get('set-cookie').split(';')[0];
  const content = Array.from(
    { length: 55 },
    (_, i) => '## 第' + i + '节\n\n这是一篇关于 WebGL 着色器与水波交互的文章。'
  ).join('\n\n');
  for (const slug of ['long-read', 'related-read']) {
    const result = await post(
      { action: 'save_post', slug, title: slug, category: '光影', tags: 'WebGL,水波', content },
      cookie
    );
    expect(result.ok).toBeTruthy();
  }
});
test.afterAll(async () => site?.close());
test.beforeEach(async ({ page }) => {
  // Tests stay local, including fonts, example avatars and any optional integrations.
  await page.route('**/*', (r) =>
    r
      .request()
      .url()
      .startsWith(site.origin + '/')
      ? r.continue()
      : r.abort()
  );
  await page.addInitScript(() => localStorage.setItem('lumen-scene', 'washi'));
});

test('resume a public essay, clear progress, and follow a related post', async ({ page }) => {
  const article = site.origin + '/posts/long-read';
  await page.goto(article);
  const prose = page.locator('#essay-prose');
  await expect(page.locator('#related-posts a').first()).toHaveAttribute('href', '/posts/related-read');
  await page.waitForSelector('[data-journey]', { state: 'attached' });
  await prose.evaluate((el) =>
    scrollTo({ top: scrollY + el.getBoundingClientRect().top + el.clientHeight * 0.42, behavior: 'instant' })
  );
  await expect.poll(() => page.evaluate(() => localStorage.getItem('lumen-reading-v1'))).toContain('0.4');
  await page.goto(site.origin + '/posts');
  await page.goto(article);
  await page.locator('#reading-continue').click();
  await expect
    .poll(() => prose.evaluate((el) => -el.getBoundingClientRect().top / el.clientHeight))
    .toBeGreaterThan(0.36);
  await page.goto(site.origin + '/posts');
  await page.goto(article);
  await page.locator('#reading-clear').click();
  await expect(page.locator('#reading-resume')).toBeHidden();
  await page.reload();
  await expect(page.locator('#reading-resume')).toBeHidden();
  await page.locator('#related-posts a').first().click();
  await expect(page).toHaveURL(site.origin + '/posts/related-read');
});

test('search selects individual records including a second result on the same route', async ({ page }) => {
  await page.goto(site.origin + '/notes');
  for (const [term, path] of [
    ['深夜', 'notes#note-'],
    ['极简', 'notes#note-'],
    ['AgentFlow', 'projects#project-'],
    ['HHKB', 'curations#curation-'],
    ['Innei', 'friends#friend-'],
  ]) {
    await page.locator('#open-search-btn').click();
    await page.locator('#search-input').fill(term);
    const link = page.locator('#search-results a[href^="/' + path + '"]').first();
    await expect(link.locator('mark').first()).toBeVisible();
    const href = await link.getAttribute('href');
    await link.click();
    await expect(page).toHaveURL(site.origin + href);
    await expect(page.locator('#search-modal')).toBeHidden();
    await expect(page.locator('[data-search-target]:target')).toBeInViewport();
  }
});

test('paper mode and WebGL fallback keep reading accessible', async ({ page }) => {
  const loads = [];
  page.on('request', (r) => loads.push(r.url()));
  await page.goto(site.origin + '/');
  await expect(page.locator('#lumen-webgl-back')).toHaveAttribute('data-journey', '0.0000');
  expect(loads.some((path) => /three-core|three-renderer|\.glb/.test(path))).toBe(false);
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
    };
  });
  await page.goto(site.origin + '/?scene=sky');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'washi');
  await page.locator('#skip-journey').click();
  await expect(page.locator('#scene-sheet')).toBeInViewport();
});

test('mobile scene defers assets, handles instant jumps and keeps CRT typing legible', async ({ page }) => {
  const loads = [],
    errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => loads.push(r.url()));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site.origin + '/?scene=sky');
  const back = page.locator('#lumen-webgl-back');
  await expect(back).toHaveAttribute('data-quality', /low|medium/);
  await expect(page.locator('#scene-loader')).toBeHidden();
  expect(loads.some((s) => s.endsWith('/compact/leaf-clumps.webp'))).toBe(true);
  expect(loads.some((s) => /koi\.glb|tv-stack|water-noise|message-leaf/.test(s))).toBe(false);
  await page.locator('#skip-journey').click();
  await expect(page.locator('#scene-sheet')).toBeFocused();
  await expect(back).toHaveAttribute('data-reading', '');
  expect(loads.some((s) => /koi\.glb|tv-stack|water-noise|message-leaf/.test(s))).toBe(false);
  const jump = (name) =>
    page.evaluate(
      (name) => document.getElementById('scene-' + name).scrollIntoView({ behavior: 'instant' }),
      name
    );
  await jump('pond');
  await expect.poll(() => loads.some((s) => s.endsWith('koi.glb'))).toBeTruthy();
  expect(loads.some((s) => s.includes('tv-stack'))).toBe(false);
  await jump('shore');
  await page.locator('#edit-folio').click();
  await expect(page.locator('#folio-dialog')).toHaveAttribute('data-ready', '');
  const identity = await page.locator('body').getAttribute('data-brand');
  await expect(page.locator('#folio-writing .folio-title')).toHaveText(identity);
  await page.locator('#folio-writing').fill('test');
  await page.locator('#folio-reset').click();
  await expect(page.locator('#folio-writing .folio-title')).toHaveText(identity);
  await page.locator('#folio-done').click();
  expect(loads.some((s) => s.includes('tv-stack'))).toBe(false);
  await jump('finale');
  const screen = page.locator('#desk-input');
  await screen.click();
  await page.keyboard.insertText('锦鲤与秋叶');
  await expect(screen).toHaveValue('锦鲤与秋叶');
  await expect.poll(async () => (await screen.boundingBox())?.width).toBeGreaterThan(260);
  await page.keyboard.press('Escape');
  await jump('footer');
  await expect(page.locator('#mobile-capsule')).toHaveAttribute('data-tone', 'black');
  await jump('hero');
  await expect(screen).toBeHidden();
  await page.locator('#skip-journey').click();
  await expect(page.locator('#scene-sheet')).toBeInViewport();
  expect(errors).toEqual([]);
});

test('reading and tour buttons stay reachable on short screens', async ({ page }) => {
  await page.goto(site.origin + '/?scene=washi');
  await expect(page.locator('#skip-journey')).toBeVisible();
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [320, 568],
    [844, 390],
    [568, 320],
    [667, 375],
    [768, 1024],
    [900, 520],
    [1024, 600],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const targets = Array.from(
              document.querySelectorAll('#hero-stage a,#hero-cmd-pill,#hero-scroll-btn,#skip-journey')
            );
            const mobile = document.getElementById('mobile-capsule').getBoundingClientRect();
            const failures = targets
              .filter((el) => {
                const box = el.getBoundingClientRect();
                const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
                return (
                  box.left < 0 ||
                  box.right > innerWidth + 1 ||
                  box.top < 0 ||
                  box.bottom > innerHeight ||
                  (mobile.width &&
                    box.top < mobile.bottom &&
                    box.bottom > mobile.top &&
                    box.left < mobile.right &&
                    box.right > mobile.left) ||
                  !el.contains(hit)
                );
              })
              .map((el) => el.id || el.title);
            if (document.body.scrollWidth > innerWidth) failures.push('overflow');
            return failures;
          }),
        { message: width + ' × ' + height, timeout: 2600 }
      )
      .toEqual([]);
  }
});
