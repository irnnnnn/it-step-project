import assert from 'node:assert/strict';
import { chromium, expect } from 'playwright/test';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const address = server.httpServer.address();
const origin = `http://127.0.0.1:${address.port}`;
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const firebaseRequests = [];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const firebaseEndpoint = /^(?:https:\/\/)(?:firestore\.googleapis\.com|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|[^/]+\.firebaseapp\.com)(?:\/|$)/;
  await page.route(firebaseEndpoint, async (route) => {
    firebaseRequests.push(new URL(route.request().url()).hostname);
    await route.abort('internetdisconnected');
  });
  await page.goto(origin + '/recipes');
  await expect(page.getByText('Показано 24 із 300 рецептів')).toBeVisible();
  await page.goto(origin + '/pantry');
  await expect(page.getByRole('heading', { name: 'У холодильнику поки порожньо' })).toBeVisible();
  await page.goto(origin + '/shopping-list');
  await expect(page.getByRole('heading', { name: 'Список покупок порожній' })).toBeVisible();
  assert.deepEqual(firebaseRequests, []);
  assert.deepEqual(errors, []);
  console.log('Guest build displayed recipes, pantry and shopping list without Firebase requests.');
} finally {
  await browser?.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
