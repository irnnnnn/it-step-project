// Sync recovery against the Firebase emulators, through the real app and the real
// sync worker. Failures are injected by answering Firestore commits the way the
// server would (PERMISSION_DENIED, INTERNAL) or by cutting the network.
import assert from 'node:assert/strict';
import { chromium, expect } from 'playwright/test';
import { build, preview } from 'vite';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { cloudCacheKey } from '../../src/lib/firebase/cloudSync.ts';
import { createUserRepository } from '../../src/lib/firebase/repository.ts';
import { openAccountCloud, openAccountSection } from './accountNavigation.mjs';
import { addSecondMilkLot, checkMilkLots, milkCard, openMilkLots } from './pantryMilkScenario.mjs';
import { checkQueueRecovery } from './queueRecoveryFlow.mjs';

const projectId = 'demo-smakota';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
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
const app = initializeApp({ projectId, apiKey }, 'sync-recovery');
const auth = getAuth(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const database = getFirestore(app);
connectFirestoreEmulator(database, '127.0.0.1', 8088);
const password = 'RecoveryDemo1!';
const button = (root, name) => root.getByRole('button', { name, exact: true });
const errors = [];
const commits = '**/documents:commit*';
const grpcError = (status, code) => ({ status, contentType: 'application/json',
  body: JSON.stringify({ error: { code: status, message: 'injected by test', status: code } }) });

async function account(email) {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  return { uid: user.uid, repo: createUserRepository(database, auth) };
}
async function as(email) {
  const { user } = await signInWithEmailAndPassword(auth, email, password);
  return createUserRepository(database, { currentUser: user });
}

async function device({ mobile = false } = {}) {
  const context = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {});
  await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  return { context, page };
}

async function login(page, email) {
  await page.goto(origin + '/account');
  await page.getByLabel('Електронна пошта', { exact: true }).fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await button(page, 'Увійти').click();
  await openAccountCloud(page);
  await expect(page.getByText('Усі зміни збережено', { exact: true })).toBeVisible({ timeout: 20000 });
}

async function saveKcal(page, value) {
  await openAccountSection(page, 'nutrition');
  await page.getByLabel('Калорії, ккал').fill(String(value));
  await button(page, 'Зберегти зміни').click();
}

const cache = (page, uid) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), cloudCacheKey(uid));
const kcalOnServer = async (repo) => (await repo.get('nutritionGoals', 'main'))?.data.kcal ?? null;

try {
  // 1. Insufficient Firestore permissions for one queued change. Independent
  // changes keep syncing, the user sees re-login advice and can discard just
  // that change after confirming.
  const alice = 'sync-alice@example.test';
  const { uid: aliceUid, repo: aliceRepo } = await account(alice);
  const first = await device();
  await login(first.page, alice);
  await first.context.route(commits, (route) => route.request().postData()?.includes('/nutritionGoals/main')
    ? route.fulfill(grpcError(403, 'PERMISSION_DENIED')) : route.continue());
  await saveKcal(first.page, 2100);
  await openAccountSection(first.page, 'household');
  await first.page.getByLabel('Дорослі').fill('3');
  await button(first.page, 'Зберегти зміни').click();
  await expect.poll(async () => (await aliceRepo.get('householdDefaults', 'main'))?.data.adults, { timeout: 20000 }).toBe(3);
  await openAccountCloud(first.page);
  const denied = first.page.locator('[data-sync-failure="permission-denied"]');
  await expect(denied).toContainText('Цілі харчування', { timeout: 20000 });
  await expect(denied).toContainText('Спробуй увійти знову');
  await expect(first.page.getByText('Потрібно увійти знову', { exact: true })).toBeVisible();
  await expect(first.page.getByText(/Змін, ще не збережених у хмарі: 1\./)).toBeVisible();
  assert.equal(await kcalOnServer(aliceRepo), null);
  // Diagnostics: codes only, no account data.
  await button(first.page, 'Показати технічні відомості для підтримки').click();
  const report = await first.page.getByLabel('Діагностика синхронізації').textContent();
  assert.match(report, /"code": "permission-denied"/);
  assert.match(report, /"area": "personal"/);
  assert.doesNotMatch(report, new RegExp(`${aliceUid}|sync-alice|example\\.test|2100`));
  await button(denied, 'Відхилити цю локальну зміну').click();
  await button(denied, 'Залишити зміну').click();
  assert.equal((await cache(first.page, aliceUid)).operations.length, 1);
  await button(denied, 'Відхилити цю локальну зміну').click();
  await button(denied, 'Так, відхилити').click();
  await expect(first.page.getByText('Локальну зміну відхилено. Дані оновлено з хмари.')).toBeVisible({ timeout: 20000 });
  await expect(denied).toHaveCount(0);
  await expect(first.page.getByText('Усі зміни збережено', { exact: true })).toBeVisible({ timeout: 20000 });
  assert.deepEqual((await cache(first.page, aliceUid)).operations, []);
  await openAccountSection(first.page, 'nutrition');
  await expect(first.page.getByLabel('Калорії, ккал')).toHaveValue('');
  assert.equal((await aliceRepo.get('householdDefaults', 'main')).data.adults, 3);
  await first.context.unroute(commits);

  // 2. A temporary server error retries on its own with a delay and saves once.
  let injected = 0;
  await first.context.route(commits, (route) => {
    if (route.request().postData()?.includes('/nutritionGoals/main') && injected < 6) {
      injected++;
      return route.fulfill(grpcError(500, 'INTERNAL'));
    }
    return route.continue();
  });
  await saveKcal(first.page, 1900);
  await expect.poll(() => kcalOnServer(aliceRepo), { timeout: 60000 }).toBe(1900);
  assert.ok(injected >= 6, `only ${injected} injected failures`);
  await openAccountCloud(first.page);
  await expect(first.page.getByText('Усі зміни збережено', { exact: true })).toBeVisible({ timeout: 20000 });
  await expect(first.page.getByText(/Остання успішна синхронізація на цьому пристрої:/)).toBeVisible();
  await first.context.unroute(commits);

  // 3. Network loss, page reload and retry after reconnecting.
  await first.context.setOffline(true);
  await saveKcal(first.page, 2000);
  await expect(first.page.getByText('Зміни збережено на цьому пристрої.')).toBeVisible();
  await first.context.setOffline(false);
  await first.context.route('http://127.0.0.1:8088/**', (route) => route.abort('internetdisconnected'));
  await first.page.reload();
  await openAccountCloud(first.page);
  await expect(first.page.getByText(/Змін, ще не збережених у хмарі: 1\./)).toBeVisible({ timeout: 20000 });
  assert.equal(await kcalOnServer(aliceRepo), 1900);
  await first.context.unroute('http://127.0.0.1:8088/**');
  await button(first.page, 'Повторити').click().catch(() => {});
  await expect.poll(() => kcalOnServer(aliceRepo), { timeout: 60000 }).toBe(2000);
  await expect(first.page.getByText('Усі зміни збережено', { exact: true })).toBeVisible({ timeout: 60000 });

  // 4. Sign-out with an unsaved change, another account, and re-login.
  await first.context.setOffline(true);
  await saveKcal(first.page, 2200);
  await button(first.page, 'Вийти з акаунта').click();
  const guard = first.page.getByRole('dialog', { name: 'Є незбережені зміни' });
  await expect(guard).toContainText('Ще не збережено в хмарі: 1.');
  await button(guard, 'Залишитися в акаунті').click();
  await expect(guard).toHaveCount(0);
  await expect(first.page.getByLabel('Калорії, ккал')).toHaveValue('2200');
  await button(first.page, 'Вийти з акаунта').click();
  await button(guard, 'Спробувати зберегти зараз').click();
  await expect(guard.getByRole('status')).toContainText('Немає підключення до інтернету');
  await button(guard, 'Вийти, залишивши зміни на цьому пристрої').click();
  await expect(first.page.getByRole('heading', { name: 'Увійти до Смакоти' })).toBeVisible();
  const kept = await cache(first.page, aliceUid);
  assert.equal(kept.operations.length, 1, 'the queue survives a normal sign-out');
  assert.equal(await first.page.evaluate(() => localStorage.getItem('smakota-account-goals')), null, 'nothing leaks to guest mode');
  await first.context.setOffline(false);
  const bob = 'sync-bob@example.test';
  const { uid: bobUid, repo: bobRepo } = await account(bob);
  await login(first.page, bob);
  await openAccountSection(first.page, 'nutrition');
  await expect(first.page.getByLabel('Калорії, ккал')).toHaveValue('');
  assert.equal(await kcalOnServer(bobRepo), null);
  assert.equal(await kcalOnServer(await as(alice)), 2000);
  assert.equal((await cache(first.page, aliceUid)).operations.length, 1, 'another account does not touch the queue');
  assert.deepEqual((await cache(first.page, bobUid)).operations, []);
  await openAccountSection(first.page, 'profile');
  await button(first.page, 'Вийти з акаунта').click();
  await expect(first.page.getByRole('heading', { name: 'Увійти до Смакоти' })).toBeVisible();
  await login(first.page, alice);
  await expect.poll(async () => kcalOnServer(await as(alice)), { timeout: 30000 }).toBe(2200);
  assert.deepEqual((await cache(first.page, aliceUid)).operations, []);

  // 5. A real conflict between two devices: nothing is overwritten silently.
  const second = await device({ mobile: true });
  await login(second.page, alice);
  await second.context.setOffline(true);
  await saveKcal(second.page, 2500);
  await saveKcal(first.page, 2600);
  await expect.poll(async () => kcalOnServer(await as(alice)), { timeout: 20000 }).toBe(2600);
  await second.context.setOffline(false);
  await expect(second.page.getByRole('alert').getByText('Потрібно вирішити конфлікт')).toBeVisible({ timeout: 30000 });
  assert.equal(await kcalOnServer(await as(alice)), 2600);
  await openAccountCloud(second.page);
  await expect(second.page.locator('[data-sync-failure="revision-conflict"]')).toBeVisible();
  await button(second.page, 'Зберегти хмарну версію').click();
  await expect(second.page.getByText('Усі зміни збережено', { exact: true })).toBeVisible({ timeout: 20000 });
  await openAccountSection(second.page, 'nutrition');
  await expect(second.page.getByLabel('Калорії, ккал')).toHaveValue('2600');
  assert.equal(await kcalOnServer(await as(alice)), 2600);
  await second.context.close();

  // 6. Cooking: an offline confirmation is explained as such, nothing is
  // deducted, and the next confirmation deducts exactly once.
  const cook = 'sync-cook@example.test';
  const { uid: cookUid, repo: cookRepo } = await account(cook);
  await cookRepo.applySync([{ before: null, after: { collection: 'pantry', id: 'milk',
    data: { present: true, quantity: 1, unit: 'l', lastOperationId: '0'.repeat(64) } } }], { kind: 'adjust', operationId: 'seed-cook' });
  const kitchen = await device();
  await login(kitchen.page, cook);
  await kitchen.page.goto(origin + '/pantry');
  await expect(milkCard(kitchen.page)).toContainText('1 л', { timeout: 20000 });
  await kitchen.page.goto(origin + '/recipes');
  await kitchen.page.getByRole('searchbox', { name: 'Пошук рецептів' }).fill('Налисники з кисломолочним сиром');
  await kitchen.page.getByRole('heading', { name: 'Налисники з кисломолочним сиром', exact: true }).first().click();
  await button(kitchen.page, 'Позначити приготованим').click();
  const record = kitchen.page.getByRole('dialog', { name: 'Позначити приготованим' });
  await record.getByRole('spinbutton', { name: 'Використано · Молоко' }).fill('300');
  await kitchen.context.setOffline(true);
  await button(record, 'Підтвердити приготування').click();
  const alert = record.getByRole('alert');
  await expect(alert).toContainText('Немає підключення до інтернету');
  await expect(alert).toContainText('Приготування не записано');
  await expect(alert).not.toContainText('Запаси змінилися');
  await kitchen.context.setOffline(false);
  await expect.poll(() => kitchen.page.evaluate(() => navigator.onLine)).toBe(true);
  // A double click must not deduct twice.
  await button(record, 'Підтвердити приготування').dblclick();
  await expect(record).toHaveCount(0, { timeout: 30000 });
  const lotsAfterCooking = async () => (await cookRepo.list('pantryLots')).records.map(({ data }) => data.quantity);
  const legacyAfterCooking = async () => (await cookRepo.get('pantry', 'milk'))?.data.quantity;
  await expect.poll(async () => {
    const lots = await lotsAfterCooking();
    return lots.length ? lots : [await legacyAfterCooking()];
  }, { timeout: 20000 }).toEqual([0.7]);
  assert.equal((await cookRepo.list('cookingHistory')).records.length, 1);
  await expect.poll(async () => (await cache(kitchen.page, cookUid)).operations.length, { timeout: 20000 }).toBe(0);
  assert.equal((await cookRepo.list('cookingHistory')).records.length, 1);
  await kitchen.context.close();

  // 7. Independent review of the pantry lots migration: legacy 1 L of milk without
  // dates, first exact edit, a second lot, reload and a second device. No device
  // may report a revision conflict.
  const milk = 'sync-milk@example.test';
  const { uid: milkUid, repo: milkRepo } = await account(milk);
  await milkRepo.applySync([{ before: null, after: { collection: 'pantry', id: 'milk',
    data: { present: true, quantity: 1, unit: 'l', lastOperationId: '0'.repeat(64) } } }], { kind: 'adjust', operationId: 'seed-milk' });
  const phone = await device({ mobile: true });
  await login(phone.page, milk);
  await phone.page.goto(origin + '/pantry');
  const lots = await openMilkLots(phone.page);
  await expect(lots.getByText('Термін невідомий')).toBeVisible();
  await button(lots, 'Редагувати').click();
  const form = lots.getByRole('form', { name: 'Редагувати наявну партію' });
  const dates = { acquiredOn: '2026-12-10', openedOn: '2026-12-12', expiresOn: '2026-12-26' };
  await form.getByLabel('Дата придбання', { exact: true }).fill(dates.acquiredOn);
  await form.getByLabel('Відкрито', { exact: true }).fill(dates.openedOn);
  await form.getByLabel('Термін придатності', { exact: true }).fill(dates.expiresOn);
  await button(form, 'Зберегти').click();
  await expect(form).toHaveCount(0, { timeout: 20000 });
  await button(lots, 'Закрити вікно').click();
  const picker = await addSecondMilkLot(phone.page);
  await button(picker, 'Закрити вікно').click();
  await phone.page.reload();
  await checkMilkLots(await openMilkLots(phone.page), 'uk', dates);
  const desktop = await device();
  await login(desktop.page, milk);
  await desktop.page.goto(origin + '/pantry');
  await expect(milkCard(desktop.page)).toContainText('1,5 л', { timeout: 20000 });
  await checkMilkLots(await openMilkLots(desktop.page), 'uk', dates);
  for (const { page } of [phone, desktop]) {
    const state = await cache(page, milkUid);
    assert.deepEqual(state.failures, {}, 'no device reports a conflict');
    assert.deepEqual(state.operations, []);
  }
  const migrated = await milkRepo.get('pantryLots', 'legacy-ingredient-milk');
  assert.equal(migrated.revision, 2, 'one migration write and one edit');
  assert.equal((await milkRepo.get('pantryMigration', 'main')).data.complete, true);
  assert.equal((await milkRepo.list('pantryLots')).records.length, 2);
  await phone.context.close();
  await desktop.context.close();

  // 8. Codex's receipt and operation-collision checks still hold with the new worker.
  // firebaseAuthFlow.mjs runs them in the full suite; run them here when it cannot run
  // (its account must not already exist in the emulator).
  if (process.env.SMAKOTA_SYNC_QUEUE_RECOVERY === '1') await checkQueueRecovery(browser, origin, auth, password);

  assert.deepEqual(errors, []);
  console.log('Sync recovery browser passed: permission denial with independent queue, confirmed discard, diagnostics, automatic retry, reload and reconnect, sign-out guard, account isolation and re-login, two-device conflict, offline cooking without false stock message or double deduction, pantry lots without false conflicts' +
    (process.env.SMAKOTA_SYNC_QUEUE_RECOVERY === '1' ? ', receipt collisions.' : '.'));
} finally {
  await browser.close();
  await deleteApp(app);
  server.httpServer.close();
}
