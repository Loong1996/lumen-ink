import { expect, test } from '@playwright/test';
import { startSite } from '../fixture.mjs';

const legacyKey = 'lumen-studio-post-autosave-v1';
let site;

test.beforeEach(async ({ page }) => {
  site = await startSite({ profile: true });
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
  await page.addInitScript(() => localStorage.setItem('lumen-scene', 'washi'));
});
test.afterEach(async () => site?.close());

async function seedPost(page, extra = {}) {
  const res = await page.request.post(site.origin + '/api/studio', {
    data: { action: 'save_post', title: '文章甲', slug: 'a', content: '甲的原文', ...extra },
  });
  expect(res.ok()).toBeTruthy();
  return res.json();
}

function row(page, title) {
  return page.locator('#post-list-box .filter-row').filter({ hasText: title });
}

async function openStudio(page) {
  await page.goto(site.origin + '/studio');
  await expect(page.locator('#tab-post')).toBeVisible();
}

test('restoring a legacy new draft while editing A never overwrites A or publishes B', async ({ page }) => {
  await seedPost(page);
  await openStudio(page);
  await page.evaluate(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          title: '新稿乙',
          slug: 'b',
          content: '乙的草稿',
          savedAt: '10:20:30',
        })
      ),
    legacyKey
  );
  await page.reload();
  await row(page, '文章甲').locator('.edit-post-btn').click();
  await expect(page.locator('#post-id')).not.toHaveValue('');
  await page.locator('#restore-autosave-btn').click();
  await expect(page.locator('#post-title')).toHaveValue('新稿乙');
  await expect(page.locator('#post-id')).toHaveValue('');
  await expect(page.locator('#post-content')).toHaveValue('乙的草稿');
  await page.locator('#post-title').press('Enter');
  await expect(row(page, '新稿乙')).toHaveAttribute('data-status', 'draft');
  expect(await page.evaluate((key) => localStorage.getItem(key), legacyKey)).toBeNull();
  expect(await (await page.request.get(site.origin + '/posts/a')).text()).toContain('甲的原文');
  const rss = await (await page.request.get(site.origin + '/rss.xml')).text();
  expect(rss).toContain('文章甲');
  expect(rss).not.toContain('新稿乙');
});

test('switching before autosave and refreshing preserves each local draft separately', async ({ page }) => {
  await seedPost(page);
  await openStudio(page);
  await page.fill('#post-title', '新稿乙');
  await page.fill('#post-content', '乙的第一段');
  await row(page, '文章甲').locator('.edit-post-btn').click();
  await expect(page.locator('#post-content')).toHaveValue('甲的原文');
  await page.fill('#post-content', '甲的修改');
  await page.reload();
  await expect(page.locator('#autosave-banner')).toBeVisible();
  await row(page, '文章甲').locator('.edit-post-btn').click();
  await page.locator('#restore-autosave-btn').click();
  await expect(page.locator('#post-content')).toHaveValue('甲的修改');
  await page.locator('#publish-post-btn').click();
  await expect(page.locator('#autosave-status')).toContainText('已更新');
  await page.locator('#restore-autosave-btn').click();
  await expect(page.locator('#post-id')).toHaveValue('');
  await expect(page.locator('#post-content')).toHaveValue('乙的第一段');
  await page.click('#post-settings summary');
  await page.check('#post-pinned');
  await page.reload();
  await page.locator('#restore-autosave-btn').click();
  await expect(page.locator('#post-pinned')).toBeChecked();
  await page.locator('#post-draft').click();
  await expect(row(page, '新稿乙')).toHaveAttribute('data-status', 'draft');
  await page.reload();
  await expect(page.locator('#autosave-banner')).toBeHidden();
  expect(await (await page.request.get(site.origin + '/posts/a')).text()).toContain('甲的修改');
});

test('stale revisions recover as a separate draft without replacing newer content', async ({ page }) => {
  const first = await seedPost(page);
  await openStudio(page);
  await row(page, '文章甲').locator('.edit-post-btn').click();
  await page.fill('#post-content', '本机的修订稿');
  await seedPost(page, { id: first.id, revision: first.revision, content: '另一台设备保存的版本' });
  await page.locator('#publish-post-btn').click();
  await expect(page.locator('#post-editor-error')).toBeVisible();
  await expect(page.locator('#post-content')).toHaveValue('本机的修订稿');
  await page.reload();
  await page.locator('#restore-autosave-btn').click();
  await expect(page.locator('#post-id')).toHaveValue('');
  await expect(page.locator('#post-slug')).toHaveValue('');
  await expect(page.locator('#post-content')).toHaveValue('本机的修订稿');
  await page.fill('#post-title', '本机的副本');
  await page.locator('#post-draft').click();
  await expect(row(page, '本机的副本')).toHaveAttribute('data-status', 'draft');
  expect(await (await page.request.get(site.origin + '/posts/a')).text()).toContain('另一台设备保存的版本');
});

test('a passcode removes the local copy and leaving protected edits requires confirmation', async ({
  page,
}) => {
  await seedPost(page);
  await openStudio(page);
  await page.fill('#post-title', '暗语文章');
  await page.fill('#post-content', '不会在本机留存的正文');
  await expect(page.locator('#autosave-status')).toContainText('已存到本机');
  await page.click('#post-settings summary');
  await page.fill('#post-slug', 'locked');
  await page.fill('#post-access-password', 'original-passphrase');
  await expect(page.locator('#autosave-status')).toContainText('不在浏览器存稿');
  const browserData = () => page.evaluate(() => JSON.stringify(localStorage));
  expect(await browserData()).not.toMatch(/original-passphrase|不会在本机留存的正文/);
  await row(page, '文章甲').locator('.edit-post-btn').click();
  await page.locator('#cancel-action').click();
  await expect(page.locator('#post-content')).toHaveValue('不会在本机留存的正文');
  await page.locator('#publish-post-btn').click();
  await expect(row(page, '暗语文章').locator('.post-lock-label')).toBeVisible();
  await expect(page.locator('#post-access-password')).toHaveValue('');
  await page.fill('#post-content', '修改后的暗语正文');
  await page.locator('#publish-post-btn').click();
  await expect(page.locator('#studio-toast')).toContainText('已更新');
  expect(await browserData()).not.toContain('修改后的暗语正文');
  expect(await (await page.request.get(site.origin + '/rss.xml')).text()).not.toContain('暗语文章');
  await page.check('#post-clear-pw');
  await page.locator('#publish-post-btn').click();
  await page.locator('#confirm-action').click();
  await expect(row(page, '暗语文章').locator('.post-lock-label')).toBeHidden();
  expect(await (await page.request.get(site.origin + '/rss.xml')).text()).toContain('暗语文章');
});

test('a failed save can be retried and a late AI response cannot change a different article', async ({
  page,
}) => {
  await seedPost(page);
  await openStudio(page);
  await page.fill('#post-title', '网络重试');
  await page.fill('#post-content', '网络恢复后再次提交');
  await page.route('**/api/studio', (route) => route.abort(), { times: 1 });
  await page.locator('#post-draft').click();
  await expect(page.locator('#post-editor-error')).toBeVisible();
  await expect(page.locator('#post-content')).toHaveValue('网络恢复后再次提交');
  await page.locator('#post-draft').click();
  await expect(row(page, '网络重试')).toHaveAttribute('data-status', 'draft');

  let finishDigest;
  const delay = new Promise((resolve) => {
    finishDigest = resolve;
  });
  await page.route('**/api/ai', async (route) => {
    await delay;
    await route.fulfill({ json: { ok: true, ai_summary: '旧文章的导读' } });
  });
  const request = page.waitForRequest('**/api/ai');
  await page.click('#ai-digest-btn');
  await request;
  await row(page, '文章甲').locator('.edit-post-btn').click();
  finishDigest();
  await expect(page.locator('#post-title')).toHaveValue('文章甲');
  await expect(page.locator('#ai-digest-btn')).toBeEnabled();
  await page.click('#toggle-split-preview-btn');
  await expect(page.locator('#post-preview-pane')).toContainText('甲的原文');
  await expect(page.locator('#post-ai-summary')).toHaveValue('');
});

test('mobile editor can filter, edit, publish and delete without losing another new draft', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedPost(page, { draft: true });
  await openStudio(page);
  await page.fill('#post-title', '待恢复的新稿');
  const list = page.locator('[data-open-list="tab-post"]');
  await list.click();
  await page.selectOption('#post-filter-status', 'status:draft');
  const article = row(page, '文章甲');
  await article.locator('.edit-post-btn').click();
  await expect(page.locator('#post-title')).toHaveValue('文章甲');
  await page.fill('#post-title', '文章甲修改后');
  await page.locator('#post-draft').click();
  await expect(page.locator('#autosave-status')).toContainText('草稿已保存');
  await list.click();
  await article.locator('.toggle-draft-btn').click();
  await page.locator('#confirm-action').click();
  await expect(article).toBeHidden();
  await page.selectOption('#post-filter-status', 'status:pub');
  await expect(article).toBeVisible();
  await expect(article).toContainText('文章甲修改后');
  await article.locator('[data-del-action="delete_post"]').click();
  await page.locator('#confirm-action').click();
  await expect(article).toHaveCount(0);
  await list.click();
  await page.locator('#restore-autosave-btn').click();
  await expect(page.locator('#post-title')).toHaveValue('待恢复的新稿');
  await expect(page.locator('#post-id')).toHaveValue('');
});

test('editing the same local draft in two tabs keeps both copies', async ({ page }) => {
  await openStudio(page);
  await page.fill('#post-title', '两个标签页');
  await page.fill('#post-content', '原文');
  await expect(page.locator('#autosave-status')).toContainText('已存到本机');
  const other = await page.context().newPage();
  await other.route('**/*', (route) =>
    route
      .request()
      .url()
      .startsWith(site.origin + '/')
      ? route.continue()
      : route.abort()
  );
  try {
    await openStudio(other);
    await other.locator('#restore-autosave-btn').click();
    await page.fill('#post-content', '第一份修改');
    await expect(page.locator('#autosave-status')).toContainText('已存到本机');
    await other.fill('#post-content', '第二份修改');
    await expect(other.locator('#autosave-status')).toContainText('已存到本机');
    await page.reload();
    await expect(page.locator('#autosave-select option')).toHaveCount(2);
    await page.locator('#restore-autosave-btn').click();
    await expect(page.locator('#post-content')).toHaveValue('第二份修改');
    await page.locator('#post-draft').click();
    await expect(row(page, '两个标签页')).toHaveAttribute('data-status', 'draft');
    await page.locator('#restore-autosave-btn').click();
    await expect(page.locator('#post-content')).toHaveValue('第一份修改');
  } finally {
    await other.close();
  }
});

test('blocked storage warns before leaving and still permits saving to the site', async ({ page }) => {
  await page.addInitScript(() => {
    const store = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('lumen-studio-post-autosave-')) throw new DOMException('Full', 'QuotaExceededError');
      return store.call(this, key, value);
    };
  });
  await openStudio(page);
  await page.fill('#post-title', '仅保存到站点');
  await page.fill('#post-content', '保留这些字');
  await expect(page.locator('#autosave-status')).toContainText('存稿失败');
  await page.click('#reset-post-btn');
  await page.click('#cancel-action');
  await expect(page.locator('#post-content')).toHaveValue('保留这些字');
  await page.locator('#post-draft').click();
  await expect(row(page, '仅保存到站点')).toHaveAttribute('data-status', 'draft');
  await page.reload();
  await row(page, '仅保存到站点').locator('.edit-post-btn').click();
  await expect(page.locator('#post-content')).toHaveValue('保留这些字');
});

test('an image upload stays in its editor and its final URL is autosaved', async ({ page }) => {
  await seedPost(page);
  await openStudio(page);
  await page.fill('#post-title', '插图测试');
  await page.fill('#post-content', '前后');
  await page.locator('#post-content').evaluate((field) => {
    if (field instanceof HTMLTextAreaElement) field.setSelectionRange(1, 1);
  });
  const buffer = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 8, height: 8 } });
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route('**/api/upload', async (route) => {
    await gate;
    await route.continue();
  });
  const picker = page.waitForEvent('filechooser');
  await page.locator('#insert-img-btn').click();
  await (await picker).setFiles({ name: 'sample.png', mimeType: 'image/png', buffer });
  try {
    await expect(page.locator('#post-editor-form')).toHaveAttribute('data-uploading', 'true');
    await row(page, '文章甲').locator('.edit-post-btn').click();
    await expect(page.locator('#post-title')).toHaveValue('插图测试');
    await page.locator('#post-draft').click();
    await expect(row(page, '插图测试')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.locator('#post-content')).toHaveValue(/^前!\[插图\]\(\/uploads\/.+\.png\)后$/);
  const markdown = await page.locator('#post-content').inputValue();
  await page.reload();
  await page.locator('#restore-autosave-btn').click();
  await expect(page.locator('#post-content')).toHaveValue(markdown);
});

test('keyboard saving never implicitly publishes a new draft and confirms updates', async ({ page }) => {
  await openStudio(page);
  await page.fill('#post-title', '键盘测试');
  await page.fill('#post-content', '第一段内容');
  await page.locator('#post-title').dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await expect(row(page, '键盘测试')).toHaveCount(0);
  await page.locator('#post-settings summary').click();
  await page.locator('#post-content').focus();
  await page.locator('#post-content').evaluate((field) => {
    if (field instanceof HTMLTextAreaElement) field.setSelectionRange(2, 3);
  });
  await page.locator('#post-content').press('Control+s');
  await expect(row(page, '键盘测试')).toHaveAttribute('data-status', 'draft');
  await expect(page.locator('#post-content')).toBeFocused();
  await expect(page.locator('#post-settings')).toHaveJSProperty('open', true);
  await expect(page.locator('#post-content')).toHaveJSProperty('selectionStart', 2);
  await expect(page.locator('#post-content')).toHaveJSProperty('selectionEnd', 3);
  await page.locator('#publish-post-btn').click();
  await expect(row(page, '键盘测试')).toHaveAttribute('data-status', 'pub');
  await page.fill('#post-title', '已修改的标题');
  await page.locator('#post-title').press('Meta+s');
  // Reopen before the browser delivers the first dialog's asynchronous close
  // event. That old event must never resolve the second confirmation.
  await page.locator('#cancel-action').evaluate((button) => {
    if (!(button instanceof HTMLButtonElement)) throw new Error('No cancel button');
    button.click();
    document
      .getElementById('post-title')
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 's', metaKey: true, bubbles: true, cancelable: true })
      );
  });
  await expect(row(page, '键盘测试')).toHaveCount(1);
  await expect(page.locator('#studio-confirm')).toBeVisible();
  await page.locator('#confirm-action').click();
  await expect(row(page, '已修改的标题')).toHaveAttribute('data-status', 'pub');
});

test('a different installation cannot claim a matching local article ID and revision', async ({ page }) => {
  const saved = await seedPost(page);
  await openStudio(page);
  const form = page.locator('#post-editor-form');
  const studioId = await form.getAttribute('data-studio-id');
  expect(studioId).toBeTruthy();
  await row(page, '文章甲').locator('.edit-post-btn').click();
  await page.fill('#post-content', '此前站点的修订稿');
  await expect(page.locator('#autosave-status')).toContainText('已存到本机');
  // Close the editor first. An open editor deliberately preserves a separate
  // copy if another tab replaces its draft before navigation.
  await page.locator('#reset-post-btn').click();
  const source = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('lumen-studio-post-autosave-v2:'));
    const data = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...data, studioId: crypto.randomUUID() }));
    return data;
  });
  expect(source).toMatchObject({ studioId, postId: saved.id, revision: saved.revision });
  await page.reload();
  await expect(form).toHaveAttribute('data-studio-id', studioId);
  await expect(page.locator('#autosave-select option')).toHaveCount(1);
  await page.locator('#restore-autosave-btn').click();
  await expect(page.locator('#post-id')).toHaveValue('');
  await expect(page.locator('#post-slug')).toHaveValue('');
  await expect(page.locator('#post-content')).toHaveValue('此前站点的修订稿');
  await page.locator('#post-draft').click();
  await expect(row(page, '文章甲')).toHaveCount(2);
  expect(await (await page.request.get(site.origin + '/posts/a')).text()).toContain('甲的原文');
});
