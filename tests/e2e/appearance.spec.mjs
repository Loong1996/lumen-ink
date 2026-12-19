import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { readThemeZip, writeThemeZip } from '../../scripts/theme-package.mjs';
import { startSite } from '../fixture.mjs';

let site;
let errors;
const packageId = 'river-notes';

test.beforeEach(async ({ page, context }) => {
  site = await startSite({ profile: true });
  errors = [];
  context.on('page', (child) => child.on('pageerror', (err) => errors.push(err.message)));
  page.on('pageerror', (err) => errors.push(err.message));
  await context.route('**/*', (route) =>
    route
      .request()
      .url()
      .startsWith(site.origin + '/')
      ? route.continue()
      : route.abort()
  );
});

test.afterEach(async () => {
  await site?.close();
  expect(errors).toEqual([]);
});

async function login(page) {
  const res = await page.request.post(site.origin + '/api/studio', {
    data: { action: 'login', password: site.password },
  });
  expect(res.ok()).toBeTruthy();
}
async function open(page, section = 'library') {
  await login(page);
  await page.goto(site.origin + '/studio#tab-appearance/' + section);
  await expect(page.locator('#appearance-' + section)).toBeVisible();
}
async function state(page) {
  const res = await page.request.get(site.origin + '/api/themes');
  return (await res.json()).state;
}
const card = (page, id) => page.locator('#tab-appearance [data-theme-id="' + id + '"]');
const current = (page) => page.locator('#appearance-current article');
async function section(page, name) {
  const select = page.locator('#appearance-section');
  if (await select.isVisible()) await select.selectOption(name);
  else await page.locator('[data-appearance-target="' + name + '"]').click();
  await expect(page.locator('#appearance-' + name)).toBeVisible();
}
async function confirm(page) {
  await expect(page.locator('#studio-confirm')).toBeVisible();
  await page.click('#confirm-action');
  await expect(page.locator('#studio-confirm')).toBeHidden();
}
async function manage(page, id) {
  const details = card(page, id).locator('details');
  if (!(await details.evaluate((el) => el.hasAttribute('open')))) await details.locator('summary').click();
  return details;
}
async function save(page) {
  await page.click('#appearance-save');
  await expect(page.locator('#appearance-editor .save-state')).toContainText('已保存');
}
async function activate(page, id) {
  await card(page, id).locator('[data-theme-action=activate]').click();
  await confirm(page);
  await expect(current(page)).toHaveAttribute('data-theme-id', id);
}
async function zip(version = '1.0.0', accent = '#893522') {
  const pic = await sharp({ create: { width: 8, height: 6, channels: 3, background: accent } })
    .png()
    .toBuffer();
  const manifest = {
    themeApi: 1,
    id: packageId,
    name: '河畔手记',
    version,
    engine: 'minimal',
    author: 'Lumen Ink 测试',
    preview: 'preview.png',
    defaults: { accent, cover: 'assets/river.png', home: ['intro', 'posts'] },
  };
  const images = new Map([
    ['preview.png', pic],
    ['assets/river.png', pic],
  ]);
  return {
    name: packageId + '.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(await writeThemeZip(manifest, images)),
  };
}
function json(data) {
  return { name: 'settings.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) };
}
async function sendFile(page, file, success = true) {
  await page.setInputFiles('#appearance-file', file);
  await page.click('#appearance-file-form [type=submit]');
  if (success) await expect(page.locator('#appearance-file-dialog')).toBeHidden();
  else await expect(page.locator('#appearance-file-dialog [role=alert]')).toBeVisible();
}
async function download(page, target) {
  const next = page.waitForEvent('download');
  await target.click();
  const file = await next;
  return readFile(await file.path());
}

test('appearance stays private, loads on demand and preserves work across navigation', async ({ page }) => {
  const targets = [];
  page.on('request', (r) => targets.push(r.url()));
  await page.goto(site.origin + '/studio#tab-appearance/design');
  await expect(page.locator('#tab-appearance')).toHaveCount(0);
  expect(targets.filter((s) => s.includes('/api/themes'))).toEqual([]);
  await login(page);
  await page.goto(site.origin + '/studio#tab-post');
  // The URL change above only replaces the fragment on the sign-in page.
  await page.reload();
  await page.fill('#post-title', '留在编辑器的文字');
  expect(targets.filter((s) => s.includes('/api/themes'))).toEqual([]);
  await page.click('[data-tab-target="tab-appearance"]');
  await expect(current(page)).toBeVisible();
  expect(targets.filter((s) => s.includes('/api/themes'))).toHaveLength(1);
  await expect(current(page).locator('img')).toHaveJSProperty('complete', true);
  await page.locator('[data-appearance-target="library"]').press('ArrowRight');
  await expect(page.locator('[data-appearance-target="design"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#appearance-design')).toBeVisible();
  await page.selectOption('#appearance-target', 'folio');
  await page.fill('#appearance-accent', '#304567');
  await page.selectOption('#appearance-target', 'minimal');
  await expect(page.locator('#appearance-accent')).not.toHaveValue('#304567');
  await page.click('[data-tab-target=tab-post]');
  await expect(page.locator('#post-title')).toHaveValue('留在编辑器的文字');
  await page.click('[data-tab-target=tab-appearance]');
  await page.selectOption('#appearance-target', 'folio');
  await expect(page.locator('#appearance-accent')).toHaveValue('#304567');
  await page.click('#appearance-revert');
  await expect(page.locator('#appearance-save')).toBeDisabled();
  await section(page, 'developer');
  await expect(page.locator('#appearance-example')).toContainText('theme:check -- themes/my-theme');
  await page.goBack();
  await expect(page.locator('#appearance-design')).toBeVisible();
});

test('preview uses unsaved settings in a separate owner-only tab before switching themes', async ({
  page,
}) => {
  await open(page);
  const initial = await state(page);
  await card(page, 'folio').locator('[data-theme-action=edit]').click();
  await page.fill('#appearance-accent', '#294baf');
  await page.fill('#appearance-darkAccent', '#abc123');
  await page.fill('#appearance-width', '1040');
  await page.fill('#appearance-radius', '18');
  await page.check('#appearance-design input[value=mono]');
  await page.click('[data-live-mode=dark]');
  await expect(page.locator('#appearance-paper')).toHaveAttribute('data-font', 'mono');
  await section(page, 'layout');
  await page.fill('#appearance-title', '未发布的主题标题');
  await page.fill('#appearance-subtitle', '独立预览');
  await page.check('#appearance-layout input[value=list]');
  await page.fill('#appearance-limit', '3');
  await page.uncheck('#appearance-layout [name=showSummary]');
  await page.uncheck('#appearance-layout [name=showToc]');
  await page.locator('[data-block=posts] [data-move="-1"]').click();
  await page.locator('[data-block=notes] input').uncheck();
  await section(page, 'menu');
  await page.locator('#appearance-links [data-label]').first().fill('起点');
  await page.selectOption('#appearance-preset', '/privacy');
  await page.click('#appearance-add-link');
  await page.locator('#appearance-links [data-label]').last().press('Alt+ArrowUp');
  await section(page, 'css');
  await page.getByRole('button', { name: '插入标题字距示例' }).click();
  await expect(page.locator('#appearance-styles')).toHaveValue(/h2 \{ letter-spacing: .04em;/);
  const waitPreview = page.waitForEvent('popup');
  await page.click('#appearance-editor [data-theme-action=preview]');
  const child = await waitPreview;
  await expect(child.locator('html')).toHaveAttribute('data-lumen-theme', 'folio');
  await expect(child.locator('#theme-preview')).toBeVisible();
  await expect(child.locator('body')).toContainText('未发布的主题标题');
  expect(await child.evaluate(() => window.opener)).toBeNull();
  const anonymous = await (await fetch(child.url())).text();
  expect(anonymous).not.toContain('未发布的主题标题');
  await child.close();
  expect((await state(page)).revision).toBe(initial.revision);
  await save(page);
  const saved = await state(page);
  const options = saved.themes.find((t) => t.id === 'folio').options;
  expect(saved.active).toBe(initial.active);
  expect(options).toMatchObject({
    accent: '#294baf',
    darkAccent: '#abc123',
    width: 1040,
    radius: 18,
    font: 'mono',
    archive: 'list',
    postLimit: 3,
    heroTitle: '未发布的主题标题',
    heroSubtitle: '独立预览',
    showSummary: false,
    showToc: false,
  });
  expect(options.home[0]).toBe('posts');
  expect(options.home).not.toContain('notes');
  expect(options.menu[0].label).toBe('起点');
  expect(options.menu.at(-2).href).toBe('/privacy');
  expect(options.css).toContain('letter-spacing');
  await section(page, 'library');
  await activate(page, 'folio');
  const home = await (await fetch(site.origin + '/')).text();
  expect(home).toContain('未发布的主题标题');
  expect(home).toContain('起点');
  await page.locator('[data-theme-action=previous]').click();
  await confirm(page);
  await expect(current(page)).toHaveAttribute('data-theme-id', initial.active);
  await card(page, 'folio').locator('[data-theme-action=edit]').click();
  await expect(page.locator('#appearance-accent')).toHaveValue('#294baf');
});

test('install, transfer settings, update, roll back and uninstall a real ZIP', async ({ page }) => {
  await open(page);
  const initial = await state(page);
  await page.click('#appearance-install');
  await sendFile(
    page,
    { name: 'bad.zip', mimeType: 'application/zip', buffer: Buffer.from('invalid') },
    false
  );
  await sendFile(page, await zip());
  await expect(current(page)).toHaveAttribute('data-theme-id', initial.active);
  const installed = card(page, packageId);
  await expect(installed).toBeVisible();
  await expect(installed.locator('img')).toHaveJSProperty('complete', true);
  expect(
    await installed.locator('img').evaluate((img) => img instanceof HTMLImageElement && img.naturalWidth)
  ).toBe(8);
  await page.fill('#appearance-search', '河畔');
  await expect(page.locator('#appearance-count')).toHaveText('1');
  const details = await manage(page, packageId);
  const config = JSON.parse((await download(page, details.locator('[data-settings-export]'))).toString());
  expect(config.id).toBe(packageId);
  const exported = await readThemeZip(await download(page, details.locator('[data-zip-export]')));
  expect(exported.manifest.id).toBe(packageId);
  expect(exported.assets.has('assets/river.png')).toBe(true);
  await details.locator('[data-theme-action=import]').click();
  await sendFile(page, json({ ...config, id: 'another-theme' }), false);
  config.options.heroTitle = '从配置恢复';
  await sendFile(page, json(config));
  await activate(page, packageId);
  await installed.locator('[data-theme-action=edit]').click();
  await section(page, 'layout');
  await expect(page.locator('#appearance-title')).toHaveValue('从配置恢复');
  await expect(page.locator('#appearance-cover')).toHaveValue('assets/river.png');
  await section(page, 'library');
  await manage(page, packageId);
  await expect(details.locator('[data-theme-action=uninstall]')).toBeHidden();
  await details.locator('[data-theme-action=update]').click();
  await sendFile(page, await zip(), false);
  await sendFile(page, await zip('1.2.0', '#119966'));
  await expect(installed.locator('[data-version]')).toHaveText('1.2.0');
  await manage(page, packageId);
  await details.locator('[data-theme-action=rollback]').click();
  await confirm(page);
  await expect(installed.locator('[data-version]')).toHaveText('1.0.0');
  const back = (await state(page)).themes.find((t) => t.id === packageId);
  expect(back.options.heroTitle).toBe('从配置恢复');
  await manage(page, packageId);
  await details.locator('[data-theme-action=reset]').click();
  await confirm(page);
  await expect
    .poll(async () => (await state(page)).themes.find((t) => t.id === packageId).options.heroTitle)
    .toBe('');
  await page.locator('[data-theme-action=restore]').click();
  await confirm(page);
  await expect(current(page)).toHaveAttribute('data-theme-id', initial.defaultId);
  await manage(page, packageId);
  await details.locator('[data-theme-action=uninstall]').click();
  await confirm(page);
  await expect(installed).toHaveCount(0);
  expect((await state(page)).themes.some((t) => t.id === packageId)).toBe(false);
});

test('mobile and keyboard controls reorder links and keep invalid edits out of other themes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [768, 1024],
    [930, 700],
    [1180, 780],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    for (const name of ['library', 'design', 'layout', 'menu', 'css', 'developer']) {
      await section(page, name);
      const metrics = await page.locator('#tab-appearance').evaluate((root) => ({
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        small: [...root.querySelectorAll('button')]
          .filter((b) => b.offsetWidth && b.offsetHeight < 44)
          .map((b) => b.textContent),
      }));
      expect(metrics, name + ' ' + width).toEqual({ overflow: false, small: [] });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await section(page, 'layout');
  if (!(await state(page)).paperOnly) await expect(page.locator('#appearance-blocks')).toBeVisible();
  await page.selectOption('#appearance-target', 'washi');
  await expect(page.locator('#appearance-blocks')).toBeHidden();
  await page.selectOption('#appearance-target', 'minimal');
  const blocks = page.locator('#appearance-blocks input:checked');
  while ((await blocks.count()) > 1) await blocks.last().uncheck();
  await blocks.first().click();
  await expect(blocks).toHaveCount(1);
  await section(page, 'menu');
  const urls = page.locator('#appearance-links [data-href]');
  await urls.nth(1).fill('/');
  await section(page, 'css');
  await page.click('#appearance-save');
  await expect(page.locator('#appearance-menu')).toBeVisible();
  await expect(urls.nth(1)).toBeFocused();
  await urls.nth(1).fill('https://example.test/blog');
  await page.locator('#appearance-links [data-move="-1"]').nth(1).click();
  await expect(urls.first()).toHaveValue('https://example.test/blog');
  await page.locator('#appearance-links [data-remove]').last().click();
  await section(page, 'css');
  await page.fill('#appearance-styles', 'p { position:fixed; }');
  await page.click('#appearance-save');
  await expect(page.locator('#appearance-save-error')).toBeVisible();
  expect((await state(page)).themes.find((t) => t.id === 'minimal').options.css).toBe('');
  await page.fill('#appearance-styles', 'p { line-height: 1.9; }');
  await save(page);
  const item = (await state(page)).themes.find((t) => t.id === 'minimal');
  expect(item.options.home).toEqual(['intro']);
  expect(item.options.menu[0].href).toBe('https://example.test/blog');
  expect(item.options.menu.length).toBe(7);
  expect(item.options.css).toBe('p { line-height: 1.9; }');
  await page.reload();
  await expect(page.locator('#appearance-css')).toBeVisible();
});

test('a stale Studio tab preserves its edits for export and never replaces a newer revision', async ({
  page,
}) => {
  await open(page, 'design');
  const first = await state(page);
  await page.selectOption('#appearance-target', 'minimal');
  await page.fill('#appearance-accent', '#226688');
  const newer = await page.request.post(site.origin + '/api/themes', {
    data: { action: 'activate', id: 'minimal', revision: first.revision },
  });
  expect(newer.ok()).toBeTruthy();
  await page.click('#appearance-save');
  await expect(page.locator('#appearance-error')).toBeVisible();
  await expect(page.locator('#appearance-accent')).toHaveValue('#226688');
  await page.click('#appearance-reload');
  await page.click('#cancel-action');
  await expect(page.locator('#appearance-accent')).toHaveValue('#226688');
  await page.locator('.appearance-live summary').click();
  const draft = JSON.parse((await download(page, page.locator('#appearance-local-export'))).toString());
  expect(draft.options.accent).toBe('#226688');
  await page.click('#appearance-reload');
  await confirm(page);
  await expect(page.locator('#appearance-accent')).not.toHaveValue('#226688');
  await expect(page.locator('#appearance-save')).toBeDisabled();
});

test('theme safe mode keeps settings editable and disables previews until the override is removed', async ({
  page,
}) => {
  await open(page);
  await activate(page, 'folio');
  await site.restart({ safeTheme: true });
  await page.reload();
  await expect(page.locator('#appearance-safety')).toContainText('安全模式');
  await expect(current(page).locator('[data-theme-action=preview]')).toBeDisabled();
  await section(page, 'layout');
  await expect(page.locator('#appearance-editor [data-theme-action=preview]')).toBeDisabled();
  await page.fill('#appearance-title', '安全模式下编辑');
  await save(page);
  const safe = await state(page);
  expect(safe.active).toBe('folio');
  expect(await (await fetch(site.origin + '/')).text()).toContain(
    'data-lumen-theme="' + safe.defaultId + '"'
  );
  await site.restart({ safeTheme: false });
  expect(await (await fetch(site.origin + '/')).text()).toContain('安全模式下编辑');
});

test('failed loads can be retried, blocked preview popups offer a working session-only link', async ({
  page,
}) => {
  await login(page);
  await page.addInitScript(() => {
    window.open = () => null;
  });
  await page.route('**/api/themes', (r) => r.abort(), { times: 1 });
  await page.goto(site.origin + '/studio#tab-appearance/library');
  await expect(page.locator('#appearance-error')).toBeVisible();
  await page.click('#appearance-reload');
  await expect(page.locator('#appearance-library')).toBeVisible();
  await card(page, 'minimal').locator('[data-theme-action=preview]').click();
  const preview = page.locator('#appearance-preview-link a');
  await expect(preview).toBeVisible();
  const token = await preview.getAttribute('href');
  expect(new URL(token).origin).toBe(site.origin);
  const owner = await page.request.get(token);
  expect(await owner.text()).toContain('data-lumen-theme="minimal"');
  expect(await (await fetch(token)).text()).not.toContain('data-lumen-theme="minimal"');
  await activate(page, 'minimal');
  await expect(preview).toBeHidden();
});

test('legacy homepage accent changes refresh inherited colors without losing an unsaved layout', async ({
  page,
}) => {
  await open(page, 'design');
  await page.selectOption('#appearance-target', 'washi');
  await page.fill('#appearance-width', '835');
  async function changeAccent(value) {
    await page.click('[data-tab-target=tab-profile]');
    await page.click('[data-setting-target=home]');
    await page.fill('#accent-input', value);
    await page.click('#settings-home button[type=submit]');
    await expect(page.locator('#settings-home .save-state')).toContainText('已保存');
    await page.click('[data-tab-target=tab-appearance]');
    await expect(page.locator('#tab-appearance')).not.toHaveAttribute('aria-busy', 'true');
  }
  await changeAccent('#984326');
  await expect(page.locator('#appearance-accent')).toHaveValue('#984326');
  await expect(page.locator('#appearance-width')).toHaveValue('835');
  await save(page);
  const stored = (await state(page)).themes.find((t) => t.id === 'washi').options;
  expect(stored).toMatchObject({ width: 835, accent: '#984326' });
  await page.fill('#appearance-accent', '#305f9a');
  await changeAccent('#2c6253');
  await expect(page.locator('#appearance-accent')).toHaveValue('#305f9a');
  await save(page);
  await changeAccent('#426589');
  await expect(page.locator('#appearance-accent')).toHaveValue('#305f9a');
  await expect(page.locator('#appearance-save')).toBeDisabled();
});

test('the ink scroll can be customized, previewed and activated from the theme library', async ({ page }) => {
  await open(page);
  const defaults = await state(page);
  expect(defaults.active).toBe(defaults.paperOnly ? 'washi' : 'ink');
  if (defaults.active === 'ink') await activate(page, 'lumen');
  const initial = await state(page);
  const item = card(page, 'ink');
  await expect(item).toContainText('烟岚渡');
  await item.scrollIntoViewIfNeeded();
  await expect.poll(() => item.locator('img').evaluate((image) => image.naturalWidth)).toBeGreaterThan(500);
  await item.locator('[data-theme-action=edit]').click();
  await section(page, 'layout');
  await expect(page.locator('#appearance-ink-help')).toBeVisible();
  await page.fill('#appearance-title', '江上清风，山间明月。');
  const opening = page.waitForEvent('popup');
  await page.click('#appearance-editor [data-theme-action=preview]');
  const preview = await opening;
  await expect(preview.locator('#theme-preview')).toContainText('烟岚渡');
  await expect(preview.locator('.ink-line')).toHaveText(['江上清风', '山间明月']);
  await preview.close();
  expect((await state(page)).active).toBe(initial.active);
  await save(page);
  await section(page, 'library');
  await activate(page, 'ink');
  const home = await (await fetch(site.origin + '/')).text();
  expect(home).toContain('data-lumen-theme="ink"');
  expect(home).toContain('江上清风，山间明月。');
  await page.locator('[data-theme-action=previous]').click();
  await confirm(page);
  await expect(current(page)).toHaveAttribute('data-theme-id', initial.active);
});
