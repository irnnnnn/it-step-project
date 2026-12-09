import assert from 'node:assert/strict';
import { chromium, webkit, devices, expect } from 'playwright/test';
import { preview } from 'vite';

const server = await preview({
  build: { outDir: process.env.SMAKOTA_AUDIT_DIST ?? 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
});
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const engines = process.env.SMAKOTA_TEST_WEBKIT === '1' ? [chromium, webkit] : [chromium];
const snapshot = JSON.stringify({ version: 5, data: {
  pantryStock: { potato: { quantity: 2000, unit: 'g' }, carrot: { quantity: 800, unit: 'g' }, onion: { quantity: null, unit: null } },
  pantryDetails: {
    potato: { ingredientId: 'potato', openedOn: '2026-12-07', expiresOn: '2026-12-10', stock: { quantity: null, unit: null } },
    carrot: { ingredientId: 'carrot', openedOn: null, expiresOn: '2026-12-08', stock: { quantity: null, unit: null } },
  },
} });

try {
  for (const engine of engines) {
    const browser = await engine.launch(engine === chromium ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
    try {
      const empty = await browser.newPage({ viewport: { width: 320, height: 780 } });
      await empty.goto(origin);
      await expect(empty.locator('h1')).toBeVisible();
      await expect(empty.getByRole('region', { name: 'Рекомендації рецептів' })).toHaveCount(0);
      await empty.close();

      for (const { width, language, theme } of [
        { width: 320, language: 'uk', theme: 'light' },
        { width: 390, language: 'en', theme: 'dark' },
        { width: 1440, language: 'uk', theme: 'dark' },
      ]) {
        const uk = language === 'uk';
        const context = await browser.newContext({
          ...(width < 768 && devices[engine === webkit ? 'iPhone 13' : 'Pixel 7']),
          viewport: { width, height: 800 }, reducedMotion: 'reduce',
          storageState: { cookies: [], origins: [{ origin, localStorage: [
            { name: 'smakota-cart', value: snapshot }, { name: 'smakota-lang', value: language }, { name: 'smakota-theme', value: theme },
          ] }] },
        });
        await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
        try {
          const page = await context.newPage();
          const errors = [];
          page.on('pageerror', (error) => errors.push(error.message));
          await page.clock.setFixedTime(new Date('2026-12-09T12:00:00+02:00'));
          await page.goto(origin);
          const region = page.getByRole('region', { name: uk ? 'Рекомендації рецептів' : 'Recipe recommendations' });
          const expiry = region.getByRole('region', { name: uk ? 'Використай продукти, термін придатності яких наближається' : 'Use ingredients that expire soon' });
          await expect(expiry).toBeVisible();
          await expect(expiry.getByText(uk ? /Скоро спливає термін · Картопля/ : /Expires soon · Potato/).first()).toBeVisible();
          await expect(expiry.getByText(uk ? /Скоро спливає термін · Морква/ : /Expires soon · Carrot/)).toHaveCount(0);
          assert.ok(await region.getByRole('article').count() <= 6);
          const all = region.getByRole('button', { name: uk ? 'Більше добірок' : 'Show more collections' });
          if (await all.isVisible()) await all.click();
          const titles = await region.getByRole('article').evaluateAll((nodes) =>
            nodes.map((node) => node.querySelector('button')?.textContent?.trim()));
          assert.equal(new Set(titles).size, titles.length);
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
          const hide = region.getByRole('button', { name: uk ? /^Не рекомендувати ·/ : /^Hide recommendation ·/ }).first();
          const hiddenLabel = await hide.getAttribute('aria-label');
          await hide.click();
          await expect(region.getByText(uk ? 'Рекомендацію приховано.' : 'Recommendation hidden.', { exact: true })).toBeVisible();
          await page.reload();
          await expect(expiry).toBeVisible();
          await expect(region.getByRole('button', { name: hiddenLabel, exact: true })).toHaveCount(0);
          await region.getByRole('button', { name: uk ? 'Скинути підбір' : 'Reset recommendation learning', exact: true }).click();
          await region.getByRole('button', { name: uk ? 'Скинути' : 'Reset', exact: true }).click();
          await expect(region.getByRole('button', { name: hiddenLabel, exact: true })).toBeVisible();
          await page.goto(origin + '/recipes');
          const sort = page.getByRole('combobox', { name: uk ? 'Сортування' : 'Sort by', exact: true });
          await sort.selectOption('personal');
          await expect(page.getByRole('article').first()).toBeVisible();
          await sort.selectOption('pantry');
          await expect(page.getByRole('article').first()).toBeVisible();
          assert.deepEqual(errors, []);
        } finally { await context.close(); }
      }
      console.log(`${engine.name()}: empty guest, measured expiry, expired exclusion, hide/reload/reset, deduplication, sorting and 320/390/1440px layouts passed.`);
    } finally { await browser.close(); }
  }
} finally {
  await new Promise((resolve) => server.httpServer.close(resolve));
}
