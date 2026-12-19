import { test, expect } from '@playwright/test';
import { startSite } from '../fixture.mjs';

let site;
test.beforeAll(async () => {
  site = await startSite({ profile: true, theme: 'lumen' });
});
test.afterAll(async () => site?.close());

async function trackLocalRequests(page, origin) {
  const resources = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (!url.startsWith(origin + '/')) return route.abort();
    resources.push(url);
    return route.continue();
  });
  return resources;
}

const sceneFiles = (resources) =>
  resources.filter((url) => /three-(core|renderer)|\/engine\.[^/]+\.js|\.glb|\/draco\//.test(url));

test('the reading anchor and article links stay lightweight with a sky background', async ({ page }) => {
  const resources = await trackLocalRequests(page, site.origin);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site.origin + '/?scene=sky#scene-sheet');
  await expect(page.locator('#scene-sheet')).toBeInViewport();
  await expect(page.locator('#lumen-webgl-back')).toHaveAttribute('data-journey', '3.0000');
  await expect(page.locator('#mobile-dock')).toHaveAttribute('data-reading', '');
  expect(sceneFiles(resources)).toEqual([]);
  const start = await page.locator('#scene-sheet').boundingBox();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect
    .poll(async () => Math.abs((await page.locator('#scene-sheet').boundingBox()).y - start.y))
    .toBeLessThan(2);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#scene-sheet')).toBeInViewport();

  await page.locator('#scene-sheet a[href^="/posts/"]').first().click();
  await expect(page.locator('#essay-prose')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'sky');
  const dock = page.locator('#mobile-dock');
  const sheet = page.locator('.lumen-inner-sheet');
  await expect
    .poll(async () => {
      const box = await dock.boundingBox();
      return box.y + box.height <= (await sheet.boundingBox()).y;
    })
    .toBe(true);
  await page.evaluate(() => scrollTo({ top: 280, behavior: 'instant' }));
  await expect(dock).not.toBeInViewport();
  await page.evaluate(() => scrollTo({ top: 120, behavior: 'instant' }));
  await expect(dock).toBeInViewport();
  await page.locator('#mobile-menu-btn').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#mobile-menu-grid a').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#mobile-menu-btn')).toBeFocused();
  await page.locator('#mobile-menu-btn').click();
  await page.locator('#mob-scene-btn').click();
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'washi');
  await expect(page.locator('#mobile-menu-btn')).toHaveAttribute('aria-expanded', 'false');
  expect(sceneFiles(resources)).toEqual([]);
});

test('a slow first scene never blocks the reading shortcut', async ({ page }) => {
  const resources = await trackLocalRequests(page, site.origin);
  const pending = Promise.withResolvers();
  await page.route('**/models/hero-tree.glb', async (route) => {
    await pending.promise;
    await route.continue();
  });
  try {
    await page.goto(site.origin + '/', { waitUntil: 'domcontentloaded' });
    await page.locator('#loader-read').click();
    await expect(page.locator('#scene-loader')).toBeHidden();
    await expect(page.locator('#scene-sheet')).toBeInViewport();
    await expect(page.locator('#lumen-webgl-back')).toHaveAttribute('data-journey', '3.0000');
    expect(resources.filter((url) => /koi\.glb|tv-stack|water-noise/.test(url))).toEqual([]);
  } finally {
    pending.resolve();
  }
});

test('blocked browser storage still allows switching light, dark, sky and paper', async ({ page }) => {
  await trackLocalRequests(page, site.origin);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    for (const key of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, key, {
        get() {
          throw new DOMException('unavailable', 'SecurityError');
        },
      });
    }
  });
  await page.goto(site.origin + '/?scene=washi&theme=dark');
  await page.locator('#theme-toggle-btn').click();
  await page.locator('#scene-toggle-btn').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'sky');
  await expect(page).toHaveURL(site.origin + '/?scene=sky&theme=light');
  await page.locator('#scene-toggle-btn').click();
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'washi');
  await expect(page.locator('#scene-sheet a[href^="/posts/"]').first()).toBeInViewport();
  expect(errors).toEqual([]);
});

test('reduced motion opens an immediate reading layout and explicit choices still work', async ({ page }) => {
  const resources = await trackLocalRequests(page, site.origin);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(site.origin + '/');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'washi');
  const first = page.locator('#scene-sheet a[href^="/posts/"]').first();
  await expect(first).toBeInViewport();
  await expect(page.locator('#hero-stage')).toBeInViewport();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(first).toBeInViewport();
  expect(sceneFiles(resources)).toEqual([]);
  await page.locator('#hero-scroll-btn').click();
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'sky');
  await expect(page.locator('#lumen-webgl-back')).toHaveAttribute('data-quality', /low|medium/);
  await expect(page.locator('#scene-loader')).toBeHidden();
  await page.goto(site.origin + '/');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'sky');
});

test('a tour can resume at the same chapter after switching to paper and back', async ({ page }) => {
  await trackLocalRequests(page, site.origin);
  await page.setViewportSize({ width: 1080, height: 720 });
  await page.goto(site.origin + '/?scene=sky#scene-pond');
  const back = page.locator('#lumen-webgl-back');
  const stop = async () => Number(await back.getAttribute('data-journey'));
  await expect.poll(stop).toBeCloseTo(1.85, 2);
  await page.locator('#scene-toggle-btn').click();
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'washi');
  await expect(page.locator('#hero-stage')).toBeInViewport();
  await expect(page.locator('#scene-sheet')).toBeInViewport();
  await expect(page).toHaveURL(site.origin + '/?scene=washi');
  await page.locator('#scene-toggle-btn').click();
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'sky');
  await expect.poll(stop).toBeCloseTo(1.85, 2);
  await expect(page.locator('#stage-act-pond')).toBeVisible();
});

test('the new site links only to available content and hides empty reading sections', async ({ page }) => {
  const fresh = await startSite();
  try {
    await trackLocalRequests(page, fresh.origin);
    const save = async (data) => {
      const result = await page.request.post(fresh.origin + '/api/studio', { data });
      expect(result.ok()).toBe(true);
    };
    await save({ action: 'login', password: fresh.password });
    await save({
      action: 'complete_setup',
      owner_name: 'River',
      brand_title: 'River Notes',
      scene_style: 'washi',
    });
    await save({ action: 'save_note', content: 'not public', is_private: true });
    await save({ action: 'save_post', title: 'unpublished', content: 'still writing', draft: true });
    await page.goto(fresh.origin + '/');
    const main = page.locator('#hero-main-link');
    const sheet = page.locator('#scene-sheet');
    await expect(main).toHaveAttribute('href', '/about');
    await expect(sheet).toContainText('第一篇文稿还在酝酿中');
    await expect(sheet).not.toContainText(/unpublished|not public|岁时热力|笔耕余温|开源项目|近期手记/);
    await save({ action: 'save_note', content: 'first note' });
    await page.reload();
    await expect(main).toHaveAttribute('href', '/notes');
    await expect(sheet).toContainText('first note');
    await save({ action: 'save_post', title: 'first post', content: 'a public essay', draft: false });
    await page.reload();
    await expect(main).toHaveAttribute('href', '/posts');
    await expect(sheet).toContainText('first post');
    await save({ action: 'save_project', name: 'project', tagline: 'new project' });
    await page.reload();
    await expect(main).toHaveAttribute('href', '/projects');
    await expect(sheet).toContainText('new project');

    await save({
      action: 'save_settings',
      settings: {
        owner_name: '青山近水游戏开发'.repeat(3),
        brand_title: '给山间来信'.repeat(8),
        hero_verb_1: '山间的游戏创作经历与生活'.repeat(8),
      },
    });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(fresh.origin + '/?scene=sky');
    await expect(page.locator('#scene-loader')).toBeHidden();
    await page.locator('#skip-journey').click({ timeout: 5000 });
    await expect(sheet).toBeInViewport();
  } finally {
    await fresh.close();
  }
});
