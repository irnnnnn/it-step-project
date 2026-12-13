import assert from 'node:assert/strict';
import { chromium, expect as playwrightExpect } from 'playwright/test';
import { build, preview } from 'vite';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { createUserRepository } from '../../src/lib/firebase/repository.ts';
import { stableDigest } from '../../src/lib/firebase/operations.ts';
import { openAccountCloud } from './accountNavigation.mjs';

// Shopping list 2.0 with an account: an actual price entered offline syncs after reconnecting, a transfer to the pantry
// is refused offline without a false success, the finished trip reaches the other device once, and other accounts see nothing.
const expect = playwrightExpect.configure({ timeout: 20000 });
const projectId = 'demo-smakota';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8088');
const apiKey = 'AIza' + 'a'.repeat(35);
Object.assign(process.env, {
  VITE_FIREBASE_API_KEY: apiKey, VITE_FIREBASE_AUTH_DOMAIN: projectId + '.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: projectId, VITE_FIREBASE_APP_ID: '1:123:web:abc', VITE_FIREBASE_USE_EMULATORS: 'true',
});
const outDir = process.env.SMAKOTA_FIREBASE_DIST ?? 'dist';
await build({ logLevel: 'error', build: { outDir } });
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
const app = initializeApp({ projectId, apiKey }, 'seed-shopping-list');
const auth = getAuth(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const database = getFirestore(app);
connectFirestoreEmulator(database, '127.0.0.1', 8088);
const email = 'shopping-trip@example.test';
const otherEmail = 'shopping-other@example.test';
const password = 'OriginalDemo1!';
const button = (root, name) => root.getByRole('button', { name, exact: true });
const errors = [];
// Seeded with the same document id the app derives, so the app can later delete exactly these documents.
const custom = async (id, name, checkToken) => ({ collection: 'shoppingItems', id: await stableDigest(JSON.stringify(['custom', id])), data: { week: null, localId: id, source: 'custom',
  pantryId: null, name, category: 'Інше', quantity: 1, amount: null, unit: null, checked: true,
  checkedQuantity: null, checkedUnit: null, checkedOfferId: null, checkToken, basis: null, fulfilled: false } });

async function login(page, accountEmail) {
  await page.goto(origin + '/account');
  await page.getByLabel('Електронна пошта', { exact: true }).fill(accountEmail);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await button(page, 'Увійти').click();
  await openAccountCloud(page);
  await expect(page.getByText('Усі зміни збережено')).toBeVisible();
}

async function device(accountEmail) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page, accountEmail);
  return { context, page };
}

try {
  await createUserWithEmailAndPassword(auth, email, password);
  const repo = createUserRepository(database, auth);
  const seeded = await Promise.all([custom('milk-run', 'Молоко з магазину', 'milk-check'), custom('napkins', 'Серветки', 'napkins-check')]);
  await repo.applySync(seeded.map((after) => ({ before: null, after })), { kind: 'adjust', operationId: 'seed-shopping' });
  const first = await device(email);
  const second = await device(email);
  await Promise.all([first, second].map(({ page }) => page.goto(origin + '/shopping-list')));

  // An actual price entered without a connection is kept locally and queued, then synced after reconnecting.
  await button(first.page, 'У магазині').click();
  await first.context.setOffline(true);
  await button(first.page, 'Фактична ціна · Серветки').click();
  await first.page.getByRole('textbox', { name: 'Фактична ціна, ₴ · Серветки' }).fill('35');
  await button(first.page, 'Зберегти ціну').click();
  await expect(first.page.getByText('Сплачено 35 ₴', { exact: true })).toBeVisible();
  assert.equal((await repo.list('shoppingPurchases')).records.length, 0, 'nothing reaches the server while offline');

  // A transfer to the pantry needs the server: offline it is refused with a reason and nothing is reported as done.
  await button(first.page, 'Перенести в запаси (2)').click();
  const offlineDialog = first.page.getByRole('dialog', { name: 'Перенести покупки в запаси' });
  await offlineDialog.getByRole('combobox', { name: 'Продукт у запасах · Молоко з магазину' }).selectOption('milk');
  await offlineDialog.getByRole('spinbutton', { name: 'Придбано · Молоко з магазину' }).fill('1000');
  await offlineDialog.getByRole('combobox', { name: 'Одиниця · Молоко з магазину' }).selectOption('ml');
  await expect(offlineDialog.getByText(/потребує з’єднання/)).toBeVisible();
  await button(offlineDialog, 'Підтвердити перенесення (1)').click();
  await expect(offlineDialog.getByRole('alert')).toContainText('Немає підключення до інтернету');
  await expect(offlineDialog).toBeVisible();
  await button(offlineDialog, 'Скасувати').click();
  await first.context.setOffline(false);
  await expect.poll(async () => (await repo.list('shoppingPurchases')).records.map(({ data }) => data.totalKopecks)).toEqual([3500]);
  assert.equal((await repo.list('shoppingTrips')).records.length, 0);
  assert.equal((await repo.list('pantryLots')).records.length, 0);

  // The other device sees the price, finishes the trip, and the first device receives the history once.
  await second.page.reload();
  await button(second.page, 'У магазині').click();
  await expect(second.page.getByText('Сплачено 35 ₴', { exact: true })).toBeVisible();
  await button(second.page, 'Перенести в запаси (2)').click();
  const dialog = second.page.getByRole('dialog', { name: 'Перенести покупки в запаси' });
  await dialog.getByRole('combobox', { name: 'Продукт у запасах · Молоко з магазину' }).selectOption('milk');
  await dialog.getByRole('spinbutton', { name: 'Придбано · Молоко з магазину' }).fill('1000');
  await dialog.getByRole('combobox', { name: 'Одиниця · Молоко з магазину' }).selectOption('ml');
  await dialog.getByRole('checkbox', { name: 'Не переносити · Серветки' }).check();
  await button(dialog, 'Підтвердити перенесення (1)').click();
  await expect(dialog).toBeHidden();
  await expect(second.page.getByRole('status').filter({ hasText: 'Перенесено в запаси · 1 поз. · без перенесення: 1' })).toBeVisible();
  await expect.poll(async () => (await repo.list('shoppingTrips')).records.length).toBe(1);
  assert.equal((await repo.list('shoppingTripItems')).records.length, 2);
  assert.deepEqual((await repo.list('pantryLots')).records.map(({ data }) => [data.ingredientId, data.quantity]), [['milk', 1000]]);
  assert.equal((await repo.list('shoppingPurchases')).records.length, 0, 'the price moved into history');
  assert.equal((await repo.list('shoppingItems')).records.length, 0, 'finished lines leave the list on the server too');

  await first.page.reload();
  await button(first.page, 'Огляд').click();
  const history = first.page.getByRole('region', { name: 'Історія покупок' });
  await expect(history).toContainText('Позицій: 2 · сплачено 35 ₴ · без ціни: 1 · Частково перенесено в запаси');
  await expect(first.page.getByRole('button', { name: /Перенести в запаси/ })).toHaveCount(0);
  assert.equal((await repo.list('pantryLots')).records.length, 1, 'no second lot after the other device synced');

  // Another account never sees this history or these prices.
  await createUserWithEmailAndPassword(auth, otherEmail, password);
  const otherRepo = createUserRepository(database, auth);
  assert.equal((await otherRepo.list('shoppingTrips')).records.length, 0);
  assert.equal((await otherRepo.list('shoppingPurchases')).records.length, 0);
  const other = await device(otherEmail);
  await other.page.goto(origin + '/shopping-list');
  await expect(other.page.getByRole('heading', { name: 'Список покупок', exact: true })).toBeVisible();
  await expect(other.page.getByRole('region', { name: 'Історія покупок' })).toHaveCount(0);
  assert.deepEqual(errors, []);
  console.log('Firebase shopping browser passed: offline price edit synced after reconnect, offline transfer refused without false success, trip finished once across two devices, account isolation.');
} finally {
  await browser.close();
  await deleteApp(app);
  server.httpServer.close();
}
