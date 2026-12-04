import assert from 'node:assert/strict';
import { chromium, expect } from 'playwright/test';
import { preview } from 'vite';

const server = await preview({
  build: { outDir: process.env.SMAKOTA_BENCHMARK_DIST ?? 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
});
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
try {
  for (const size of [150, 300, 500, 1000]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await context.addInitScript(() => {
      window.recipeCommits = 0;
      window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
        supportsFiber: true, inject: () => 1,
        onCommitFiberRoot: () => { window.recipeCommits++; },
      };
    });
    await context.route(/\.(?:webp|png|jpe?g)(?:\?|$)|fonts\.google/, (route) => route.abort());
    await context.route(/\/assets\/plannerRecipes-[^/]+\.js$/, async (route) => {
      const response = await route.fetch();
      const module = await response.text();
      const exports = module.match(/export\{([^}]+)\};?\s*$/)?.[1];
      assert.ok(exports, 'Expected a production recipe module');
      const names = exports.split(',').map((item) => item.trim().split(/\s+as\s+/)[0]);
      const append = `
        const recipes = [${names.join(',')}].find(value => Array.isArray(value) && value[0]?.pantryIds);
        recipes.length = Math.min(recipes.length, ${size});
        const original = recipes.slice();
        for (let index = original.length; index < ${size}; index++) {
          const recipe = original[index % original.length];
          recipes.push({ ...recipe, id: 'benchmark-' + index + '-' + recipe.id });
        }
      `;
      await route.fulfill({ response, body: module + `\n;{ ${append} }` });
    });

    const runs = [];
    for (let index = 0; index < 3; index++) {
      const page = await context.newPage();
      await page.goto(origin + '/recipes');
      await expect(page.getByText(`Показано 24 із ${size} рецептів`)).toBeVisible();
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
        window.recipeCommits = 0;
        resolve();
      }))));
      const input = page.getByRole('searchbox', { name: 'Пошук рецептів' });
      const started = performance.now();
      await input.fill('ПошуковийЗапитДляТесту');
      await expect(page.getByRole('article')).toHaveCount(0);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
      await input.fill('');
      await expect(page.getByText(`Показано 24 із ${size} рецептів`)).toBeVisible();
      const commits = await page.evaluate(() => window.recipeCommits);
      assert.ok(commits >= 2, 'React commit instrumentation did not run');
      runs.push([performance.now() - started, commits]);
      await page.close();
    }
    console.log(size, ...[0, 1].map((column) => runs.map((row) => row[column]).sort((a, b) => a - b)[1].toFixed(1)));
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
