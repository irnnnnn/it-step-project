import assert from 'node:assert/strict';
import { devices, expect } from 'playwright/test';
import { openAccountCloud, openAccountSection } from './accountNavigation.mjs';

export async function checkProfileMenu(browser, origin, credentials, isWebKit = false) {
  const context = await browser.newContext({ ...devices['iPhone 13'], reducedMotion: 'reduce', ignoreHTTPSErrors: true });
  try {
    await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
    await context.addInitScript(() => {
      if (!localStorage.getItem('smakota-cart')) {
        localStorage.setItem('smakota-cart', JSON.stringify({ version: 5, data: { pantryStock: { potato: { quantity: 10, unit: 'g' } } } }));
      }
    });
    const page = await context.newPage();
    const errors = [];
    let reloadingProfile = false;
    page.on('pageerror', (error) => {
      // WebKit reports the Firestore emulator's pending listener as an access-control error when reload cancels it.
      const cancelledEmulatorListener = isWebKit && reloadingProfile &&
        /127\.0\.0\.1:8088\/google\.firestore\.v1\.Firestore\/Listen\/channel\?/.test(error.message) &&
        error.message.endsWith('due to access control checks.');
      if (!cancelledEmulatorListener) errors.push(error.message);
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    await page.goto(origin + '/account');
    await page.getByLabel('Електронна пошта', { exact: true }).fill(credentials.email);
    await page.getByLabel('Пароль', { exact: true }).fill(credentials.password);
    await button('Увійти').click();
    await expect(page.getByRole('heading', { name: 'Мій профіль', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'На головну', exact: true }).click();
    await expect(page.getByText('У цьому браузері є гостьові дані.')).toBeVisible({ timeout: 15000 });
    await button('Переглянути перед перенесенням').click();
    await expect(page).toHaveURL(/\/account#cloud$/);
    await expect(button('Переглянути гостьові дані')).toBeVisible();
    await page.getByRole('link', { name: 'На головну', exact: true }).click();

    const panel = page.locator('#profile-menu');
    for (const mode of ['light', 'dark']) {
      if (mode === 'dark') await button('Увімкнути темну тему').click();
      await expect(page.locator('html')).toHaveClass(mode === 'light' ? /^(?!.*\bdark\b).*$/ : /\bdark\b/);
      for (const width of [320, 375, 390, 393, 430, 768, 1440]) {
        await page.setViewportSize({ width, height: 780 });
        await expect.poll(() => page.evaluate(() => innerWidth)).toBe(width);
        const trigger = button('Меню профілю');
        await trigger.click();
        await expect(panel.getByText(credentials.email, { exact: true })).toBeVisible();
        await expect(panel.getByText('Усі зміни збережено', { exact: true })).toHaveCount(0);
        await expect.poll(() => panel.evaluate((node) => {
          const rect = node.getBoundingClientRect();
          const style = getComputedStyle(node);
          return {
            parentIsBody: node.parentElement === document.body, background: style.backgroundColor, opacity: style.opacity,
            insideViewport: rect.left >= 0 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight,
            withinPageWidth: document.documentElement.scrollWidth <= innerWidth + 1,
            panelContainsOverlap: node.contains(document.elementFromPoint(rect.left + 8, rect.top + 42)),
            wraps: node.scrollWidth <= node.clientWidth + 1,
          };
        }), { message: `${isWebKit ? 'WebKit' : 'Chromium'} ${width}px, ${mode}` }).toEqual({
          parentIsBody: true, background: mode === 'light' ? 'rgb(255, 255, 255)' : 'rgb(24, 31, 26)', opacity: '1',
          insideViewport: true, withinPageWidth: true, panelContainsOverlap: true, wraps: true,
        });
        if (width === 320 && mode === 'light') {
          await button('Відкрити меню навігації').click();
          await expect(panel).toHaveCount(0);
          const sheet = page.getByRole('dialog');
          await expect(sheet).toBeVisible();
          assert.equal(await sheet.evaluate((node) => getComputedStyle(node).backgroundColor), 'rgb(253, 252, 250)');
          await page.keyboard.press('Escape');
          await expect(sheet).toHaveCount(0);
        } else if (width === 393) {
          await page.touchscreen.tap(5, 117);
          await expect(panel).toHaveCount(0);
        } else {
          await trigger.focus();
          await page.keyboard.press('Escape');
          await expect(panel).toHaveCount(0);
          await expect(trigger).toBeFocused();
        }
      }
    }

    await button('Меню профілю').click();
    await panel.getByRole('link', { name: 'Мій профіль', exact: true }).click();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL(/\/account$/);
    const profile = page.locator('main');
    const longName = 'Дуже довге ім’я для перевірки перенесення тексту в особистому кабінеті';
    await profile.getByText('Редагувати профіль', { exact: true }).click();
    await profile.getByLabel('Ім’я користувача').fill(longName);
    await profile.getByRole('button', { name: 'Зберегти зміни' }).click();
    await expect(profile.getByText('Зміни збережено на цьому пристрої.')).toBeVisible();
    reloadingProfile = true;
    await page.reload();
    reloadingProfile = false;
    await expect(profile.getByText(longName, { exact: true })).toHaveCount(1);
    await expect(profile.getByText(credentials.email, { exact: true })).toHaveCount(1);
    await expect(profile.getByRole('button', { name: 'Вийти з акаунта' })).toHaveCount(1);
    await button('EN').click();
    await button('Profile menu').click();
    await expect(panel.getByRole('link', { name: 'My profile' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);

    await expect(profile.getByText('All changes saved', { exact: true })).toHaveCount(0);
    await expect(profile.getByText('Cloud sync and data transfer', { exact: true })).toHaveCount(0);
    const labels = { profile: 'My profile', food: 'Food preferences', nutrition: 'Nutrition goals', household: 'Household',
      budget: 'Budget and stores', app: 'App settings', security: 'Security and data' };
    for (const width of [320, 393, 768, 1440]) {
      await page.setViewportSize({ width, height: 780 });
      for (const [id, label] of Object.entries(labels)) {
        await openAccountSection(page, id);
        await expect(profile.getByRole('heading', { name: label, exact: true })).toBeVisible();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px / ${id}`);
      }
    }
    await openAccountSection(page, 'profile');
    await openAccountSection(page, 'budget');
    await page.goBack();
    await expect(profile.getByRole('heading', { name: 'My profile', exact: true })).toBeVisible();
    await openAccountSection(page, 'security');
    await expect(profile.getByText('All changes saved', { exact: true })).not.toBeVisible();
    await openAccountCloud(page);
    await expect(profile.getByText('All changes saved', { exact: true })).toBeVisible({ timeout: 15000 });
    await page.setViewportSize({ width: 320, height: 780 });
    await button('Reset personal preferences').click();
    const dialog = page.getByRole('dialog', { name: 'Reset personal preferences?' });
    await expect(dialog).toBeVisible();
    assert.equal(await dialog.evaluate((node) => getComputedStyle(node).backgroundColor), 'rgb(24, 31, 26)');
    await button('Cancel').click();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}
