import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

// Recipe catalog search with Ukrainian word forms, a typo and English, on the production build.
const server = process.env.SMAKOTA_URL ? undefined : await preview({ preview: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' });
const origin = process.env.SMAKOTA_URL ?? `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const crashes = [];
  page.on('pageerror', (error) => crashes.push(String(error)));
  await page.goto(origin + '/recipes', { waitUntil: 'domcontentloaded' });
  const count = async (query, uk = true) => {
    const input = page.getByRole('searchbox', { name: uk ? 'Пошук рецептів' : 'Search recipes' });
    await input.fill(query);
    const status = page.getByText(uk ? /Показано \d+ із \d+ рецептів/ : /Showing \d+ of \d+ recipes/).first();
    await status.waitFor();
    await page.waitForTimeout(300);
    return Number(/(\d+)\D*$/u.exec((await status.textContent()) ?? '')?.[1] ?? 0);
  };
  const forms = [];
  for (const query of ['картопля', 'картоплю', 'картоплею']) forms.push(await count(query));
  assert.ok(forms[0] > 30 && forms.every((value) => value === forms[0]), `potato forms: ${forms}`);
  assert.ok(await count('гречкою') >= 10);
  assert.ok(await count('курячим філе') >= 10);
  assert.ok(await count('картопла') > 30, 'typo');
  assert.equal(await count('Деруни зі сметаною'), 1);
  await page.getByRole('button', { name: 'EN', exact: true }).first().click();
  assert.equal(await count('potatoes', false), forms[0]);
  assert.deepEqual(crashes, []);
  console.log(`Ukrainian search browser passed: ${forms[0]} recipes for every form of «картопля», typo and English.`);
} finally {
  await browser.close();
  server?.httpServer.close();
}
