import { test, expect } from '@playwright/test';
import { startSite } from '../fixture.mjs';

let site;
let errors;
test.beforeEach(async ({ page }) => {
  site = await startSite({ profile: true, ignoreEnvUrl: true });
  errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.route('**/*', (route) =>
    route
      .request()
      .url()
      .startsWith(site.origin + '/')
      ? route.continue()
      : route.abort()
  );
  const login = await page.request.post(site.origin + '/api/studio', {
    data: { action: 'login', password: site.password },
  });
  expect(login.ok()).toBeTruthy();
});
test.afterEach(async () => {
  await site?.close();
  expect(errors).toEqual([]);
});
async function go(page, name) {
  const menu = page.locator('#studio-menu-toggle');
  if (await menu.isVisible()) await menu.click();
  await page.locator('[data-tab-target="tab-' + name + '"]').click();
  await expect(page.locator('#tab-' + name)).toBeVisible();
}
async function setting(page, name) {
  const select = page.locator('#setting-section');
  if (await select.isVisible()) await select.selectOption(name);
  else await page.locator('[data-setting-target="' + name + '"]').click();
  await expect(page.locator('#settings-' + name)).toBeVisible();
}
async function open(page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await page.goto(site.origin + '/studio');
  await expect(page.locator('#tab-post')).toBeVisible();
}
async function confirm(page) {
  await expect(page.locator('#studio-confirm')).toBeVisible();
  await page.locator('#confirm-action').click();
}
test('studio keeps editing controls reachable across desktop, tablet and phone layouts', async ({ page }) => {
  const loads = [];
  page.on('request', (r) => loads.push(r.url()));
  await open(page, 390, 844);
  expect(loads.some((url) => /three-core|three-renderer|\.glb|fonts\.googleapis/.test(url))).toBe(false);
  await expect(page.locator('#post-title')).toBeInViewport();
  await expect(page.locator('#post-content')).toBeInViewport();
  for (const size of [
    [390, 844],
    [320, 568],
    [568, 320],
    [768, 1024],
    [900, 700],
    [1180, 780],
    [1440, 900],
  ]) {
    const [width, height] = size;
    await page.setViewportSize({ width, height });
    const toggle = page.locator('[data-open-list="tab-post"]');
    if (width < 1180) await toggle.click();
    const edit = page.locator('.edit-post-btn').first();
    await expect(edit).toBeVisible();
    expect((await edit.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await edit.click();
    await expect(page.locator('#post-id')).not.toHaveValue('');
    for (const name of [
      'post',
      'note',
      'friend',
      'project',
      'curation',
      'timeline',
      'comment',
      'visitors',
      'profile',
    ]) {
      await go(page, name);
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      expect(fits, name + ' at ' + width).toBe(true);
    }
    for (const category of ['identity', 'home', 'site', 'social', 'ai', 'sponsor', 'features', 'security']) {
      await setting(page, category);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        category + ' at ' + width
      ).toBe(true);
    }
    await go(page, 'post');
  }
});

test('all content types edit in place, preserve unsaved input in other tabs, and respect delete cancellation', async ({
  page,
}) => {
  await open(page);
  await page.locator('#post-title').fill('编辑中的新稿');
  for (const [kind, key] of [
    ['note', 'title'],
    ['project', 'name'],
    ['curation', 'title'],
    ['timeline', 'title'],
  ]) {
    await go(page, kind);
    const panel = page.locator('#tab-' + kind);
    const entries = panel.locator('.entry-row');
    const count = await entries.count();
    await entries.first().locator('[data-edit-entry]').click();
    const form = panel.locator('form');
    if (kind === 'curation') await expect(form.locator('[name=rating]')).toHaveValue('0');
    const next = '更新后的' + kind;
    await form.locator('[name=' + key + ']').fill(next);
    await form.locator('button[type=submit]').click();
    await expect(entries.filter({ hasText: next })).toHaveCount(1);
    await expect(entries).toHaveCount(count);
    await entries.first().locator('.del-btn').click();
    await page.locator('#cancel-action').click();
    await expect(entries).toHaveCount(count);
  }
  await go(page, 'post');
  await expect(page.locator('#post-title')).toHaveValue('编辑中的新稿');
  await go(page, 'note');
  const form = page.locator('#note-editor-form');
  await form.locator('[name=title]').fill('安静的记录');
  await form.locator('[name=content]').fill('为自己保留的一行字');
  await form.locator('[name=is_private]').check();
  await form.getByRole('button', { name: '保存私密手记' }).click();
  const row = page.locator('#note-list-box .entry-row').filter({ hasText: '安静的记录' });
  await expect(row).toHaveText(/仅自己可见/);
  const ownerPage = await page.request.get(site.origin + '/notes');
  expect(ownerPage.headers()['cache-control']).toContain('no-store');
  expect(await ownerPage.text()).toContain('为自己保留的一行字');
  expect(await (await fetch(site.origin + '/notes')).text()).not.toContain('为自己保留的一行字');
  await row.locator('[data-edit-entry]').click();
  await form.locator('[name=is_private]').uncheck();
  await form.locator('[type=submit]').click();
  await confirm(page);
  await expect(row).toContainText('公开');
  expect(await (await fetch(site.origin + '/notes')).text()).toContain('为自己保留的一行字');
  await row.locator('.del-btn').click();
  await confirm(page);
  await expect(row).toHaveCount(0);
});

test('settings stay independent across pages and survive reload without writing unrelated fields', async ({
  page,
}) => {
  await open(page, 390, 844);
  await go(page, 'profile');
  const owner = page.locator('[name=owner_name]');
  await owner.fill('尚未保存的昵称');
  await setting(page, 'site');
  await page.locator('[name=brand_title]').fill('树下小站');
  await page.locator('[name=site_url]').fill('https://reader.test/path');
  await page.locator('#settings-site button[type=submit]').click();
  await expect(page.locator('#settings-site [role=alert]')).toContainText('根域名');
  await page.locator('[name=site_url]').fill('https://reader.test');
  await page.locator('#settings-site button[type=submit]').click();
  await expect(page.locator('#settings-site .save-state')).toContainText('已保存');
  await setting(page, 'identity');
  await expect(owner).toHaveValue('尚未保存的昵称');
  const html = await (await page.request.get(site.origin + '/')).text();
  expect(html).toContain('树下小站');
  expect(html).not.toContain('尚未保存的昵称');
  await page.locator('#settings-identity [type=reset]').click();
  await expect(owner).toHaveValue('Loong');
  await owner.fill('松风');
  await page.locator('#settings-identity [type=submit]').click();
  await expect(page.locator('#sidebar-avatar-shortcut span')).toHaveText('松风');
  await setting(page, 'features');
  const toggle = page.getByRole('switch', { name: '友链申请' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await page.reload();
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await setting(page, 'identity');
  await expect(owner).toHaveValue('松风');
  await setting(page, 'ai');
  const marker = 'demo-only-do-not-send';
  await page.locator('#ai-api-key-ui').fill(marker);
  await page.locator('#settings-ai button[type=submit]').click();
  await expect(page.locator('#key-note')).toContainText('加密');
  await expect(page.locator('#ai-api-key-ui')).toHaveValue('');
  await page.reload();
  await expect(page.locator('#key-note')).toBeVisible();
  expect(await page.content()).not.toContain(marker);
  await page.locator('#clear-ai-key').check();
  await page.locator('#settings-ai button[type=submit]').click();
  await confirm(page);
  await expect(page.locator('#key-note')).toBeHidden();
});

test('pending friends can be edited, filtered, approved, withdrawn and rejected from a phone', async ({
  page,
}) => {
  const response = await page.request.post(site.origin + '/api/friends', {
    data: { name: '春天的来信', url: 'https://spring.test' },
  });
  expect(response.ok()).toBeTruthy();
  await open(page, 390, 844);
  await go(page, 'friend');
  const listSwitcher = page.locator('[data-open-list="tab-friend"]');
  await expect(page.locator('#friend-filter-status')).toBeVisible();
  await page.locator('#friend-filter-status').selectOption('status:pending');
  const row = page.locator('#friend-list-box .entry-row').first();
  await row.locator('[data-edit-entry]').click();
  await page.locator('#friend-editor-form [name=name]').fill('春天的回信');
  await page.locator('#friend-editor-form [type=submit]').click();
  await expect(page.locator('#friend-editor-form [name=name]')).toHaveValue('');
  await listSwitcher.click();
  await expect(row).toContainText('春天的回信');
  await expect(row).toContainText('待审核');
  await row.getByRole('button', { name: '通过' }).click();
  await confirm(page);
  await expect(row).toBeHidden();
  expect(await (await page.request.get(site.origin + '/friends')).text()).toContain('春天的回信');
  await page.locator('#friend-filter-status').selectOption('');
  await row.getByRole('button', { name: '撤回' }).click();
  await confirm(page);
  await expect(row).toContainText('待审核');
  expect(await (await page.request.get(site.origin + '/friends')).text()).not.toContain('春天的回信');
  await row.getByRole('button', { name: '拒绝' }).click();
  await confirm(page);
  await expect(row).toHaveCount(0);
});

test('owner replies appear immediately and deleting a thread removes its replies', async ({
  page,
  browser,
}) => {
  const guest = await browser.newContext();
  try {
    const sent = await guest.request.post(site.origin + '/api/comments', {
      data: { target_key: 'guestbook', author: '小鱼', content: '午安', accept: 'yes' },
    });
    expect(sent.ok()).toBeTruthy();
  } finally {
    await guest.close();
  }
  await open(page);
  await go(page, 'comment');
  await page.locator('#comment-list-box').getByRole('button', { name: '通过' }).click();
  await expect(page.locator('#comment-list-box')).toContainText('已公开');
  await page.locator('.admin-reply-btn').first().click();
  await page.fill('#reply-content', '下午好！');
  await page.getByRole('button', { name: '发布回复' }).click();
  await expect(page.locator('#comment-list-box')).toContainText('下午好！');
  await page.locator('.entry-row').filter({ hasText: '午安' }).locator('.del-btn').click();
  await confirm(page);
  await expect(page.locator('#comment-list-box .entry-row')).toHaveCount(0);
});

test('different Studio tabs only save changed fields and explicit logout clears the dashboard', async ({
  page,
}) => {
  await open(page);
  await go(page, 'profile');
  const other = await page.context().newPage();
  await other.goto(site.origin + '/studio#tab-profile/identity');
  await expect(other.locator('#settings-editor-form')).toBeVisible();

  await page.fill('[name=owner_alias]', '山川');
  await page.click('#settings-editor-form [type=submit]');
  await expect(page.locator('#settings-editor-form .save-state')).toHaveText('已保存');
  await other.fill('[name=status_text]', '在山里写作');
  await other.click('#settings-editor-form [type=submit]');
  await expect(other.locator('#settings-editor-form .save-state')).toHaveText('已保存');
  await other.close();

  await page.reload();
  await expect(page.locator('[name=owner_alias]')).toHaveValue('山川');
  await expect(page.locator('[name=status_text]')).toHaveValue('在山里写作');
  await page.fill('[name=status_text]', '未保存的状态');
  await page.click('#studio-logout-btn');
  await page.keyboard.press('Escape');
  await expect(page.locator('#studio-confirm')).toBeHidden();
  await expect(page.locator('[name=status_text]')).toHaveValue('未保存的状态');
  await page.click('#studio-logout-btn');
  await confirm(page);
  await expect(page.locator('#studio-login-form')).toBeVisible();
  await expect(page.locator('#post-editor-form')).toHaveCount(0);
  await page.fill('#login-password', site.password);
  await page.click('#studio-login-form button[type=submit]');
  await expect(page.locator('[name=status_text]')).toHaveValue('在山里写作');
});

test('editing a site image updates the preview before save and reset does not mutate the live profile', async ({
  page,
}) => {
  await open(page);
  await go(page, 'profile');
  const avatar = page.locator('#avatar-preview-circle');
  const original = await avatar.getAttribute('src');
  const selection = page.waitForEvent('filechooser');
  await page.locator('#upload-avatar-main-btn').click();
  await (await selection).setFiles('public/profile/loong.jpg');
  await expect(avatar).toHaveAttribute('src', /^\/uploads\//);
  await expect(page.locator('#sidebar-avatar-img')).toHaveAttribute('src', original);
  await page.click('#settings-editor-form [type=reset]');
  await expect(avatar).toHaveAttribute('src', original);
  await page.locator('#reset-default-avatar-btn').click();
  const fallback = await avatar.getAttribute('src');
  expect(fallback).not.toEqual(original);
  await page.click('#settings-editor-form [type=submit]');
  await expect(page.locator('#sidebar-avatar-img')).toHaveAttribute('src', fallback);
  await page.reload();
  await expect(avatar).toHaveAttribute('src', fallback);
  await setting(page, 'sponsor');
  await page.fill('#sponsor-wechat-input', '/profile/loong.jpg');
  await expect(page.locator('#sponsor-wechat-preview')).toBeVisible();
  await page.click('#settings-sponsor [type=submit]');
  await expect(page.locator('#settings-sponsor .save-state')).toHaveText('已保存');
  await page.fill('#sponsor-wechat-input', '');
  await expect(page.locator('#sponsor-wechat-preview')).toBeHidden();
  await page.click('#settings-sponsor [type=reset]');
  await expect(page.locator('#sponsor-wechat-preview')).toBeVisible();
});

test('navigation still works if the browser temporarily restricts history changes', async ({ page }) => {
  await page.addInitScript(() => {
    history.pushState = history.replaceState = () => {
      throw new DOMException('History rate limit', 'SecurityError');
    };
  });
  await open(page, 390, 844);
  await go(page, 'profile');
  await setting(page, 'home');
  await go(page, 'post');
  await expect(page.locator('#post-title')).toBeInViewport();
});
