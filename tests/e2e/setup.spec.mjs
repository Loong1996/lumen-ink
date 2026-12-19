import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { startSite } from '../fixture.mjs';

test('new owner verifies, previews a custom avatar, completes setup and returns to Studio', async ({
  page,
}) => {
  const site = await startSite({ managed: false, ignoreEnvUrl: true });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('https://**/*', (r) => r.abort());
    await page.goto(site.origin + '/studio');
    await expect(page).toHaveURL(site.origin + '/setup');
    await expect(page.locator('#setup-login')).toBeVisible();
    const initial = (await readFile(join(site.cwd, 'data', 'INITIAL_ADMIN_PASSWORD.txt'), 'utf8'))
      .trim()
      .split('\n')
      .at(-1);
    await page.fill('#password', initial);
    await page.locator('#setup-login button[type=submit]').click();
    await expect(page.locator('#profile')).toBeVisible();
    await page.locator('#continue').click();
    await expect(page.locator('#owner')).toBeFocused();
    await page.fill('#owner', 'Momo');
    await page.fill('#email', 'momo@reader');
    await page.locator('#continue').click();
    await expect(page.locator('#email')).toBeFocused();
    await page.fill('#email', 'momo@reader.test');
    await page.fill('#intro', '我的读书手记');
    await page.setInputFiles('#avatar-input', 'public/lettra/ui/flower-stamp.png');
    await expect(page.locator('#preview-name')).toHaveText('Momo.');
    await expect(page.locator('#preview-avatar')).toHaveAttribute('src', /^blob:/);
    await page.locator('#reset-avatar').click();
    await expect(page.locator('#preview-avatar')).not.toHaveAttribute('src', /^blob:/);
    await page.setInputFiles('#avatar-input', 'public/lettra/textures/falling-leaf.webp');
    await expect(page.locator('#reset-avatar')).toBeVisible();
    await page.locator('#continue').click();
    await expect(page.locator('#brand')).toHaveValue('Momo');
    await page.fill('#brand', '松间书房');
    await expect(page.locator('[name=theme_id][value=ink]')).toBeChecked();
    await expect(page.locator('#preview-author')).toHaveText('Momo');
    await page.check('[name=theme_id][value=lumen]');
    await expect(page.locator('#preview')).toHaveAttribute('data-scene', 'lumen');
    await page.check('input[value="washi"]');
    await expect(page.locator('#preview')).toHaveAttribute('data-scene', 'washi');
    await expect(page.locator('#preview-brand')).toHaveText('松间书房');
    await page.locator('#back').click();
    await expect(page.locator('#owner')).toHaveValue('Momo');
    await page.locator('#continue').click();
    await expect(page.locator('#brand')).toHaveValue('松间书房');
    const password = randomUUID();
    await page.fill('#new-password', password);
    await page.fill('#confirm', randomUUID());
    await page.click('#preferences button[type=submit]');
    await expect(page.locator('#confirm')).toBeFocused();
    await page.fill('#confirm', password);
    await page.click('#preferences button[type=submit]');
    await expect(page.locator('#success')).toBeVisible();
    await page.locator('#success a[href="/studio"]').click();
    await expect(page.locator('#tab-post')).toBeVisible();
    await page.goto(site.origin + '/setup');
    await expect(page).toHaveURL(site.origin + '/');
    await expect(page.locator('html')).toHaveAttribute('data-lumen-theme', 'washi');
    await expect(page.locator('html')).toHaveAttribute('data-scene', 'washi');
    await expect(page.locator('#hero-stage')).toContainText('我的读书手记');
    await expect(page.locator('#hero-stage img')).toHaveAttribute('src', /^\/uploads\/.+\.webp$/);
    await expect(page.locator('#hero-stage img')).toHaveJSProperty('complete', true);
    await expect(page.locator('#hero-stage a[href="mailto:momo@reader.test"]')).toHaveCount(1);
    await expect(page.locator('body')).toHaveAttribute('data-brand', '松间书房');
    expect(await page.locator('body').innerText()).not.toMatch(/Loong|龙小江/);
  } finally {
    await site.close();
  }
});

test('environment-managed setup is responsive and email and avatar can be omitted', async ({ page }) => {
  const site = await startSite();
  try {
    await page.goto(site.origin + '/');
    await page.fill('#password', site.password);
    await page.locator('#setup-login button[type=submit]').click();
    await page.fill('#owner', '青山');
    await page.click('#continue');
    await expect(page.locator('#preview')).toHaveAttribute('data-scene', 'ink');
    await expect(page.locator('[name=theme_id][value=ink]')).toBeChecked();
    await expect(page.locator('#new-password')).toHaveCount(0);
    await expect(page.locator('#address')).toHaveValue(site.origin);
    await expect(page.locator('#address')).not.toBeEditable();
    for (const [width, height] of [
      [320, 568],
      [568, 320],
      [768, 1024],
      [1024, 630],
      [1280, 800],
    ]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await page.click('#preferences button[type=submit]');
    await expect(page.locator('#success')).toBeVisible();
    const home = await (await page.request.get(site.origin + '/')).text();
    expect(home).toContain('data-lumen-theme="ink"');
    expect(home).toContain('id="ink-world"');
    expect(home).toContain('青山');
    expect(home).not.toContain('mailto:');
    expect(home).not.toContain('/profile/loong');
  } finally {
    await site.close();
  }
});
