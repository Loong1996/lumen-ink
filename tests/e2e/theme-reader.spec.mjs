import sharp from 'sharp';
import { test as base, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { startSite } from '../fixture.mjs';
import { writeThemeZip } from '../../scripts/theme-package.mjs';

// Keep Studio requests and the visitor's browser in separate cookie jars.
const test = base.extend({
  reader: async ({ page, request }, use) => {
    const site = await startSite({ profile: true });
    const url = site.origin;
    const resources = [];
    await page.route('**/*', (route) => {
      const target = route.request().url();
      if (!target.startsWith(url + '/')) return route.abort();
      resources.push(target);
      return route.continue();
    });
    const post = async (path, options) => {
      const response = await request.post(url + path, { headers: { origin: url }, ...options });
      expect(response.ok(), await response.text()).toBeTruthy();
      return response.json();
    };
    const studio = (data) => post('/api/studio', { data });
    try {
      await studio({ action: 'login', password: site.password });
      const state = async () => (await (await request.get(url + '/api/themes')).json()).state;
      const configure = async (action, id, overrides) => {
        const current = await state();
        const item = current.themes.find((entry) => entry.id === id);
        const options = overrides ? { ...item.options, ...overrides } : undefined;
        return post('/api/themes', { data: { action, id, revision: current.revision, options } });
      };
      const install = async (zip) =>
        post('/api/themes', {
          multipart: {
            action: 'install',
            revision: String((await state()).revision),
            file: { name: 'reader.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) },
          },
        });
      await use({ url, studio, configure, install, resources, cookies: () => request.storageState() });
    } finally {
      await site.close();
    }
  },
});

const fits = async (page) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
};

for (const engine of ['folio', 'minimal']) {
  test(
    engine + ' renders the configured homepage, category links, articles and compact menu',
    async ({ page, reader }) => {
      const { url, configure, resources } = reader;
      await configure('activate', engine);
      await page.setViewportSize({ width: 1366, height: 900 });
      await page.goto(url + '/?theme=light');
      const root = page.locator('html');
      await expect(root).toHaveAttribute('data-engine', engine);
      await expect(root).toHaveCSS(
        'background-color',
        engine === 'folio' ? 'rgb(249, 250, 245)' : 'rgb(255, 255, 255)'
      );
      await expect(page.locator('.reader-landscape')).toHaveCount(engine === 'folio' ? 1 : 0);
      await expect(page.locator('[data-theme-block="posts"] .reader-post').first()).toBeInViewport();
      await expect(page.locator('.reader-nav [aria-current="page"]')).toHaveText('首页');
      await page.locator('#open-search-btn').click();
      await expect(page.locator('#search-input')).toBeFocused();
      await page.keyboard.press('Escape');
      await page.locator('#theme-toggle-btn').click();
      await expect(root).toHaveAttribute('data-theme', 'dark');
      await page.locator('.reader-nav a[href="/posts"]').click();
      await expect(page.locator('[data-theme-part="archive"]')).toHaveAttribute(
        'data-archive',
        engine === 'folio' ? 'grid' : 'list'
      );
      await expect(page.locator('.reader-nav [aria-current="page"]')).toHaveText('文稿');
      await page.getByRole('link', { name: '游戏服务端', exact: true }).click();
      await expect(page.locator('.reader-category[aria-current]')).toHaveText('游戏服务端');
      await expect(page.locator('.reader-post')).toHaveCount(2);
      await page.locator('.reader-post[href="/posts/timewheel-remainder"]').click();
      await expect(page.locator('#essay-prose')).toContainText('时间轮');
      await expect(page.locator('.article-toc-small')).toBeVisible();

      await page.setViewportSize({ width: 320, height: 568 });
      await fits(page);
      await page.locator('.reader-menu summary').click();
      await page.locator('.reader-menu-list a[href="/"]').click();
      await expect(page.locator('.reader-intro')).toBeVisible();
      await fits(page);
      await expect(page.locator('.reader-footer a[href="/studio"]')).toHaveAttribute('data-astro-reload', '');
      await expect(page.locator('.reader-footer a[href="/privacy#feedback"]')).toBeVisible();
      expect(resources.some((resource) => /three-(core|renderer)|\.glb|\/draco\//.test(resource))).toBe(
        false
      );
    }
  );
}

test('reader blocks follow saved order, keep placements, and honour front-end visibility settings', async ({
  page,
  reader,
}) => {
  const { url, studio, configure } = reader;
  for (const position of ['home_middle', 'home_bottom']) {
    await studio({
      action: 'save_placement',
      kind: 'snippet',
      name: position,
      scope: 'all',
      position,
      purpose: 'functional',
      format: 'html',
      enabled: true,
      code: '<p>' + position + '</p>',
    });
  }
  const options = {
    heroTitle: '风过群山',
    heroSubtitle: '旅途随笔与记录',
    width: 670,
    radius: 17,
    home: ['projects', 'intro', 'posts'],
    postLimit: 1,
    archive: 'list',
    showToc: false,
    showSummary: false,
    css: '.reader-subtitle { font-size: 21px; }',
    menu: [
      { label: '随笔', href: '/posts' },
      { label: '书架', href: '/curations' },
      { label: '游戏文章', href: '/posts?category=游戏服务端' },
    ],
  };
  await configure('save', 'folio', options);
  await configure('activate', 'folio');
  await page.goto(url + '/');
  await expect(page.locator('.reader-intro h1')).toHaveText('风过群山');
  await expect(page.locator('.reader-subtitle')).toHaveCSS('font-size', '21px');
  await expect(page.locator('.reader-intro')).toHaveCSS('border-radius', '17px');
  await expect(page.locator('.reader-home')).toHaveCSS('width', '670px');
  const blocks = () =>
    page
      .locator('.reader-sections > [data-theme-block], .reader-sections > [data-position]')
      .evaluateAll((items) => items.map((item) => item.dataset.themeBlock || item.dataset.position));
  expect(await blocks()).toEqual(['projects', 'intro', 'posts', 'home_middle', 'home_bottom']);
  await expect(page.locator('.reader-post')).toHaveCount(1);
  await expect(page.locator('.reader-excerpt')).toHaveCount(0);
  await expect(page.locator('.reader-menu-list a')).toHaveText(['随笔', '书架', '游戏文章']);
  await page.goto(url + '/posts');
  await expect(page.locator('.reader-archive')).toHaveAttribute('data-archive', 'list');
  await expect(page.locator('.reader-excerpt')).toHaveCount(0);
  await expect(page.locator('.reader-menu-list a[aria-current]')).toHaveText(['随笔']);
  await page.locator('.reader-menu summary').click();
  await page.locator('.reader-menu-list a').filter({ hasText: '游戏文章' }).click();
  await expect(page.locator('.reader-menu-list a[aria-current]')).toHaveText(['游戏文章']);
  await page.locator('.reader-post[href="/posts/timewheel-remainder"]').click();
  await expect(page.locator('#essay-prose')).toBeVisible();
  await expect(page.locator('.article-toc-small, .article-toc')).toHaveCount(0);
  await configure('save', 'folio', { home: ['intro', 'notes'] });
  await page.goto(url + '/');
  expect(await blocks()).toEqual(['intro', 'home_middle', 'notes', 'home_bottom']);
});

test('uploaded reader packages use their cover and layout without exposing hidden content', async ({
  page,
  reader,
}) => {
  const { url, studio, install, configure } = reader;
  await studio({ action: 'save_note', content: 'PRIVATE_NOTE', is_private: true });
  await studio({
    action: 'save_post',
    title: 'UNPUBLISHED_ARTICLE',
    slug: 'secret',
    content: 'DRAFT_BODY',
    draft: true,
  });
  await studio({
    action: 'save_post',
    title: '旅途中的想法',
    slug: 'locked',
    summary: 'SECRET_SUMMARY',
    access_password: 'private',
    content: 'PROTECTED_BODY',
    ai_generated: true,
    pinned: true,
  });
  const filename = 'assets/cover.jpg';
  const zip = await writeThemeZip(
    {
      themeApi: 1,
      id: 'special-reader',
      engine: 'folio',
      name: '旅行画册',
      version: '1.0.0',
      author: '示例作者',
      defaults: {
        cover: filename,
        heroTitle: '途中的风景',
        archive: 'list',
        home: ['intro', 'posts', 'notes'],
      },
    },
    new Map([[filename, await readFile('public/profile/loong.jpg')]])
  );
  await install(zip);
  await configure('activate', 'special-reader');
  await page.goto(url + '/');
  await expect(page.locator('html')).toHaveAttribute('data-lumen-theme', 'special-reader');
  await expect(page.locator('html')).toHaveAttribute('data-engine', 'folio');
  await expect(page.locator('.reader-cover')).toHaveAttribute(
    'src',
    /^\/theme-assets\/special-reader\/assets\/cover\.jpg\?v=/
  );
  await expect
    .poll(() => page.locator('.reader-cover').evaluate((img) => img.naturalWidth))
    .toBeGreaterThan(0);
  await expect(page.locator('.reader-landscape')).toHaveCount(0);
  for (const path of ['/', '/posts']) {
    await page.goto(url + path);
    const locked = page.locator('.reader-post[href="/posts/locked"]');
    await expect(locked).toContainText('暗语保护');
    await expect(locked).toContainText('含 AI 生成内容');
    expect(await page.content()).not.toMatch(
      /UNPUBLISHED_ARTICLE|DRAFT_BODY|SECRET_SUMMARY|PROTECTED_BODY|PRIVATE_NOTE/
    );
  }
});

const inkResources = (resources) =>
  resources.filter((resource) => /three-(?:core|renderer)|themes\/ink\/cun\.webp/.test(resource));
const poster = async (page, mode = 'day') => {
  const fallback = page.locator('.ink-' + mode + ' img');
  await expect(fallback).toBeVisible();
  await expect.poll(() => fallback.evaluate((i) => i.naturalWidth)).toBeGreaterThan(300);
};

test('current and legacy reading links start below the ink landscape without fetching WebGL', async ({
  page,
  reader,
}) => {
  await reader.configure('activate', 'ink');
  for (const [anchor, width, height] of [
    ['ink-reading', 390, 844],
    ['scene-sheet', 1280, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(reader.url + '/#' + anchor, { waitUntil: 'networkidle' });
    await expect(page.locator('#ink-reading')).toBeInViewport();
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('#ink-reading')).toBeInViewport();
    expect(inkResources(reader.resources)).toEqual([]);
  }
});

test('ink keeps the arch, bell pavilion and pagoda when the still cover goes live and on the return trip', async ({
  page,
  reader,
}) => {
  const { state } = await reader.configure('activate', 'ink');
  test.skip(state.paperOnly, 'The paper build only shows the cover.');
  // Match the aspect ratio of the shipped day cover. Compare the actual
  // structures, excluding the moving boat, geese, calligraphy and controls.
  await page.setViewportSize({ width: 1272, height: 810 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(reader.url + '/?theme=light');
  await poster(page);
  await page.locator('.ink-day img').evaluate((img) => img.decode());
  await page.locator('.ink-view').press('Enter');
  const areas = [
    { left: 506, top: 506, width: 185, height: 97 },
    { left: 667, top: 417, width: 118, height: 103 },
    { left: 788, top: 348, width: 184, height: 153 },
  ];
  const capture = async () => {
    const image = await page.screenshot({ scale: 'css' });
    return Promise.all(
      areas.map((area) =>
        sharp(image).extract(area).resize(64, 36, { fit: 'fill' }).grayscale().blur(1.15).raw().toBuffer()
      )
    );
  };
  const cover = await capture();
  const stage = page.locator('.ink-journey');
  const play = page.locator('.ink-still');
  await play.press('Enter');
  await expect(stage).toHaveAttribute('data-live', '');
  await play.press('Enter');
  await expect(stage).toHaveAttribute('data-paused', '');
  async function verifyLandmarks() {
    const pixels = await capture();
    for (const [i, patch] of pixels.entries()) {
      const difference = patch.reduce((sum, value, j) => sum + Math.abs(value - cover[i][j]), 0);
      // Allow paper grain, WebP compression and differences in antialiasing.
      expect(difference / patch.length).toBeLessThan(12);
    }
  }
  await verifyLandmarks();
  await page.locator('[data-stop="6"]').press('Enter');
  await expect(page.locator('#ink-world')).toHaveAttribute('data-progress', '1.000');
  await page.locator('[data-stop="0"]').press('Enter');
  await expect(page.locator('#ink-world')).toHaveAttribute('data-progress', '0.000');
  await verifyLandmarks();
});

// Keep the desktop layout and real WebGL for animation input tests. A CPU
// renderer can otherwise spend seconds on each frame at desktop resolution.
// The separate landmark comparisons above still render at full density.
const cpuRendering = process.env.LIBGL_ALWAYS_SOFTWARE === '1';
const journey = cpuRendering ? test.extend({ deviceScaleFactor: 0.5 }) : test;
const atScene = (canvas, index) =>
  expect
    .poll(() => canvas.evaluate((element) => Number(element.dataset.progress)), { timeout: 30_000 })
    .toBeCloseTo(index / 6, 2);

journey('ink travels along the water, supports pausing, then hands reading to the normal blog', async ({
  page,
  reader,
}) => {
  // Software WebGL may compile the scene twice on the trip to an essay and back.
  test.slow();
  const { url, configure, resources } = reader;
  const { state } = await configure('activate', 'ink');
  test.skip(state.paperOnly, 'The paper build includes a still ink scroll');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1080, height: 720 });
  await page.goto(url + '/');
  const stage = page.locator('.ink-journey');
  const canvas = page.locator('#ink-world');
  await expect(stage).toHaveAttribute('data-live', '');
  await expect(canvas).toHaveCSS('opacity', '1');
  expect(await canvas.evaluate((c) => !!c.getContext('webgl2') && c.width > 400)).toBeTruthy();
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('心若有所向往，何惧道阻且长。');
  // A tap on the water must leave the scroll position alone.
  await page.mouse.click(445, 582);
  await expect(canvas).toHaveAttribute('data-progress', '0.000');
  const advance = page.locator('.ink-advance');
  await expect(advance).toBeInViewport();
  await expect(page.locator('#ink-stops [data-stop]')).toHaveCount(7);
  expect(await stage.evaluate((el) => el.offsetHeight / innerHeight)).toBeGreaterThan(11);
  await advance.click();
  await atScene(canvas, 1);
  if ((await stage.getAttribute('data-paused')) === null)
    await page.getByRole('button', { name: '暂停画面' }).click();
  await expect(stage).toHaveAttribute('data-paused', '');
  await advance.click();
  await expect(canvas).toHaveAttribute('data-progress', '0.333');
  await page.locator('[data-stop="6"]').click();
  await expect(canvas).toHaveAttribute('data-progress', /^1\.00/);
  await expect(advance).toContainText('回到卷首');
  await advance.click();
  await expect(canvas).toHaveAttribute('data-progress', '0.000');
  await page.getByRole('button', { name: '继续画面' }).click();
  await expect(stage).not.toHaveAttribute('data-paused', '');
  await page.locator('#theme-toggle-btn').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('.ink-view').click();
  await expect(page.locator('.ink-front')).toHaveCSS('opacity', '0');
  await page.keyboard.press('Escape');
  await expect(page.locator('.ink-front')).toHaveCSS('opacity', '1');
  await page.locator('.ink-read').click();
  await expect(page.locator('#ink-reading')).toBeFocused();
  const before = await page
    .locator('.reader-posts')
    .first()
    .evaluate((el) => el.getBoundingClientRect().top);
  await expect(page.locator('.reader-post').first()).toBeInViewport();
  await page.locator('.reader-post').first().click();
  await expect(page.locator('#essay-prose')).toBeVisible();
  await expect(canvas).toHaveCount(0);
  // Astro swaps the DOM before the view transition finishes. Going back
  // during the swap can cancel the transition on a slow compositor.
  await expect(page.locator('html[data-astro-transition]')).toHaveCount(0);
  await page.goBack();
  await expect(page.locator('.reader-post').first()).toBeInViewport();
  await expect
    .poll(() =>
      page
        .locator('.reader-posts')
        .first()
        .evaluate((el) => el.getBoundingClientRect().top)
    )
    .toBeCloseTo(before, -1);
  await expect(page.locator('html[data-astro-transition]')).toHaveCount(0);
  await page.locator('.reader-brand').click();
  await expect(page.locator('#ink-world')).toHaveAttribute('data-progress', /^0\.00/);
  await expect(page.locator('#ink-world')).toHaveCount(1);
  expect(resources.some((r) => r.includes('/lettra/models/'))).toBeFalsy();
  expect(errors).toEqual([]);
});

test('portrait ink respects reduced motion, custom inscriptions, mobile navigation and block visibility', async ({
  page,
  reader,
}) => {
  const { url, configure, resources } = reader;
  await configure('save', 'ink', {
    heroTitle: '江流天地外，山色有无中。',
    heroSubtitle: '江口小记',
    home: ['intro', 'posts'],
  });
  await configure('activate', 'ink');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(url + '/');
  await poster(page);
  await expect(page.locator('.ink-line')).toHaveCount(2);
  await expect(page.locator('.ink-colophon')).toContainText('江口小记');
  await expect(page.locator('.ink-advance')).toBeHidden();
  await expect(page.locator('.ink-read')).toBeInViewport();
  await expect(page.locator('.ink-day img')).toHaveJSProperty('complete', true);
  expect(await page.locator('.ink-day img').evaluate((i) => i.currentSrc)).toContain('portrait.webp');
  await fits(page);
  await page.locator('#theme-toggle-btn').click();
  await poster(page, 'night');
  await page.locator('.reader-menu summary').click();
  await page.locator('.reader-menu-list a[href="/posts"]').click();
  await expect(page.locator('.reader-archive')).toHaveAttribute('data-archive', 'grid');
  await fits(page);
  await configure('save', 'ink', { home: ['posts'] });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(url + '/');
  await expect(page.locator('.ink-journey,#ink-world')).toHaveCount(0);
  await expect(page.locator('.reader-post').first()).toBeInViewport();
  expect(inkResources(resources)).toEqual([]);
});

test('with no WebGL2, ink keeps static art, a readable heading and a working shortcut', async ({
  page,
  reader,
}) => {
  await reader.configure('save', 'ink', { heroTitle: 'Field notes, mountains and rivers' });
  await reader.configure('activate', 'ink');
  await page.addInitScript(() =>
    Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined })
  );
  await page.goto(reader.url + '/');
  await poster(page);
  await expect(page.locator('.ink-view')).toBeVisible();
  await expect(page.locator('.ink-still')).toBeHidden();
  await expect(page.locator('.ink-advance')).toBeHidden();
  await expect(page.locator('.ink-front')).toHaveAttribute('data-form', 'horizontal');
  await expect(page.locator('.ink-journey')).not.toHaveAttribute('data-live', '');
  expect(inkResources(reader.resources)).toEqual([]);
  await page.locator('.ink-read').click();
  await expect(page.locator('#ink-reading')).toBeInViewport();
});

test('ink preview leaves controls free and restores the static panorama on context loss', async ({
  page,
  reader,
}) => {
  const { url, configure } = reader;
  const { state } = await configure('activate', 'minimal');
  test.skip(state.paperOnly, 'There is no WebGL context in the paper edition');
  const { previewUrl } = await configure('preview', 'ink');
  await page.setViewportSize({ width: 390, height: 844 });
  // The preview is deliberately bound to the request fixture's private login.
  const { cookies } = await reader.cookies();
  await page.context().addCookies(cookies);
  await page.goto(url + previewUrl);
  const stage = page.locator('.ink-journey');
  await expect(stage).toHaveAttribute('data-live', '');
  const controls = await page.locator('.ink-controls').boundingBox();
  const banner = await page.locator('#theme-preview').boundingBox();
  expect(controls.y + controls.height).toBeLessThanOrEqual(banner.y);
  await page.locator('.ink-still').click();
  await page.locator('#ink-world').evaluate((canvas) => canvas.dispatchEvent(new Event('webglcontextlost')));
  await expect(stage).not.toHaveAttribute('data-live', '');
  await poster(page);
  await expect(page.locator('.ink-still')).toBeHidden();
  await page.locator('[data-leave-preview]').click();
  await expect(page.locator('html')).toHaveAttribute('data-lumen-theme', 'minimal');
});

journey('seven ink scenes support direct jumps, boat steering, feeding, rainfall, bell and private wishes', async ({
  page,
  reader,
}) => {
  const { url, configure, resources } = reader;
  const { state } = await configure('activate', 'ink');
  test.skip(state.paperOnly, 'The interactive scenes require the full build.');
  // Keep the whole interaction sequence in one session. On CPU runners
  // navigating to the temple alone can take more than two minutes.
  if (cpuRendering) test.setTimeout(4 * 60_000);
  else test.slow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const writes = [];
  page.on('request', (r) => {
    if (r.method() === 'POST') writes.push(r.postData() || '');
  });
  await page.setViewportSize({ width: 1210, height: 800 });
  await page.goto(url + '/');
  const stage = page.locator('.ink-journey');
  const canvas = page.locator('#ink-world');
  const act = page.locator('.ink-act');
  await expect(stage).toHaveAttribute('data-live', '');
  await expect(act).toHaveText('拂松惊雁');
  await act.click();
  await page.locator('.ink-sound').click();
  await expect(page.locator('.ink-sound')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('.ink-tour').click();
  await expect(stage).toHaveAttribute('data-touring', '');
  await page.mouse.wheel(0, 200);
  await expect(stage).not.toHaveAttribute('data-touring', '');
  for (const [index, title] of [
    [1, '撑篙'],
    [2, '投饵'],
    [3, '唤雨'],
    [4, '撞钟'],
    [5, '放灯'],
  ]) {
    await page.locator('#ink-stops [data-stop="' + index + '"]').click();
    await atScene(canvas, index);
    await expect(stage).toHaveAttribute('data-chapter', String(index));
    await expect(act).toHaveText(title);
    if (index === 1) {
      await page.mouse.move(554, 518);
      await page.mouse.down();
      await page.mouse.move(718, 517, { steps: 7 });
      await expect(stage).toHaveAttribute('data-dragging', '');
      await page.mouse.up();
      await expect(stage).not.toHaveAttribute('data-dragging', '');
    }
    if (index === 2) await page.mouse.click(506, 370);
    if (index === 5) {
      const input = page.locator('#ink-wish-input');
      await input.fill('只在本机的祝愿');
      await input.press('Enter');
      await expect(input).toHaveValue('');
      await expect(page.locator('.ink-feedback')).toHaveText('灯已升空');
      expect(writes.some((body) => body.includes('只在本机的祝愿'))).toBeFalsy();
      expect(resources.some((r) => decodeURI(r).includes('只在本机的祝愿'))).toBeFalsy();
    } else await act.click();
    if (index === 3) {
      await expect(act).toHaveText('收雨');
      await act.click();
      await expect(act).toHaveText('唤雨');
    }
  }
  await expect(page.locator('[aria-current=step]')).toHaveCount(1);
  await page.keyboard.press('ArrowLeft');
  await expect(stage).toHaveAttribute('data-chapter', '4', { timeout: 30_000 });
  await page.locator('.ink-read').click();
  await expect(page.locator('#ink-reading')).toBeFocused();
  expect(errors).toEqual([]);
});

test('touch-sized chapter picker and writing desk map strokes to the page and export only the artwork', async ({
  page,
  reader,
}) => {
  const { state } = await reader.configure('activate', 'ink');
  test.skip(state.paperOnly, 'The paper build has no drawing desk.');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(reader.url + '/');
  const stage = page.locator('.ink-journey');
  await expect(stage).toHaveAttribute('data-live', '');
  await fits(page);
  const picker = page.locator('.ink-picker');
  await picker.click();
  await expect(picker).toHaveAttribute('aria-expanded', 'true');
  await page.locator('#ink-stops [data-stop="6"]').click();
  await expect(picker).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#ink-world')).toHaveAttribute('data-progress', '1.000');
  await page.locator('.ink-act').click();
  await expect(stage).toHaveAttribute('data-nib', '');
  await expect(page.locator('.ink-writer')).toBeVisible();
  // 1120svh is fractional at this height. Keep the desk pinned through the last pixel.
  expect(
    await page.locator('.ink-scroll').evaluate((el) => el.getBoundingClientRect().top)
  ).toBeGreaterThanOrEqual(-0.01);
  const undo = page.locator('[data-sheet=undo]'),
    redo = page.locator('[data-sheet=redo]');
  await expect(undo).toBeDisabled();
  await page.mouse.move(139, 426);
  await page.mouse.down();
  await page.mouse.move(275, 437, { steps: 10 });
  await page.mouse.up();
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeDisabled();
  await expect(redo).toBeEnabled();
  await redo.click();
  await page.locator('[data-tool=red]').click();
  await page.mouse.click(202, 484);
  await page.locator('[data-tool=stamp]').click();
  await page.mouse.click(102, 388);
  const download = page.waitForEvent('download');
  await page.locator('[data-sheet=save]').click();
  const image = await download;
  expect(image.suggestedFilename()).toBe('烟岚渡-笔墨.png');
  const { data, info } = await sharp(await image.path())
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect([info.width, info.height]).toEqual([1500, 1000]);
  let black = 0,
    red = 0;
  for (let i = 0; i < data.length; i += 3) {
    if (data[i] < 80 && data[i + 1] < 80) black++;
    if (data[i] > 130 && data[i + 1] < 100) red++;
  }
  expect(black).toBeGreaterThan(500);
  expect(red).toBeGreaterThan(3000);
  await page.locator('[data-sheet=clear]').click();
  await expect(page.locator('[data-sheet=clear]')).toHaveText('确认清空');
  await page.locator('[data-sheet=clear]').click();
  await expect(undo).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(stage).not.toHaveAttribute('data-writing', '');
  await expect(page.locator('.ink-read')).toBeVisible();
  expect(errors).toEqual([]);
});

test('ink keeps the current scene, drawing surface and reading position across rotation', async ({
  page,
  reader,
}) => {
  const { state } = await reader.configure('activate', 'ink');
  test.skip(state.paperOnly, 'The paper build has no moving camera.');
  const portrait = { width: 390, height: 844 };
  const landscape = { width: 844, height: 390 };
  await page.setViewportSize(portrait);
  await page.goto(reader.url + '/');
  const stage = page.locator('.ink-journey');
  const action = page.locator('.ink-act');
  const canvas = page.locator('#ink-world');
  const scrollPosition = () =>
    stage.evaluate(
      (node) =>
        -node.getBoundingClientRect().top /
        (node.offsetHeight - node.querySelector('.ink-scroll').offsetHeight)
    );
  await expect(stage).toHaveAttribute('data-live', '');

  // The caption arrives just before the bell enters the frame.
  await stage.evaluate((node) => {
    const path = node.offsetHeight - node.querySelector('.ink-scroll').offsetHeight;
    scrollTo({ top: scrollY + node.getBoundingClientRect().top + path * 0.59, behavior: 'instant' });
  });
  await expect(action).toHaveText('撞钟');
  await action.click();
  await expect(canvas).toHaveAttribute('data-progress', '0.667');
  for (const size of [landscape, portrait]) {
    await page.setViewportSize(size);
    await expect.poll(scrollPosition).toBeCloseTo(4 / 6, 3);
    await expect(stage).toHaveAttribute('data-chapter', '4');
  }
  await page.locator('.ink-picker').click();
  await page.locator('[data-stop="6"]').click();
  await expect(canvas).toHaveAttribute('data-progress', '1.000');
  await action.click();
  await expect(stage).toHaveAttribute('data-nib', '');
  await page.mouse.click(187, 414);
  for (const size of [landscape, portrait]) {
    await page.setViewportSize(size);
    await expect.poll(scrollPosition).toBeCloseTo(1, 3);
    await expect(stage).toHaveAttribute('data-writing', '');
    await expect(page.locator('[data-sheet="undo"]')).toBeEnabled();
  }
  await page.keyboard.press('Escape');
  await page.locator('.ink-read').click();
  const intro = page.locator('#ink-reading');
  await expect(intro).toBeFocused();
  for (const size of [landscape, portrait]) {
    await page.setViewportSize(size);
    await expect(intro).toBeInViewport();
  }
});

journey('ink travels over the mountain in either direction and yields to a manual scroll', async ({
  page,
  reader,
}) => {
  const { state } = await reader.configure('activate', 'ink');
  test.skip(state.paperOnly, 'The paper build shows the still cover.');
  test.slow();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 1100, height: 714 });
  // Start playback explicitly. The low-frame-rate safeguard can pause
  // unattended animation on software WebGL before the first flight.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(reader.url + '/');
  await page.getByRole('button', { name: '开启动画' }).click();
  const root = page.locator('.ink-journey');
  const world = page.locator('#ink-world');
  const advance = page.locator('.ink-advance');
  const caption = page.locator('.ink-caption');
  await expect(root).toHaveAttribute('data-live', '');
  await page.locator('[data-stop="4"]').click();
  await atScene(world, 4);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(root).not.toHaveAttribute('data-paused', '');
  await advance.click();
  await expect(root).toHaveAttribute('data-flying', '');
  await expect(caption).toBeHidden();
  await page.mouse.wheel(0, 32);
  await expect(root).not.toHaveAttribute('data-flying', '');
  const midway = await world.evaluate((e) => Number(e.dataset.progress));
  expect(midway).toBeGreaterThan(4 / 6);
  expect(midway).toBeLessThan(5 / 6);
  await page.locator('[data-stop="5"]').click();
  await expect(world).toHaveAttribute('data-progress', '0.833', { timeout: 30_000 });
  await page.locator('#ink-wish-input').fill('望山');
  await page.locator('.ink-act').click();
  await expect(page.locator('.ink-feedback')).toHaveText('灯已升空');
  await advance.click();
  await expect(root).toHaveAttribute('data-flying', '');
  await expect(caption).toBeHidden();
  await expect(world).toHaveAttribute('data-progress', '1.000', { timeout: 30_000 });
  await expect(page.locator('.ink-act')).toHaveText('提笔');
  await page.keyboard.press('ArrowLeft');
  await expect(root).toHaveAttribute('data-flying', '');
  await expect(world).toHaveAttribute('data-progress', '0.833', { timeout: 30_000 });
  await expect(caption).toBeVisible();
  // The chapter label changes before the summit. A user who has stopped
  // here can continue towards the study without rushing over the mountain.
  await root.evaluate((node) => {
    const path = node.offsetHeight - node.querySelector('.ink-scroll').offsetHeight;
    scrollTo({ top: scrollY + node.getBoundingClientRect().top + path * (4.61 / 6), behavior: 'instant' });
  });
  await atScene(world, 4.61);
  await expect(advance).toContainText('回到书斋');
  await advance.click();
  await expect(root).toHaveAttribute('data-flying', '');
  await page.locator('.ink-read').click();
  await expect(root).not.toHaveAttribute('data-flying', '');
  await expect(page.locator('#ink-reading')).toBeFocused();
  expect(errors).toEqual([]);
});
