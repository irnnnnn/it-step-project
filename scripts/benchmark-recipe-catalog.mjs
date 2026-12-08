import assert from 'node:assert/strict';
import { chromium, expect } from 'playwright/test';
import { preview } from 'vite';

const server = await preview({
  build: { outDir: process.env.SMAKOTA_BENCHMARK_DIST ?? 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
});
const url = `http://127.0.0.1:${server.httpServer.address().port}/recipes`;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
const runs = [];
const count = Number(process.env.SMAKOTA_RECIPE_COUNT ?? 500);
const median = (key) => runs.map((run) => run[key]).sort((a, b) => a - b)[Math.floor(runs.length / 2)];

async function measure(action) {
  const started = performance.now();
  await action();
  return performance.now() - started;
}

try {
  for (let run = 0; run < 5; run++) {
    const context = await browser.newContext({
      viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
    });
    await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
    const page = await context.newPage();
    const firstCard = page.getByRole('article').first();
    const allRecipes = page.getByText(`Показано 24 із ${count} рецептів`, { exact: true });
    const firstImageMs = await measure(async () => {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await expect(allRecipes).toBeVisible();
      await firstCard.locator('img').evaluate((image) => image.decode());
    });
    await page.waitForLoadState('networkidle');
    const initial = await page.evaluate(() => {
      const urls = new Set([...document.querySelectorAll('article img')].map(({ currentSrc }) => currentSrc));
      const resources = performance.getEntriesByType('resource').filter(({ name }) => urls.has(name));
      return { imageRequests: resources.length, initialImageBytes: resources.reduce((sum, entry) => sum + entry.encodedBodySize, 0) };
    });
    assert.ok(initial.imageRequests > 0 && initial.imageRequests < 24, 'Expected lazy images outside the initial viewport');

    const search = page.getByRole('searchbox', { name: 'Пошук рецептів' });
    const searchMs = await measure(async () => {
      await search.fill('Apfelstrudel');
      await expect(page.getByText('Показано 1 із 1 рецептів', { exact: true })).toBeVisible();
    });
    await search.clear();
    await expect(allRecipes).toBeVisible();
    const previousTitle = await firstCard.getByRole('heading').textContent();
    const sortMs = await measure(async () => {
      await page.getByRole('combobox', { name: 'Сортування' }).selectOption('time');
      await expect(firstCard.getByRole('heading')).not.toHaveText(previousTitle);
    });

    await page.getByText('Додаткові фільтри', { exact: true }).click();
    const filterMs = await measure(async () => {
      await page.getByRole('spinbutton', { name: 'Загальний час до, хв' }).fill('30');
      await expect(allRecipes).toHaveCount(0);
      await expect(page.getByRole('article').first()).toBeVisible();
    });
    await page.getByRole('button', { name: 'Скинути фільтри', exact: true }).click();
    await search.fill('Український домашній борщ');
    const borschtImage = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Український домашній борщ', exact: true }) }).locator('img');
    const borschtImageBytes = await borschtImage.evaluate(async (image) => {
      await image.decode();
      return performance.getEntriesByName(image.currentSrc).at(-1)?.encodedBodySize ?? 0;
    });
    assert.ok(borschtImageBytes > 0, 'Expected a decoded local borscht image');
    const detailsMs = await measure(async () => {
      await borschtImage.click();
      const details = page.getByRole('dialog', { name: 'Український домашній борщ', exact: true });
      await expect(details.getByRole('button', { name: 'Почати готувати' })).toBeVisible();
    });
    runs.push({ firstImageMs, searchMs, sortMs, filterMs, detailsMs, borschtImageBytes, ...initial });
    await context.close();
  }
  console.log(JSON.stringify(Object.fromEntries(Object.keys(runs[0]).map((key) => [key, Math.round(median(key))])), null, 2));
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
