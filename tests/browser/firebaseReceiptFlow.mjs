// Receipt import with Firebase emulators: two devices of one account, a repeated import on the other device,
// an import while offline that is retried, and isolation from another account. Run inside emulators:exec.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, expect } from 'playwright/test';
import { build, preview } from 'vite';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { collection, connectFirestoreEmulator, getDocs, getFirestore } from 'firebase/firestore';
import { createUserRepository } from '../../src/lib/firebase/repository.ts';
import { openAccountCloud } from './accountNavigation.mjs';

const projectId = 'demo-smakota';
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
const password = 'ReceiptDemo1!';
const novus = readFileSync('tests/fixtures/receipts/novus-style.txt', 'utf8');
const tavria = readFileSync('tests/fixtures/receipts/tavria-style.txt', 'utf8');
const unknown = 'ФОРА\nКЕФІР 1Л 35,00 А\nСУМА 35,00\n10.12.2026';
const errors = [];
const apps = [];

function client(name) {
  const app = initializeApp({ projectId, apiKey }, name);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const database = getFirestore(app);
  connectFirestoreEmulator(database, '127.0.0.1', 8088);
  apps.push(app);
  return { auth, database };
}

try {
  const owner = client('receipt-owner');
  const { user } = await createUserWithEmailAndPassword(owner.auth, 'receipt-owner@example.test', password);
  const repo = createUserRepository(owner.database, owner.auth);
  const other = client('receipt-other');
  await createUserWithEmailAndPassword(other.auth, 'receipt-other@example.test', password);
  const receiptLots = async () => (await repo.list('pantryLots')).records.filter(({ id }) => id.startsWith('purchase-'));

  async function device(email, mobile) {
    const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile });
    await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(origin + '/account');
    await page.getByLabel('Електронна пошта', { exact: true }).fill(email);
    await page.getByLabel('Пароль', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Увійти', exact: true }).click();
    await openAccountCloud(page);
    await expect(page.getByText('Усі зміни збережено')).toBeVisible({ timeout: 20000 });
    return { context, page };
  }

  async function review(page, text, unknownQuantity = false) {
    await page.goto(origin + '/pantry');
    await page.getByRole('button', { name: 'Сканувати чек' }).click();
    const dialog = page.getByRole('dialog', { name: 'Сканувати чек' });
    await dialog.getByText('Вставити текст чека').click();
    await dialog.getByRole('textbox', { name: 'Текст чека' }).fill(text);
    await dialog.getByRole('button', { name: 'Розібрати текст' }).click();
    if (unknownQuantity) {
      await expect(dialog.getByRole('spinbutton', { name: 'Кількість · КЕФІР 1Л' })).toHaveValue('');
      await dialog.getByRole('checkbox', { name: 'Кількість невідома' }).check();
    }
    await dialog.getByRole('button', { name: /^Далі/ }).click();
    return dialog;
  }

  const first = await device('receipt-owner@example.test', false);
  const second = await device('receipt-owner@example.test', true);

  // Device 1 imports a receipt: five food lots, cigarettes excluded.
  let dialog = await review(first.page, novus);
  await dialog.getByRole('button', { name: 'Підтвердити й додати (5)' }).dblclick();
  await expect(dialog.getByText('Додано до запасів: 5 партій.')).toBeVisible({ timeout: 20000 });
  await expect.poll(async () => (await receiptLots()).length, { timeout: 20000 }).toBe(5);
  const lots = await receiptLots();
  assert.ok(lots.every(({ data }) => data.acquiredOn === '2026-12-09' && data.expiresOn === null && data.note === null));
  assert.deepEqual(lots.map(({ data }) => data.ingredientId).sort(), ['buckwheat', 'oil', 'pasta', 'rice', 'sugar']);

  // Device 2 sees the lots and cannot import the same receipt a second time by accident.
  await second.page.goto(origin + '/pantry');
  await expect(second.page.getByText('Гречка', { exact: false }).first()).toBeVisible({ timeout: 20000 });
  dialog = await review(second.page, novus);
  await dialog.getByRole('button', { name: 'Підтвердити й додати (5)' }).click();
  await expect(dialog.getByText('Цей чек уже імпортовано раніше', { exact: false })).toBeVisible({ timeout: 20000 });
  assert.equal((await receiptLots()).length, 5);
  await dialog.getByRole('button', { name: 'Закрити вікно' }).click();

  // Offline on device 2: a confirmed purchase must reach the server, so the import is refused with an explanation
  // and nothing changes. After the connection returns the same confirmation succeeds once; a repeat is a duplicate.
  dialog = await review(second.page, tavria);
  await second.context.setOffline(true);
  await dialog.getByRole('button', { name: 'Підтвердити й додати (3)' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible({ timeout: 30000 });
  console.log('offline outcome:', await dialog.getByRole('alert').textContent());
  await second.page.waitForTimeout(1500);
  assert.equal((await receiptLots()).length, 5, 'nothing reached the cloud while offline');
  await second.context.setOffline(false);
  await expect(second.page.getByRole('status').filter({ hasText: 'Усі зміни збережено' }).or(second.page.getByText('Усі зміни збережено'))).toBeVisible({ timeout: 30000 }).catch(() => undefined);
  await dialog.getByRole('button', { name: 'Підтвердити й додати (3)' }).click();
  await expect(dialog.getByText('Додано до запасів: 3 партій.')).toBeVisible({ timeout: 30000 });
  await expect.poll(async () => (await receiptLots()).length, { timeout: 20000 }).toBe(8);
  await dialog.getByRole('button', { name: 'Готово' }).click();
  dialog = await review(second.page, tavria);
  await dialog.getByRole('button', { name: 'Підтвердити й додати (3)' }).click();
  await expect(dialog.getByText('Цей чек уже імпортовано раніше', { exact: false })).toBeVisible({ timeout: 20000 });
  assert.equal((await receiptLots()).length, 8);
  await dialog.getByRole('button', { name: 'Закрити вікно' }).click();

  dialog = await review(second.page, unknown, true);
  await dialog.getByRole('button', { name: 'Підтвердити й додати (1)' }).dblclick();
  await expect(dialog.getByText('Додано до запасів: 1 партій.')).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => (await receiptLots()).length, { timeout: 20_000 }).toBe(9);
  const kefir = (await receiptLots()).find(({ data }) => data.ingredientId === 'kefir');
  assert.equal(kefir?.data.quantity, null);
  assert.equal(kefir?.data.unit, null);
  await first.page.goto(origin + '/pantry');
  await expect(first.page.getByText('Кефір', { exact: true })).toBeVisible();
  await first.page.reload();
  await expect(first.page.getByText('Кефір', { exact: true })).toBeVisible();
  dialog = await review(first.page, unknown, true);
  await dialog.getByRole('button', { name: 'Підтвердити й додати (1)' }).click();
  await expect(dialog.getByText('Цей чек уже імпортовано раніше', { exact: false })).toBeVisible({ timeout: 20_000 });
  assert.equal((await receiptLots()).length, 9);

  // Another account sees none of it and cannot read it.
  const stranger = await device('receipt-other@example.test', false);
  await stranger.page.goto(origin + '/pantry');
  await expect(stranger.page.getByText('У холодильнику поки порожньо')).toBeVisible({ timeout: 20000 });
  await signInWithEmailAndPassword(other.auth, 'receipt-other@example.test', password);
  await assert.rejects(getDocs(collection(other.database, 'users', user.uid, 'pantryLots')), /permission/i);

  assert.deepEqual(errors, []);
  console.log('firebase receipt flow: ok');
} finally {
  await browser.close();
  await Promise.all(apps.map((app) => deleteApp(app)));
  await new Promise((resolve) => server.httpServer.close(resolve));
}
