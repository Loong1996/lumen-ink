import { test, expect } from '@playwright/test';
import { startSite } from '../fixture.mjs';

test('an unpublished theme follows links only in its own tab, suppresses mutations and leaves preferences unchanged', async ({
  page,
}) => {
  const site = await startSite({ profile: true });
  try {
    const { origin } = site;
    const requests = [];
    await page.route('**/*', (r) => {
      if (r.request().method() === 'POST') requests.push(r.request().url());
      return r
        .request()
        .url()
        .startsWith(origin + '/')
        ? r.continue()
        : r.abort();
    });
    const api = page.request;
    expect(
      (await api.post(origin + '/api/studio', { data: { action: 'login', password: site.password } })).ok()
    ).toBe(true);
    const { state } = await (await api.get(origin + '/api/themes')).json();
    const item = state.themes.find((t) => t.id === 'minimal');
    const { previewUrl } = await (
      await api.post(origin + '/api/themes', {
        data: {
          action: 'preview',
          id: item.id,
          revision: state.revision,
          options: { ...item.options, heroTitle: '访客不可见的标题' },
        },
      })
    ).json();
    await page.goto(origin + previewUrl);
    await expect(page.locator('main')).toContainText('访客不可见的标题');
    await page.locator('#theme-toggle-btn').click();
    expect(await page.evaluate(() => localStorage.getItem('lumen-theme'))).toBeNull();
    await page.locator('a[href*="/posts/timewheel-remainder"]').first().click();
    await expect(page.locator('#theme-preview')).toBeVisible();
    expect(new URL(page.url()).searchParams.get('themePreview')).toEqual(
      new URL(origin + previewUrl).searchParams.get('themePreview')
    );
    await expect(page.locator('#essay-prose')).not.toHaveAttribute('data-reading-key');
    await expect(page.locator('.post-reaction-btn').first()).toBeDisabled();
    await expect(page.locator('#lumen-comment-form')).toHaveAttribute('inert', '');
    await expect(page.locator('#ask-ai-btn')).toBeDisabled();
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await page.locator('[data-leave-preview]').click();
    await expect(page.locator('html')).toHaveAttribute('data-lumen-theme', state.defaultId);
    await expect(page.locator('#theme-preview')).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has('themePreview')).toBeFalsy();
    expect(await page.evaluate(() => localStorage.getItem('lumen-reading-v1'))).toBeNull();
    expect(requests).toEqual([]);
  } finally {
    await site.close();
  }
});
