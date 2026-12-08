import assert from 'node:assert/strict';
import { chromium, devices, expect, webkit } from 'playwright/test';
import { preview } from 'vite';

const server = await preview({
  build: { outDir: process.env.SMAKOTA_AUDIT_DIST ?? 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
});
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const routes = ['/', '/cook', '/pantry', '/recipes', '/cookbook', '/menu', '/shopping-list', '/account'];
const widths = [320, 375, 390, 430, 768, 1440];
const engines = process.env.SMAKOTA_TEST_WEBKIT === '1' ? [[chromium, 'Chromium'], [webkit, 'WebKit iPhone']] : [[chromium, 'Chromium']];
const overflow = [];
try {
  for (const [engine, name] of engines) {
    const browser = await engine.launch(engine === chromium ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
    try {
      for (const width of widths) {
        for (const theme of ['light', 'dark']) {
          const context = await browser.newContext({
            ...devices[engine === webkit ? 'iPhone 13' : 'Pixel 7'],
            ...(width >= 768 && engine === chromium && { isMobile: false, hasTouch: false }),
            viewport: { width, height: 844 }, reducedMotion: 'reduce',
            storageState: { cookies: [], origins: [{ origin, localStorage: [
              { name: 'smakota-theme', value: theme },
              { name: 'smakota-cart', value: JSON.stringify({ version: 5, data: {
                selectedStoreId: 'atb', pantryStock: { potato: { unit: 'g', quantity: 650 } },
                customItems: [{ id: 'test-herbs', name: 'Довга назва товару для перевірки переносу у списку покупок',
                  quantity: 2, checked: false, category: 'Інше' }],
              } }) },
              { name: 'smakota-cookbook', value: JSON.stringify({ version: 1, data: { favoriteIds: ['roasted-chicken-potatoes'] } }) },
              { name: 'smakota-planner', value: JSON.stringify({ version: 4, data: { menuWeek: '2026-12-07',
                menuEntries: [{ id: 'meal-1', recipeId: 'roasted-chicken-potatoes', day: 'mon', meal: 'dinner', servings: 3 }],
              } }) },
            ] }] },
          });
          try {
            await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
            const page = await context.newPage();
            for (const route of routes) {
              await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
              await page.locator('main h1, main h2').first().waitFor({ timeout: 12000 });
              const bounds = await page.evaluate(() => {
                const width = document.documentElement.clientWidth;
                return {
                  width, content: document.documentElement.scrollWidth,
                  offenders: document.documentElement.scrollWidth > width + 1
                    ? [...document.querySelectorAll('main *')].filter((node) => node.getBoundingClientRect().right > width + 1)
                      .slice(0, 6).map((node) => (node.getAttribute('class') ?? node.tagName).slice(0, 130))
                    : [],
                };
              });
              if (bounds.width !== width || bounds.content > width + 1) {
                overflow.push({ name, route, requestedWidth: width, theme, ...bounds });
              }
            }
          } finally { await context.close(); }
        }
      }
      console.log(`${name}: ${routes.length * widths.length * 2} route/viewport/theme checks`);
      if (engine === chromium) {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        try {
          await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
          await page.route('**/assets/RecipesPage-*.js', (route) => route.abort());
          await page.goto(origin + '/recipes');
          await expect(page.getByRole('alert')).toContainText('Не вдалося відкрити цей розділ');
          await page.locator('header').getByRole('link', { name: 'Мої продукти' }).click();
          await expect(page.getByRole('heading', { name: 'У холодильнику поки порожньо' })).toBeVisible();

          await page.route('**/assets/home/hero-dish-*.webp', (route) => route.abort());
          await page.goto(origin);
          const original = page.locator('main img[loading=eager]');
          const fallbackLabel = await original.getAttribute('alt');
          await expect.poll(() => original.evaluate((image) =>
            image.currentSrc.endsWith('.jpg') && image.naturalWidth > 0)).toBe(true);
          await page.route('**/images/editorial_hero_dish_1795555066340.jpg', (route) => route.abort());
          await page.reload();
          await expect(page.getByRole('img', { name: fallbackLabel, exact: true })).toHaveAttribute('role', 'img');
          console.log('Chromium: isolated route failure and both image fallbacks checked');
        } finally { await page.close(); }
      }
    } finally { await browser.close(); }
  }
  assert.deepEqual(overflow, []);
} finally {
  await new Promise((resolve) => server.httpServer.close(resolve));
}
