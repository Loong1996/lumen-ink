import { test, expect } from '@playwright/test';
import { startSite } from '../fixture.mjs';

let app, errors, admin;
test.beforeEach(async ({ page, playwright }) => {
  app = await startSite({ profile: true });
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (r) =>
    r
      .request()
      .url()
      .startsWith(app.origin + '/')
      ? r.continue()
      : r.abort()
  );
  admin = await playwright.request.newContext({ baseURL: app.origin });
  await act('login', { password: app.password });
});
test.afterEach(async () => {
  await admin?.dispose();
  await app?.close();
  expect(errors).toEqual([]);
});
async function act(action, fields = {}) {
  const r = await admin.post('/api/studio', { data: { action, ...fields } });
  const result = await r.json();
  expect(r.ok(), result.error).toBeTruthy();
  return result;
}
async function owner(page, tab) {
  await page.context().addCookies((await admin.storageState()).cookies);
  await page.goto(app.origin + '/studio#tab-' + tab);
  await expect(page.locator('#tab-' + tab.split('/')[0])).toBeVisible();
}
async function savePrefs(page, analytics, ads) {
  const form = page.locator('#privacy-choices');
  if (analytics) await form.locator('[name=analytics]').check();
  if (ads) await form.locator('[name=ads]').check();
  await Promise.all([page.waitForEvent('load'), form.locator('[value=save]').click()]);
}
const code = {
  kind: 'snippet',
  name: '读者分析',
  enabled: true,
  scope: 'all',
  purpose: 'analytics',
  format: 'js',
  position: 'body_end',
  notice: '本地活动示例',
};
const ad = {
  name: '文章实验',
  kind: 'ad',
  position: 'article_bottom',
  advertiser: '纸笔',
  evidence: '内部记录',
  scope: 'article',
  enabled: true,
};
const article = '/posts/timewheel-remainder';

test('mobile Studio can publish and pause a direct ad and serve the configured ads.txt', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await owner(page, 'ad');
  const panel = page.locator('#tab-ad');
  await panel.locator('.platform-details summary').click();
  await panel.locator('[name=adsense_client]').fill('ca-pub-1234567890123456');
  await panel.getByText('保存平台设置').click();
  await expect(page.locator('#studio-toast')).toContainText('平台设置已保存');
  expect(await (await admin.get('/ads.txt')).text()).toContain('pub-1234567890123456');
  await panel.locator('.platform-details summary').click();
  const form = panel.locator('.placement-editor');
  for (const [key, val] of Object.entries({
    name: '独立开发者推广',
    title: '给读者的图书',
    url: 'https://shop.example.org/book',
    image: '/profile/autumn.png',
    advertiser: '纸间工作室',
    evidence: '审核记录仅供自己查看',
  }))
    await form.locator('[name=' + key + ']').fill(val);
  await expect(form.locator('.ops-ad-preview img')).toBeVisible();
  await form.locator('[name=enabled]').check();
  await form.locator('[type=submit]').click();
  await expect(form.locator('.save-state')).toHaveText('已保存');
  const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await guest.route('**/*', (r) =>
      r
        .request()
        .url()
        .startsWith(app.origin + '/')
        ? r.continue()
        : r.abort()
    );
    await guest.goto(app.origin + article);
    const ad = guest.locator('[data-ad=direct]');
    await expect(ad).toContainText('给读者的图书');
    await expect(ad.locator('a.lumen-ad-link')).toHaveAttribute('rel', /sponsored/);
    expect(await guest.content()).not.toContain('审核记录仅供自己查看');
    await page.click('[data-open-list=tab-ad]');
    await panel.locator('[data-pause]').click();
    await page.click('#confirm-action');
    await expect(panel.locator('.entry-row')).toContainText('已停用');
    await guest.reload();
    await expect(ad).toHaveCount(0);
    await panel.locator('[data-delete]').click();
    await page.click('#confirm-action');
    await expect(panel.locator('.entry-row')).toHaveCount(0);
  } finally {
    await guest.close();
  }
});

test('Studio accepts trusted HTML and JavaScript without executing it in the editor', async ({ page }) => {
  await owner(page, 'snippet');
  const form = page.locator('#tab-snippet .placement-editor');
  await form.locator('[name=name]').fill('文章开头');
  await form.locator('[name=format]').selectOption('embed');
  await form.locator('[name=position]').selectOption('article_top');
  await form.locator('[name=purpose]').selectOption('functional');
  await form.locator('[name=notice]').fill('本站静态栏目说明');
  await form
    .locator('[name=code]')
    .fill(
      '<div id="custom-announcement">新一期</div><script>document.documentElement.dataset.injected="ok"</script>'
    );
  await form.locator('[name=enabled]').check();
  await form.locator('[name=password]').fill(app.password);
  await form.locator('[type=submit]').click();
  await expect(form.locator('.save-state')).toHaveText('已保存');
  await expect(form.locator('[name=password]')).toHaveValue('');
  await page.reload();
  await expect(page.locator('#custom-announcement')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-injected', 'ok');
  await page.goto(app.origin + article);
  await expect(page.locator('#custom-announcement')).toHaveCount(0);
  await page.context().clearCookies();
  await page.reload();
  await expect(page.locator('#custom-announcement')).toHaveCount(1);
  await expect(page.locator('html')).toHaveAttribute('data-injected', 'ok');
  await page.goto(app.origin + '/privacy');
  await expect(page.locator('html')).not.toHaveAttribute('data-injected', 'ok');
});

test('only consented analytics see page, click and reading milestones. Refusing drops later signals', async ({
  page,
}) => {
  await act('save_placement', {
    ...code,
    password: app.password,
    code: "window.metrics=[];document.addEventListener('lumen:event',e=>window.metrics.push(e.detail));",
  });
  await act('save_placement', {
    ...code,
    format: 'html',
    position: 'article_top',
    purpose: 'functional',
    code: '<a href="#essay-prose" data-lumen-track="read_start">阅读测试</a>',
  });
  await page.goto(app.origin + article + '?email=never-record-this');
  expect(await page.evaluate(() => window.metrics)).toBeUndefined();
  await savePrefs(page, true, false);
  await expect(page.locator('#privacy-choices')).toHaveCount(0);
  const events = () => page.evaluate(() => window.metrics);
  await expect.poll(events).toEqual([{ event: 'page_view', path: article }]);
  await page.click('[data-lumen-track]');
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect.poll(async () => (await events()).some((e) => e.percent === 100)).toBe(true);
  const log = await events();
  expect(log.find((e) => e.event === 'click').target).toBe('read_start');
  expect(log.filter((e) => e.event === 'read_progress').map((e) => e.percent)).toEqual([25, 50, 75, 100]);
  expect(JSON.stringify(log)).not.toContain('never-record-this');
  await page.goto(app.origin + '/privacy');
  await page.locator('#privacy-choices [value=reject]').click();
  await expect(page.locator('#privacy-choices [role=status]')).toContainText('已保存');
  await page.goto(app.origin + article);
  expect(await events()).toBeUndefined();
});

test('controlled provider loaders run once, only after ad consent, with the active CSP and without leaking into Studio', async ({
  page,
}) => {
  await act('save_settings', { settings: { adsense_client: 'ca-pub-1234567890123456' } });
  for (const [format, unit] of [
    ['adsense', '518315'],
    ['adsense', '518316'],
    ['baidu', 'u20304'],
  ])
    await act('save_placement', { ...ad, format, unit });
  const calls = [];
  let outage = false;
  await page.route(/^https:\/\/(pagead2\.googlesyndication\.com|cpro\.baidustatic\.com)\//, (r) => {
    calls.push(r.request().url());
    return outage
      ? r.abort()
      : r.fulfill({
          contentType: 'application/javascript',
          headers: { 'access-control-allow-origin': '*' },
          body: 'window.loads=(window.loads||0)+1;',
        });
  });
  await page.goto(app.origin + article);
  expect(calls).toEqual([]);
  await savePrefs(page, false, true);
  await expect.poll(() => page.evaluate(() => window.loads)).toBe(2);
  expect(calls).toHaveLength(2);
  expect(await page.evaluate(() => [window.adsbygoogle.length, window.slotbydup.length])).toEqual([2, 1]);
  await page.locator('#open-search-btn').click();
  await expect(page.locator('#search-modal')).toBeVisible();
  await page.goto(app.origin + '/privacy');
  expect(await page.evaluate(() => window.loads)).toBeUndefined();
  outage = true;
  await page.goto(app.origin + article);
  await expect(page.locator('[data-ad]:visible')).toHaveCount(0);
  await expect(page.locator('#essay-prose')).toBeVisible();
  await owner(page, 'profile/compliance');
  expect(calls).toHaveLength(4);
});

test('visitor can submit for approval, retain only opted-in fields, report and get an owner review', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    if (!localStorage.getItem('lumen-commenter'))
      localStorage.setItem(
        'lumen-commenter',
        JSON.stringify({ author: '旧昵称', email: 'old@guest.example' })
      );
  });
  await page.goto(app.origin + '/about');
  const composer = page.locator('#lumen-comment-form');
  await expect(composer.locator('[name=email]')).toHaveValue('');
  await composer.locator('[name=author]').fill('春游读者');
  await composer.locator('[name=email]').fill('private@guest.test');
  await composer.locator('[name=content]').fill('一条离线演示留言');
  await composer.locator('[name=remember]').check();
  await composer.locator('[name=accept]').check();
  await composer.locator('button[type=submit]').click();
  await expect(page.locator('#comment-msg')).toContainText('审核通过');
  const data = await page.evaluate(() => JSON.parse(localStorage.getItem('lumen-commenter')));
  expect(data.author).toBe('春游读者');
  expect(data.email).toBeUndefined();
  await page.reload();
  await expect(page.locator('#comments-section')).not.toContainText('一条离线演示留言');
  await expect(composer.locator('[name=author]')).toHaveValue('春游读者');
  const anon = await (await page.request.get(app.origin + '/about')).text();
  expect(anon).not.toContain('private@guest.test');
  await act('approve_comment', { id: 1 });
  await page.reload();
  await expect(page.locator('#comment-1')).toContainText('一条离线演示留言');
  await page.locator('#comment-1').getByText('举报').click();
  const form = page.locator('#feedback-form');
  await expect(form.locator('[name=subject]')).toHaveValue('comment-1');
  await form.locator('[name=content]').fill('请重新核对这条留言');
  await form.locator('[name=accept]').check();
  await form.locator('button').click();
  await expect(form.locator('[role=status]')).toContainText('请求编号');
  await owner(page, 'requests');
  await page.locator('[data-request-id] textarea').fill('已完成核对');
  await page.locator('[data-request-id] button').click();
  await expect(page.locator('#tab-requests')).toContainText('已处理 · 已完成核对');
});

test('production checklist can switch off optional features and save independent privacy settings on narrow screens', async ({
  page,
}) => {
  await owner(page, 'profile/compliance');
  await page.locator('#limit-public').click();
  await page.locator('#confirm-action').click();
  await expect(page.locator('[data-switch-key=enable_comments]')).toHaveAttribute('aria-checked', 'false');
  const area = page.locator('#settings-compliance');
  await area.locator('[name=privacy_operator]').fill('个人站测试');
  await area.locator('[name=privacy_contact]').fill('requests@site.test');
  await area.locator('[name=visit_retention_days]').selectOption('7');
  await area.locator('[type=submit]').click();
  await page.locator('#confirm-action').click();
  await expect(area.locator('.save-state')).toHaveText('已保存');
  const privacy = await (await page.request.get(app.origin + '/privacy')).text();
  expect(privacy).toMatch(/个人站测试[\s\S]+requests@site.test[\s\S]+7 天/);
  for (const route of [
    'ad',
    'snippet',
    'requests',
    'profile/compliance',
    'profile/site',
    'profile/security',
  ]) {
    await page.goto(app.origin + '/studio#tab-' + route);
    for (const width of [1300, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 820 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        route + ' ' + width
      ).toBe(true);
    }
  }
});

test('narrow editor inserts one marker at the cursor and saves the AI declaration with it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await owner(page, 'post');
  const editor = page.locator('#post-content');
  await page.locator('#post-title').fill('专栏首稿');
  await editor.fill('段落甲段落乙');
  await editor.evaluate((el) => el.setSelectionRange(3, 3));
  await page.click('#insert-slot-btn');
  await expect(editor).toHaveValue('段落甲\n\n<!-- lumen-slot -->\n\n段落乙');
  await page.click('#insert-slot-btn');
  expect(await editor.inputValue()).toBe('段落甲\n\n<!-- lumen-slot -->\n\n段落乙');
  await page.click('#post-settings summary');
  await page.locator('#post-ai-generated').check();
  await page.locator('#post-slug').fill('demo-slot');
  await page.click('#publish-post-btn');
  await expect(page.locator('#post-form-heading')).toHaveText('编辑已发布文稿');
  await expect(page.locator('#post-ai-generated')).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await act('save_placement', {
    ...ad,
    format: 'direct',
    position: 'article_inline',
    title: '示例图文',
    url: 'https://books.example/',
  });
  await page.context().clearCookies();
  await page.goto(app.origin + '/posts/demo-slot');
  await expect(page.locator('#essay-article')).toContainText('含 AI 生成内容');
  await expect(page.locator('#essay-prose')).toHaveText(/段落甲[\s\S]*示例图文[\s\S]*段落乙/);
});
