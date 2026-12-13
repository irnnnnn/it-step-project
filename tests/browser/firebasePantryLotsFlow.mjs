import assert from 'node:assert/strict';
import { chromium, expect } from 'playwright/test';
import { build, preview } from 'vite';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { pantryDate } from '../../src/lib/pantryDetails.ts';
import { ACCOUNT_DEFAULTS } from '../../src/lib/accountDefaults.ts';
import { legacyLotRecords, pantryLotFingerprint } from '../../src/lib/firebase/pantryRecords.ts';
import { cloudCacheKey } from '../../src/lib/firebase/cloudSync.ts';
import { createUserRepository } from '../../src/lib/firebase/repository.ts';
import { addSecondMilkLot, checkMilkLots, editMilkLot, milkCard, openMilkLots, secondMilkDates } from './pantryMilkScenario.mjs';
import { openAccountCloud } from './accountNavigation.mjs';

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
const app = initializeApp({ projectId, apiKey }, 'seed-migrating-pantry');
const auth = getAuth(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const database = getFirestore(app);
connectFirestoreEmulator(database, '127.0.0.1', 8088);
const email = 'persistent-pantry@example.test';
const password = 'OriginalDemo1!';
const manualEmail = 'manual-milk-lots@example.test';
const firstExpiry = pantryDate();
const freshExpiry = pantryDate(new Date(Date.now() + 30 * 86_400_000));
const button = (root, name) => root.getByRole('button', { name, exact: true });
const errors = [];
try {
  await createUserWithEmailAndPassword(auth, email, password);
  const repo = createUserRepository(database, auth);
  const legacy = { collection: 'pantry', id: 'milk', data: { present: true, quantity: 500, unit: 'ml', lastOperationId: '0'.repeat(64) } };
  const details = { collection: 'pantryDetails', id: 'milk', data: { ingredientId: 'milk', name: null, quantity: null, unit: null,
    expiresOn: firstExpiry, openedOn: null } };
  const purchase = { collection: 'shoppingItems', id: 'checked-milk', data: { week: null, localId: 'checked-milk', source: 'custom',
    pantryId: null, name: 'Молоко з магазину', category: 'Інше', quantity: 1, amount: null, unit: null, checked: true,
    checkedQuantity: null, checkedUnit: null, checkedOfferId: null, checkToken: 'milk-purchase', basis: null, fulfilled: false } };
  await repo.applySync([legacy, details, purchase].map((after) => ({ before: null, after })), { kind: 'adjust', operationId: 'seed-pantry' });

  async function login(page, accountEmail) {
    await page.goto(origin + '/account');
    await page.getByLabel('Електронна пошта', { exact: true }).fill(accountEmail);
    await page.getByLabel('Пароль', { exact: true }).fill(password);
    await button(page, 'Увійти').click();
    await openAccountCloud(page);
    await expect(page.getByText('Усі зміни збережено')).toBeVisible({ timeout: 20000 });
  }

  async function device(guestLots = false, accountEmail = email, mobile = true) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: mobile, hasTouch: mobile,
    });
    await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    if (guestLots) {
      await page.addInitScript(() => {
        if (localStorage.getItem('smakota-cart')) return;
        const lot = { id: 'guest-flour', ingredientId: 'flour', name: null, stock: { quantity: 400, unit: 'g' },
          acquiredOn: null, expiresOn: null, openedOn: null, createdAt: null, updatedAt: null, note: null };
        localStorage.setItem('smakota-cart', JSON.stringify({ version: 6, data: { pantryLots: { [lot.id]: lot } } }));
      });
    }
    await login(page, accountEmail);
    return { context, page };
  }

  const first = await device(true);
  const second = await device();
  for (const { page } of [first, second]) {
    await page.goto(origin + '/shopping-list');
    await button(page, 'Перенести в запаси').click();
    const dialog = page.getByRole('dialog', { name: 'Перенести покупки в запаси' });
    await dialog.getByRole('combobox', { name: 'Продукт у запасах · Молоко з магазину' }).selectOption('milk');
    await dialog.getByRole('spinbutton', { name: 'Придбано · Молоко з магазину' }).fill('1000');
    await dialog.getByRole('combobox', { name: 'Одиниця · Молоко з магазину' }).selectOption('ml');
    await dialog.getByLabel('Термін придатності · Молоко з магазину', { exact: true }).fill(freshExpiry);
  }
  await Promise.all([first, second].map(({ page }) => page.getByRole('dialog', { name: 'Перенести покупки в запаси' })
    .locator('form').evaluate((form) => form.requestSubmit())));
  await expect.poll(async () => (await repo.list('pantryLots')).records.map((record) => record.data.quantity).sort((a, b) => a - b),
    { timeout: 25000 }).toEqual([500, 1000]);
  for (const { page } of [first, second]) {
    await page.goto(origin + '/pantry');
    await expect(page.getByText('1,5 л', { exact: true })).toBeVisible({ timeout: 20000 });
  }
  await button(second.page, 'Партії · Молоко').click();
  const lots = second.page.getByRole('dialog', { name: 'Партії · Молоко' });
  const fresh = lots.getByRole('listitem').filter({ hasText: freshExpiry });
  await second.context.setOffline(true);
  await button(fresh, 'Редагувати').click();
  await lots.getByLabel('Кількість', { exact: true }).fill('900');
  await button(lots, 'Зберегти').click();
  await expect(fresh).toContainText('900 мл');
  await second.context.setOffline(false);
  await expect(first.page.getByText('1,4 л', { exact: true })).toBeVisible({ timeout: 20000 });
  await second.page.reload();
  await expect(second.page.getByText('1,4 л', { exact: true })).toBeVisible({ timeout: 20000 });


  await first.page.goto(origin + '/recipes');
  await first.page.getByRole('searchbox', { name: 'Пошук рецептів' }).fill('Налисники з кисломолочним сиром');
  const dish = first.page.getByRole('article').filter({ has: first.page.getByRole('heading', { name: 'Налисники з кисломолочним сиром' }) });
  await dish.getByRole('heading', { name: 'Налисники з кисломолочним сиром', exact: true }).click();
  await button(first.page, 'Позначити приготованим').click();
  const record = first.page.getByRole('dialog', { name: 'Позначити приготованим' });
  await record.getByRole('spinbutton', { name: 'Використано · Молоко' }).fill('600');
  await button(record, 'Підтвердити приготування').click();
  await expect.poll(async () => (await repo.list('pantryLots')).records.map(({ data }) => [data.quantity, data.depleted]).sort((a, b) => a[0] - b[0]),
    { timeout: 20000 }).toEqual([[500, true], [800, false]]);
  assert.equal((await repo.list('cookingLotDeductions')).records.length, 2);
  await first.page.goto(origin + '/cookbook');
  await first.page.getByRole('button', { name: /Історія приготувань/ }).click();
  await button(first.page, 'Скасувати списання').click();
  await expect.poll(async () => (await repo.list('pantryLots')).records.map(({ data }) => [data.quantity, data.depleted]).sort((a, b) => a[0] - b[0]),
    { timeout: 20000 }).toEqual([[500, false], [900, false]]);

  await first.page.goto(origin + '/account');
  await openAccountCloud(first.page);
  await button(first.page, 'Переглянути гостьові дані').click();
  await expect(button(first.page, 'Перенести дані до акаунту')).toBeEnabled({ timeout: 15000 });
  await button(first.page, 'Перенести дані до акаунту').click();
  await expect(first.page.getByText('Дані перенесено.')).toBeVisible({ timeout: 20000 });
  await second.page.goto(origin + '/pantry');
  await expect(second.page.getByText('400 г', { exact: true })).toBeVisible({ timeout: 20000 });
  await button(first.page, 'Переглянути гостьові дані').click();
  await expect(first.page.getByText(/Доступно для перенесення 0/)).toBeVisible({ timeout: 15000 });
  assert.equal((await repo.list('pantryLots')).records.filter(({ data }) => data.ingredientId === 'flour').length, 1);
  await createUserWithEmailAndPassword(auth, manualEmail, password);
  const manualRepo = createUserRepository(database, auth);
  const originalMilk = { ...legacy, data: { ...legacy.data, quantity: 1, unit: 'l' } };
  const originalDates = { ...details, data: { ...details.data, expiresOn: null } };
  await manualRepo.applySync([originalMilk, originalDates].map((after) => ({ before: null, after })),
    { kind: 'adjust', operationId: 'seed-manual-milk' });
  const phone = await device(false, manualEmail);
  const desktop = await device(false, manualEmail, false);
  await Promise.all([phone, desktop].map(({ page }) => page.goto(origin + '/pantry')));
  await expect(milkCard(phone.page)).toContainText('Партій: 1');
  assert.equal(await manualRepo.get('pantryMigration', 'main'), null);
  // Simulate a previously saved offline edit of an independent record. Firestore
  // determines the conflict against the cloud value, just as on the next login.
  const goals = { collection: 'nutritionGoals', id: 'main', data: { ...ACCOUNT_DEFAULTS.nutritionGoals, kcal: 1800 } };
  await manualRepo.applySync([{ before: null, after: goals }], { kind: 'adjust', operationId: 'cloud-goals' });
  const cacheKey = cloudCacheKey(auth.currentUser.uid);
  await phone.page.evaluate(({ cacheKey, goals }) => {
    const cache = JSON.parse(localStorage.getItem(cacheKey));
    const key = 'smakota-account-goals';
    const before = { [key]: JSON.stringify({ version: 1, data: { ...goals.data, kcal: 1600 } }) };
    const after = { [key]: JSON.stringify({ version: 1, data: { ...goals.data, kcal: 2000 } }) };
    cache.operations.push({ id: 'offline-nutrition', key, before, after, week: '2026-12-07', stagedAt: '2026-12-12T10:00:00.000Z' });
    localStorage.setItem(cacheKey, JSON.stringify(cache));
  }, { cacheKey, goals });
  await phone.page.reload();
  await expect.poll(() => phone.page.evaluate((key) =>
    JSON.parse(localStorage.getItem(key)).failures['offline-nutrition']?.code, cacheKey)).toEqual('conflict');
  const expectedFirstDates = { acquiredOn: '2026-12-10', openedOn: '2026-12-11', expiresOn: '2026-12-16' };
  const firstEdit = await openMilkLots(phone.page);
  await expect(firstEdit.getByText('Термін невідомий')).toBeVisible();
  await button(firstEdit, 'Редагувати').click();
  const firstForm = firstEdit.getByRole('form', { name: 'Редагувати наявну партію' });
  await expect(firstForm.getByLabel('Кількість', { exact: true })).toHaveValue('1');
  await expect(firstForm.getByLabel('Одиниця', { exact: true })).toHaveValue('l');
  await firstForm.getByLabel('Дата придбання', { exact: true }).fill(expectedFirstDates.acquiredOn);
  await firstForm.getByLabel('Термін придатності', { exact: true }).fill(expectedFirstDates.expiresOn);
  await firstForm.getByLabel('Відкрито', { exact: true }).fill(expectedFirstDates.openedOn);
  await phone.context.setOffline(true);
  await button(firstForm, 'Зберегти').click();
  await expect(firstEdit.getByRole('alert')).toContainText('недоступне');
  await expect(firstForm.getByLabel('Дата придбання', { exact: true })).toHaveValue(expectedFirstDates.acquiredOn);
  await expect(firstForm.getByLabel('Відкрито', { exact: true })).toHaveValue(expectedFirstDates.openedOn);
  await expect(firstForm.getByLabel('Термін придатності', { exact: true })).toHaveValue(expectedFirstDates.expiresOn);
  assert.equal(await manualRepo.get('pantryMigration', 'main'), null);
  await phone.context.setOffline(false);
  await button(firstEdit, 'Повторити').click();
  await expect(firstEdit.getByText(/Придбано 2026-12-10.*Відкрито 2026-12-11/)).toBeVisible({ timeout: 20000 });
  await expect.poll(async () => (await manualRepo.get('pantryLots', 'legacy-ingredient-milk'))?.data.expiresOn,
    { timeout: 20000 }).toEqual('2026-12-16');
  assert.equal((await manualRepo.get('pantryMigration', 'main')).revision, 2);
  assert.equal((await manualRepo.get('pantryLots', 'legacy-ingredient-milk')).revision, 2);
  assert.equal((await manualRepo.get('pantry', 'milk')).revision, 1);
  assert.equal((await manualRepo.list('lotOperations')).records.length, 1);
  await expect.poll(() => phone.page.evaluate((key) =>
    JSON.parse(localStorage.getItem(key)).failures['offline-nutrition']?.code, cacheKey)).toEqual('conflict');
  await button(firstEdit, 'Закрити вікно').click();
  const manualPicker = await addSecondMilkLot(phone.page);
  await button(manualPicker, 'Закрити вікно').click();
  await expect(milkCard(desktop.page)).toContainText('1,5 л', { timeout: 20000 });
  await expect(milkCard(desktop.page)).toHaveCount(1);
  await desktop.page.reload();
  const desktopLots = await openMilkLots(desktop.page);
  await checkMilkLots(desktopLots, 'uk', expectedFirstDates);
  await expect(desktopLots.getByRole('listitem').filter({ hasText: expectedFirstDates.expiresOn })).toContainText(expectedFirstDates.acquiredOn);
  const mobileLots = await openMilkLots(phone.page);
  await checkMilkLots(mobileLots, 'uk', expectedFirstDates);
  await phone.context.setOffline(true);
  await Promise.all([
    editMilkLot(mobileLots, expectedFirstDates.expiresOn, { openedOn: '2026-12-13' }),
    editMilkLot(desktopLots, secondMilkDates.expiresOn, { quantity: '450' }),
  ]);
  await phone.context.setOffline(false);
  await expect.poll(async () => (await manualRepo.list('pantryLots')).records.map(({ data }) =>
    [data.expiresOn, data.openedOn, data.quantity]).sort(), { timeout: 20000 }).toEqual([
    ['2026-12-15', '2026-12-01', 450], ['2026-12-16', '2026-12-13', 1],
  ]);
  await desktop.page.goto(origin + '/account');
  await button(desktop.page, 'Вийти з акаунта').click();
  // Sign-out first lets queued changes finish; wait for it before navigating.
  await expect(desktop.page.getByRole('heading', { name: 'Увійти до Смакоти' })).toBeVisible({ timeout: 30000 });
  await login(desktop.page, manualEmail);
  await desktop.page.goto(origin + '/pantry');
  await expect(milkCard(desktop.page)).toContainText('1,45 л');
  await button(desktop.page, 'EN').click();
  const restoredLots = await openMilkLots(desktop.page, 'en');
  await expect(restoredLots.getByRole('listitem').filter({ hasText: '2026-12-15' })).toContainText('450 mL');
  await expect(restoredLots.getByRole('listitem').filter({ hasText: expectedFirstDates.expiresOn })).toContainText('Opened 2026-12-13');
  // Both devices edit the same migrated lot from the same base. The later
  // transaction must preserve the winning value until the user resolves it.
  await expect(mobileLots.getByRole('listitem').filter({ hasText: expectedFirstDates.expiresOn })).toContainText('2026-12-13');
  await phone.context.setOffline(true);
  await editMilkLot(mobileLots, expectedFirstDates.expiresOn, { openedOn: '2026-12-14' });
  await editMilkLot(restoredLots, expectedFirstDates.expiresOn, { openedOn: '2026-12-15' }, 'en');
  await expect.poll(async () => (await manualRepo.get('pantryLots', 'legacy-ingredient-milk')).data.openedOn).toEqual('2026-12-15');
  await phone.context.setOffline(false);
  await expect.poll(() => phone.page.evaluate((key) => Object.values(JSON.parse(localStorage.getItem(key)).failures)
    .some(({ records }) => records?.some((record) => record.key === 'pantryLots/legacy-ingredient-milk')), cacheKey)).toEqual(true);
  await phone.page.goto(origin + '/account');
  await openAccountCloud(phone.page);
  const conflict = phone.page.getByRole('listitem').filter({ hasText: 'Pantry lot' });
  await expect(conflict).toContainText('2026-12-14');
  await expect(conflict).toContainText('2026-12-15');
  await conflict.getByRole('button', { name: 'Keep the cloud version' }).click();
  await expect(conflict).toHaveCount(0);
  assert.equal((await manualRepo.get('pantryLots', 'legacy-ingredient-milk')).data.openedOn, '2026-12-15');

  // A pre-sync legacy write did not advance syncSignals. Recover from the
  // browser's cached 1 L, keeping the actual 1.25 L and all draft dates.
  const staleEmail = 'stale-legacy-pantry@example.test';
  await createUserWithEmailAndPassword(auth, staleEmail, password);
  const staleRepo = createUserRepository(database, auth);
  await staleRepo.applySync([{ before: null, after: originalMilk }], { kind: 'adjust', operationId: 'seed-stale-legacy' });
  const staleDevice = await device(false, staleEmail);
  await staleDevice.page.goto(origin + '/pantry');
  const staleDialog = await openMilkLots(staleDevice.page);
  await button(staleDialog, 'Редагувати').click();
  await staleDialog.getByLabel('Дата придбання', { exact: true }).fill(expectedFirstDates.acquiredOn);
  const staleSignal = await staleRepo.readSignal();
  await staleRepo.commitInventory({ kind: 'adjust', sourceId: 'legacy-without-signal', changes: [
    { ingredientId: 'milk', expectedRevision: 1, stock: { quantity: 1.25, unit: 'l' } },
  ] });
  assert.deepEqual(await staleRepo.readSignal(), staleSignal);
  await button(staleDialog, 'Зберегти').click();
  await expect(staleDialog.getByRole('alert')).toContainText('версії, яку ви редагували', { timeout: 20000 });
  await expect(staleDialog.getByLabel('Дата придбання', { exact: true })).toHaveValue(expectedFirstDates.acquiredOn);
  assert.equal((await staleRepo.get('pantryLots', 'legacy-ingredient-milk')).data.quantity, 1.25);
  await button(staleDialog, 'Відкрити актуальну партію').click();
  await expect(staleDialog.getByLabel('Кількість', { exact: true })).toHaveValue('1,25');

  // Resume a migration previously interrupted after one of two lots was copied.
  const interruptedEmail = 'interrupted-pantry@example.test';
  await createUserWithEmailAndPassword(auth, interruptedEmail, password);
  const resumedRepo = createUserRepository(database, auth);
  const flour = { ...originalMilk, id: 'flour', data: { ...originalMilk.data, quantity: 600, unit: 'g' } };
  await resumedRepo.applySync([originalMilk, flour].map((after) => ({ before: null, after })),
    { kind: 'adjust', operationId: 'seed-resume' });
  const initialSignal = await resumedRepo.readSignal();
  const legacyLots = legacyLotRecords({ 'pantry/milk': originalMilk, 'pantry/flour': flour });
  const marker = { collection: 'pantryMigration', id: 'main', data: { complete: false, count: legacyLots.length,
    fingerprint: await pantryLotFingerprint(legacyLots), stockVersion: initialSignal.versions.pantry,
    detailsVersion: initialSignal.versions.pantryDetails } };
  await resumedRepo.applySync([{ before: null, after: marker }],
    { kind: 'import', operationId: 'interrupted-marker', pantryMigration: true });
  await resumedRepo.applySync([{ before: null, after: legacyLots[0] }],
    { kind: 'import', operationId: 'interrupted-first-lot', pantryMigration: true });
  const resumedDevice = await device(false, interruptedEmail);
  await resumedDevice.page.goto(origin + '/pantry');
  await expect(milkCard(resumedDevice.page)).toContainText('1 л');
  assert.equal((await resumedRepo.get('pantryMigration', 'main')).data.complete, true);
  assert.equal((await resumedRepo.get('pantryMigration', 'main')).revision, 2);
  assert.deepEqual((await resumedRepo.list('pantryLots')).records.map(({ id, revision }) => [id, revision]),
    [['legacy-ingredient-flour', 1], ['legacy-ingredient-milk', 1]]);
  assert.deepEqual(errors, []);
  console.log('Firebase pantry browser passed: exact first edit, offline retry, stale legacy cache, interrupted migration, genuine conflict resolution, two sessions, re-login, FEFO, transfer, and guest import.');
} finally {
  await browser.close();
  await deleteApp(app);
  server.httpServer.close();
}
