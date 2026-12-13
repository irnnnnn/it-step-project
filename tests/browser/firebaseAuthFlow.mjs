import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, expect, webkit } from 'playwright/test';
import { build, preview } from 'vite';
import { deleteApp, initializeApp } from 'firebase/app';
import { applyActionCode, confirmPasswordReset, connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signOut as signOutSdk } from 'firebase/auth';

import { openAccountCloud, openAccountSection } from './accountNavigation.mjs';
import { checkProfileMenu } from './profileMenuFlow.mjs';
import { checkQueueRecovery } from './queueRecoveryFlow.mjs';

const projectId = 'demo-smakota';
const authOrigin = 'http://127.0.0.1:9099';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8088');

const publicConfig = {
  VITE_FIREBASE_API_KEY: 'AIza' + 'a'.repeat(35),
  VITE_FIREBASE_AUTH_DOMAIN: 'demo-smakota.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: projectId,
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
  VITE_FIREBASE_USE_EMULATORS: 'true',
};
Object.assign(process.env, publicConfig);
const outDir = process.env.SMAKOTA_FIREBASE_DIST ?? 'dist';
await build({ logLevel: 'error', build: { outDir } });
const assetsDir = join(outDir, 'assets');
const artifacts = (await readdir(assetsDir)).filter((name) => name.endsWith('.js'));
const code = await Promise.all(artifacts.map((file) => readFile(join(assetsDir, file), 'utf8')));
const bundle = code.join('\n');
const firestoreChunks = new Set(artifacts.filter((_, index) => code[index].includes('firestore.googleapis.com')));
assert.ok(firestoreChunks.size > 0, 'The emulator build must include a Firestore SDK chunk');
for (const [field, value] of Object.entries(publicConfig)) {
  assert.ok(bundle.includes(value), `Production bundle is missing ${field}`);
}
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;

const app = initializeApp({ projectId, apiKey: publicConfig.VITE_FIREBASE_API_KEY }, 'test-email-actions');
const actionAuth = getAuth(app);
connectAuthEmulator(actionAuth, authOrigin, { disableWarnings: true });

async function codeFor(email, requestType) {
  let code;
  await expect.poll(async () => {
    const response = await fetch(`${authOrigin}/emulator/v1/projects/${projectId}/oobCodes`);
    assert.ok(response.ok, 'Could not read emulator email actions');
    const { oobCodes } = await response.json();
    code = oobCodes.find((entry) => entry.email === email && entry.requestType === requestType)?.oobCode;
    return Boolean(code);
  }).toBe(true);
  return code;
}

const password = 'OriginalDemo1!';
const replacement = 'ReplacementDemo2!';
const alice = 'mobile-alice@example.test';
const bob = 'mobile-bob@example.test';
const errors = [];
let browser;

const account = (page) => page.goto(origin + '/account');
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });
const heading = (page, name) => page.getByRole('heading', { name, exact: true });
const locales = { email: 'Електронна пошта', password: 'Пароль', profile: 'Мій профіль' };
const signOut = async (page) => {
  await button(page, 'Вийти з акаунта').click();
  await expect(heading(page, 'Увійти до Смакоти')).toBeVisible();
};
async function enroll(page, name, email, testForm = false) {
  await button(page, 'Створити акаунт').click();
  await page.getByLabel('Ім’я', { exact: true }).fill(name);
  await page.getByLabel(locales.email, { exact: true }).fill(email);
  const passwordField = page.getByLabel(locales.password, { exact: true });
  await passwordField.fill(password);
  const confirmation = page.getByLabel('Підтвердити пароль');
  if (testForm) {
    await button(page, 'Показати пароль').click();
    await expect(passwordField).toHaveAttribute('type', 'text');
    await button(page, 'Приховати пароль').click();
    await expect(passwordField).toHaveAttribute('type', 'password');
    await confirmation.fill('IncorrectConfirmation');
    await button(page, 'Зареєструватися').click();
    await expect(page.getByRole('alert')).toHaveText('Паролі не збігаються.');
  }
  await confirmation.fill(password);
  await button(page, 'Зареєструватися').click();
  await expect(heading(page, locales.profile)).toBeVisible();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  await expect(page.getByText('Хмарне збереження та перенесення')).toHaveCount(0);
  await expect(button(page, 'Переглянути гостьові дані')).toHaveCount(0);
  await page.getByRole('link', { name: 'Пошта потребує підтвердження' }).click();
  await expect(heading(page, 'Підтвердь електронну пошту')).toBeVisible();
  await expect(page.getByText('Лист підтвердження надіслано.')).toBeVisible();
  await expect(button(page, /Повторити через \d+ с/)).toBeDisabled();
}
async function login(page, email, value) {
  await page.getByLabel(locales.email, { exact: true }).fill(email);
  await page.getByLabel(locales.password, { exact: true }).fill(value);
  await button(page, 'Увійти').click();
}
async function addPantry(page, name) {
  await page.goto(origin + '/pantry');
  await button(page, 'Додати продукти').first().click();
  const picker = page.getByRole('dialog', { name: 'Додати продукти' });
  await picker.getByRole('checkbox', { name, exact: true }).check();
  await button(picker, 'Додати вибране').click();
  await expect(button(page, 'Редагувати · ' + name)).toBeVisible();
}
const emptyPantry = (page) => expect(heading(page, 'У холодильнику поки порожньо')).toBeVisible();

try {
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  const context = await browser.newContext({ viewport: { width: 320, height: 780 }, isMobile: true, hasTouch: true });
  await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  context.on('page', (openPage) => openPage.on('pageerror', (error) => errors.push(error.name)));
  const page = await context.newPage();
  const firestoreRequests = [];
  page.on('request', (request) => {
    const file = new URL(request.url()).pathname.split('/').at(-1);
    if (firestoreChunks.has(file)) firestoreRequests.push(file);
  });
  await addPantry(page, 'Картопля');
  await page.getByRole('link', { name: 'Увійти', exact: true }).click();
  await expect(heading(page, 'Увійти до Смакоти')).toBeVisible();
  assert.deepEqual(firestoreRequests, [], 'Signed-out pages must not load the Firestore SDK');
  for (const width of [320, 390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 780 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Account has horizontal overflow at ${width}px`);
  }
  await page.setViewportSize({ width: 320, height: 780 });
  await enroll(page, 'Олена', alice, true);
  assert.ok(firestoreRequests.length > 0, 'Firestore must load after signing in');
  await page.reload();
  await expect(heading(page, 'Підтвердь електронну пошту')).toBeVisible();
  await expect(button(page, /Повторити через \d+ с/)).toBeDisabled();
  await button(page, 'Перевірити підтвердження').click();
  await expect(page.getByText('Пошта ще не підтверджена.', { exact: false })).toBeVisible();
  await applyActionCode(actionAuth, await codeFor(alice, 'VERIFY_EMAIL'));
  await button(page, 'Перевірити підтвердження').click();
  await expect(page.getByText('Електронну пошту підтверджено', { exact: true })).toBeVisible();

  await openAccountCloud(page);
  await button(page, 'Переглянути гостьові дані').click();
  await expect(page.getByText(/Доступно для перенесення [1-9]/)).toBeVisible({ timeout: 15000 });
  await page.goto(origin + '/pantry');
  await emptyPantry(page);
  await addPantry(page, 'Куряче філе');
  await account(page);
  await button(page, 'Увімкнути темну тему').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.setViewportSize({ width: 1200, height: 860 });
  await button(page, 'EN').click();
  await expect(heading(page, 'My profile')).toBeVisible();
  await button(page, 'Profile menu').click();
  await expect(page.locator('#profile-menu')).toContainText(alice);
  await page.keyboard.press('Escape');
  await expect(button(page, 'Profile menu')).toBeFocused();
  await button(page, 'UA').click();
  await signOut(page);
  await page.goto(origin + '/pantry');
  await expect(button(page, 'Редагувати · Картопля')).toBeVisible();
  await expect(button(page, 'Редагувати · Куряче філе')).toHaveCount(0);

  await account(page);
  await enroll(page, 'Богдан', bob);
  await page.goto(origin + '/pantry');
  await emptyPantry(page);
  await addPantry(page, 'Морква');
  await account(page);
  await signOut(page);

  await button(page, 'Забули пароль?').click();
  await page.getByLabel(locales.email, { exact: true }).fill(alice);
  await button(page, 'Надіслати лист').click();
  await expect(page.getByText(/Якщо цю адресу зареєстровано/)).toBeVisible();
  await confirmPasswordReset(actionAuth, await codeFor(alice, 'PASSWORD_RESET'), replacement);
  await button(page, 'Назад до входу').click();
  await login(page, alice, password);
  await expect(page.getByText(/Не вдалося увійти/)).toBeVisible();
  await login(page, alice, replacement);
  await expect(page.getByText('Електронну пошту підтверджено', { exact: true })).toBeVisible();
  await page.goto(origin + '/pantry');
  await expect(button(page, 'Редагувати · Куряче філе')).toBeVisible();
  await expect(button(page, 'Редагувати · Морква')).toHaveCount(0);
  await expect(button(page, 'Редагувати · Картопля')).toHaveCount(0);

  // Firebase shares its auth session between tabs. Both app instances must change their data scope.
  const other = await context.newPage();
  await other.goto(origin + '/pantry');
  await expect(button(other, 'Редагувати · Куряче філе')).toBeVisible();
  await account(page);
  await signOut(page);
  await expect(button(other, 'Редагувати · Картопля')).toBeVisible();
  await login(page, bob, password);
  await expect(button(other, 'Редагувати · Морква')).toBeVisible();
  await expect(button(other, 'Редагувати · Куряче філе')).toHaveCount(0);
  await expect(button(other, 'Редагувати · Картопля')).toHaveCount(0);
  const independent = await browser.newContext();
  const traveler = await browser.newContext();
  for (const device of [independent, traveler]) {
    await device.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  }
  const firstDevice = await independent.newPage();
  const secondDevice = await traveler.newPage();
  const syncAccount = 'cross-device@example.test';
  await firstDevice.goto(origin + '/pantry');
  await firstDevice.evaluate(() => {
    const snapshots = {
      cart: { version: 5, data: { selectedStoreId: 'atb', pantryStock: { potato: { quantity: 325, unit: 'g' } },
        pantryDetails: { potato: { ingredientId: 'potato', name: null, stock: { quantity: null, unit: null },
          expiresOn: '2026-12-21', openedOn: '2026-12-07' } },
        customItems: [{ id: 'shopping-1', name: 'Чай з дому', category: 'Інше', quantity: 1, checked: true, checkedId: 'tea-check' }],
        cookingHistory: [{ id: 'history-1', recipeId: 'vegetable-ragout', servings: 3,
          cookedAt: '2026-12-07T11:00:00.000Z', note: '', reversed: false, deductions: [] }],
      } },
      planner: { version: 4, data: { menuWeek: '2026-12-07', menuEntries: [{ id: 'lunch', recipeId: 'vegetable-ragout',
        servings: 3, source: 'manual', day: 'mon', meal: 'lunch' }] } },
      cookbook: { version: 1, data: { favoriteIds: ['vegetable-ragout'], notes: { 'vegetable-ragout': 'Тестова нотатка' } } },
      'cooking:vegetable-ragout': { version: 1, data: { index: 1, completed: ['1'], servings: 3, finished: false, timers: {} } },
    };
    for (const [key, entry] of Object.entries(snapshots)) localStorage.setItem('smakota-' + key, JSON.stringify(entry));
  });
  await account(firstDevice);
  await enroll(firstDevice, 'Синхронізація', syncAccount);
  await openAccountCloud(firstDevice);
  await button(firstDevice, 'Переглянути гостьові дані').click();
  await expect(button(firstDevice, 'Перенести дані до акаунту')).toBeEnabled({ timeout: 15000 });
  await button(firstDevice, 'Перенести дані до акаунту').click();
  await expect(firstDevice.getByText('Дані перенесено.')).toBeVisible({ timeout: 20000 });
  await button(firstDevice, 'Переглянути гостьові дані').click();
  await expect(firstDevice.getByText(/Доступно для перенесення 0/)).toBeVisible({ timeout: 15000 });

  await account(secondDevice);
  await login(secondDevice, syncAccount, password);
  await expect(heading(secondDevice, locales.profile)).toBeVisible();
  await openAccountCloud(secondDevice);
  await expect(secondDevice.getByText('Усі зміни збережено')).toBeVisible({ timeout: 20000 });
  const cloudSnapshot = (view, key) => view.evaluate((name) => {
    const key = Object.keys(localStorage).find((item) => item.endsWith('"cloud-sync:v1"]'));
    const state = key && JSON.parse(localStorage.getItem(key));
    return state?.snapshots[name] && JSON.parse(state.snapshots[name]).data;
  }, key);
  const restoredCart = await cloudSnapshot(secondDevice, 'smakota-cart');
  assert.equal(restoredCart.pantryStock.potato.quantity, 325);
  assert.equal(restoredCart.cookingHistory.length, 1);
  assert.equal(restoredCart.customItems[0].checkedId, 'tea-check');
  assert.equal((await cloudSnapshot(secondDevice, 'smakota-planner')).menuEntries[0].servings, 3);
  assert.deepEqual((await cloudSnapshot(secondDevice, 'smakota-cookbook')).favoriteIds, ['vegetable-ragout']);
  assert.equal((await cloudSnapshot(secondDevice, 'smakota-cooking:vegetable-ragout')).index, 1);

  await firstDevice.goto(origin + '/');
  const recommendations = (view) => view.getByRole('region', { name: 'Рекомендації рецептів' });
  await expect(recommendations(firstDevice)).toBeVisible({ timeout: 15000 });
  const hiddenRecommendation = recommendations(firstDevice).getByRole('button', { name: /^Не рекомендувати ·/ }).first();
  await independent.setOffline(true);
  await hiddenRecommendation.click();
  await expect(recommendations(firstDevice).getByText('Рекомендацію приховано.', { exact: true })).toBeVisible();
  await independent.setOffline(false);
  await expect.poll(async () => (await cloudSnapshot(secondDevice, 'smakota-account-recommendations'))?.hidden.length,
    { timeout: 20000 }).toBe(1);
  await secondDevice.goto(origin + '/');
  await button(recommendations(secondDevice), 'Скинути підбір').click();
  await button(recommendations(secondDevice), 'Скинути').click();
  await expect.poll(async () => (await cloudSnapshot(firstDevice, 'smakota-account-recommendations'))?.hidden.length,
    { timeout: 20000 }).toBe(0);
  assert.ok((await cloudSnapshot(firstDevice, 'smakota-account-recommendations')).learnAfter);

  const card = recommendations(firstDevice).getByRole('article').first();
  await card.getByRole('button').first().click();
  await expect(firstDevice.getByRole('dialog').getByRole('button', { name: /Почати готувати|Продовжити готувати|Готувати знову/ })).toBeVisible();
  await expect.poll(() => firstDevice.evaluate(() => Object.keys(localStorage).some((key) =>
    key.endsWith('"smakota-recent-views-local"]')))).toBe(true);
  assert.equal(await cloudSnapshot(firstDevice, 'smakota-account-recent'), undefined);

  async function quantity(view, amount) {
    await button(view, 'Редагувати · Картопля').click();
    const editor = view.getByRole('dialog', { name: 'Картопля' });
    await editor.getByRole('textbox', { name: 'Кількість' }).fill(String(amount));
    await button(editor, 'Готово').click();
    await expect(view.getByText(`${amount} г`, { exact: true })).toBeVisible();
  }

  await firstDevice.goto(origin + '/pantry');
  await expect(firstDevice.getByText('У цьому браузері є гостьові дані.')).toHaveCount(0);
  await secondDevice.goto(origin + '/pantry');
  await expect(secondDevice.getByText('325 г', { exact: true })).toBeVisible();
  await button(firstDevice, 'Партії · Картопля').click();
  const originalStock = firstDevice.getByRole('dialog', { name: 'Партії · Картопля' });
  await expect(originalStock.getByRole('listitem')).toContainText('2026-12-21');
  await expect(originalStock.getByRole('listitem')).toContainText('Відкрито 2026-12-07');
  await button(originalStock, 'Закрити вікно').click();
  await expect(button(secondDevice, 'Партії · Картопля')).toContainText('2026-12-21');

  await independent.setOffline(true);
  await quantity(firstDevice, 500);
  await quantity(secondDevice, 700);
  await account(secondDevice);
  await openAccountCloud(secondDevice);
  await expect(secondDevice.getByText('Усі зміни збережено')).toBeVisible({ timeout: 15000 });
  await independent.setOffline(false);
  await account(firstDevice);
  await openAccountSection(firstDevice, 'nutrition');
  await expect(firstDevice.getByRole('alert').getByText('Потрібно вирішити конфлікт')).toBeVisible({ timeout: 20000 });
  await button(firstDevice, 'Відкрити стан збереження').click();
  await expect(firstDevice).toHaveURL(/#cloud$/);
  await expect(firstDevice.getByRole('heading', { name: 'Картопля', exact: true })).toBeVisible();
  await expect(firstDevice.getByText('500 г', { exact: true })).toBeVisible();
  await expect(firstDevice.getByText('700 г', { exact: true })).toBeVisible();
  await button(firstDevice, 'Вирішити пізніше').click();
  await expect(button(firstDevice, 'Зберегти хмарну версію')).toHaveCount(0);
  await button(firstDevice, 'Переглянути конфлікт').click();
  await button(firstDevice, 'Зберегти хмарну версію').click();
  await expect(firstDevice.getByText('Усі зміни збережено')).toBeVisible({ timeout: 15000 });
  await firstDevice.goto(origin + '/pantry');
  await expect(firstDevice.getByText('700 г', { exact: true })).toBeVisible();
  await independent.setOffline(true);
  await quantity(firstDevice, 800);
  await independent.setOffline(false);
  await firstDevice.reload();
  await expect(firstDevice.getByText('800 г', { exact: true })).toBeVisible({ timeout: 15000 });
  await secondDevice.goto(origin + '/pantry');
  await expect(secondDevice.getByText('800 г', { exact: true })).toBeVisible({ timeout: 15000 });
  await firstDevice.evaluate(() => {
    const guest = JSON.parse(localStorage.getItem('smakota-cart'));
    guest.data.cookingHistory.push({
      id: 'additional-local-history', recipeId: 'vegetable-ragout', servings: 2, cookedAt: '2026-12-06T11:00:00.000Z',
      note: '', reversed: false, deductions: [{ pantryId: 'potato', value: 100, unit: 'g', stockUnit: 'g' }],
    });
    localStorage.setItem('smakota-cart', JSON.stringify(guest));
  });
  await firstDevice.reload();
  await expect(firstDevice.getByText('У цьому браузері є гостьові дані.')).toBeVisible({ timeout: 15000 });
  await button(firstDevice, 'Продовжити без перенесення').click();
  await expect(firstDevice.getByText('У цьому браузері є гостьові дані.')).toHaveCount(0);
  await firstDevice.reload();
  await expect(firstDevice.getByText('У цьому браузері є гостьові дані.')).toHaveCount(0);
  await account(firstDevice);
  await openAccountCloud(firstDevice);
  await button(firstDevice, 'Переглянути гостьові дані').click();
  await expect(firstDevice.getByText(/Пов’язаних записів пропущено: 2/)).toBeVisible({ timeout: 15000 });
  await expect(button(firstDevice, 'Перенести дані до акаунту')).toBeDisabled();

  for (const device of [firstDevice, secondDevice]) {
    await device.goto(origin + '/shopping-list');
    await button(device, 'Перенести в запаси').click();
    const dialog = device.getByRole('dialog', { name: 'Перенести покупки в запаси' });
    await dialog.getByRole('combobox', { name: 'Продукт у запасах · Чай з дому' }).selectOption('potato');
    await dialog.getByRole('spinbutton', { name: 'Придбано · Чай з дому' }).fill('100');
    await dialog.getByRole('combobox', { name: 'Одиниця · Чай з дому' }).selectOption('g');
  }
  const transfers = [firstDevice, secondDevice].map((device) =>
    device.getByRole('dialog', { name: 'Перенести покупки в запаси' }));
  await Promise.all(transfers.map((dialog) => expect(button(dialog, 'Підтвердити перенесення (1)')).toBeEnabled()));
  await Promise.all(transfers.map((dialog) => dialog.locator('form').evaluate((form) => form.requestSubmit())));
  await expect.poll(async () => (await cloudSnapshot(firstDevice, 'smakota-cart'))?.pantryStock.potato.quantity,
    { timeout: 18000 }).toBe(900);
  await expect.poll(async () => (await cloudSnapshot(secondDevice, 'smakota-cart'))?.pantryStock.potato.quantity,
    { timeout: 18000 }).toBe(900);
  // The imported menu has a Firestore null for the ordinary meal's batch link.
  const ragout = 'Рагу з овочів у томатному соусі';
  const chickenPotatoes = 'Запечена картопля з курячим філе та часником';
  const menuCard = (view, title) => button(view, title);
  const deleteDish = (view, title) => button(view, `Видалити страву · ${title}`);
  const menuSummary = (view, label) => view.getByText(label, { exact: true }).locator('..').locator('dd').first();

  // Simulate this account having already cached the bad projection in an earlier client.
  await firstDevice.evaluate(() => {
    const cacheKey = Object.keys(localStorage).find((item) => item.endsWith('"cloud-sync:v1"]'));
    const cache = JSON.parse(localStorage.getItem(cacheKey));
    const plan = JSON.parse(cache.snapshots['smakota-planner']);
    plan.data.menuEntries.find(({ id }) => id === 'lunch').leftoverOf = '!missing-batch';
    cache.snapshots['smakota-planner'] = JSON.stringify(plan);
    localStorage.setItem(cacheKey, JSON.stringify(cache));
  });
  for (const device of [firstDevice, secondDevice]) {
    await device.goto(origin + '/menu');
    await expect(menuCard(device, ragout)).toBeVisible({ timeout: 15000 });
    await expect(device.getByText('Перевірте партію та кількість готових порцій.')).toHaveCount(0);
    await expect(menuSummary(device, 'Порції страв за тиждень')).toContainText('3');
    await expect(menuSummary(device, 'Вартість інгредієнтів')).toContainText('₴');
    await expect(menuSummary(device, 'За день на одну людину')).toContainText('ккал');
    await expect(device.getByText(/Б [0-9].*Ж [0-9].*В [0-9]/)).toBeVisible();
    await expect(menuSummary(device, 'Залишок бюджету')).toContainText('₴');
    await expect(device.getByText('Необхідні продукти на тиждень')).toBeVisible();
  }

  await deleteDish(firstDevice, ragout).click();
  await expect(firstDevice.getByText('Страву видалено.')).toBeVisible();
  await expect(menuCard(firstDevice, ragout)).toHaveCount(0);
  await expect(menuCard(secondDevice, ragout)).toHaveCount(0, { timeout: 15000 });
  await secondDevice.reload();
  await expect(heading(secondDevice, 'Моє меню')).toBeVisible();
  await expect(menuCard(secondDevice, ragout)).toHaveCount(0);

  await button(firstDevice, 'Скасувати видалення').click();
  await expect(menuCard(secondDevice, ragout)).toHaveCount(1, { timeout: 15000 });
  const restoredMenu = await cloudSnapshot(secondDevice, 'smakota-planner');
  assert.deepEqual(restoredMenu.menuEntries.map(({ id, recipeId, servings }) => [id, recipeId, servings]),
    [['lunch', 'vegetable-ragout', 3]]);

  await button(firstDevice, 'Додати страву · Вівторок · Обід').click();
  const addMeal = firstDevice.getByRole('dialog', { name: 'Додати страву до меню' });
  await addMeal.getByRole('combobox', { name: 'Рецепт', exact: true }).selectOption('roasted-chicken-potatoes');
  await addMeal.getByRole('spinbutton', { name: 'Кількість порцій' }).fill('4');
  const confirmAdd = addMeal.getByRole('checkbox', { name: /Погоджуюся/ });
  if (await confirmAdd.isVisible()) await confirmAdd.check();
  await button(addMeal, 'Додати до меню').click();
  await expect(menuCard(secondDevice, chickenPotatoes)).toBeVisible({ timeout: 15000 });

  // The offline delete also reindexes the remaining dish, which is edited by a second device.
  await independent.setOffline(true);
  await deleteDish(firstDevice, ragout).click();
  await expect(menuCard(firstDevice, ragout)).toHaveCount(0);
  await expect(menuCard(secondDevice, ragout)).toBeVisible();
  await button(secondDevice, `Змінити або перенести · ${chickenPotatoes}`).click();
  const editMeal = secondDevice.getByRole('dialog', { name: 'Змінити страву в меню' });
  await editMeal.getByRole('spinbutton', { name: 'Кількість порцій' }).fill('5');
  const confirmEdit = editMeal.getByRole('checkbox', { name: /Погоджуюся/ });
  if (await confirmEdit.isVisible()) await confirmEdit.check();
  await button(editMeal, 'Зберегти зміни').click();
  await expect(menuSummary(secondDevice, 'Порції страв за тиждень')).toContainText('8');
  await account(secondDevice);
  await openAccountCloud(secondDevice);
  await expect(secondDevice.getByText('Усі зміни збережено')).toBeVisible({ timeout: 15000 });
  await secondDevice.goto(origin + '/menu');
  await independent.setOffline(false);
  await firstDevice.reload();
  await expect(menuCard(firstDevice, chickenPotatoes)).toBeVisible({ timeout: 15000 });
  await expect(menuCard(firstDevice, ragout)).toHaveCount(0);
  await expect(menuCard(secondDevice, ragout)).toHaveCount(0, { timeout: 15000 });
  await expect(menuSummary(firstDevice, 'Порції страв за тиждень')).toContainText('5');
  assert.deepEqual((await cloudSnapshot(secondDevice, 'smakota-planner')).menuEntries.map(({ recipeId, servings }) => [recipeId, servings]),
    [['roasted-chicken-potatoes', 5]]);
  await account(firstDevice);
  await expect(firstDevice.getByText('Особисті дані', { exact: true })).toHaveCount(0);
  await firstDevice.getByText('Редагувати профіль', { exact: true }).click();
  await firstDevice.getByLabel('Ім’я користувача').fill('Олена Смакота');
  await button(firstDevice, 'Зберегти зміни').first().click();
  await expect(firstDevice.getByText('Зміни збережено на цьому пристрої.')).toBeVisible();
  await firstDevice.reload();
  await expect(firstDevice.locator('main').getByText('Олена Смакота', { exact: true })).toHaveCount(1);

  await account(secondDevice);
  await expect(secondDevice.getByText('Олена Смакота', { exact: true })).toBeVisible({ timeout: 20000 });
  await firstDevice.setViewportSize({ width: 390, height: 780 });
  await openAccountSection(firstDevice, 'nutrition');
  await independent.setOffline(true);
  await firstDevice.getByLabel('Калорії, ккал').fill('2100');
  await firstDevice.getByLabel('Білки, г').fill('110');
  await button(firstDevice, 'Зберегти зміни').click();
  await expect(firstDevice.getByText('Зміни збережено на цьому пристрої.')).toBeVisible();
  assert.equal(await firstDevice.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await openAccountSection(secondDevice, 'nutrition');
  await expect(secondDevice.getByLabel('Калорії, ккал')).toHaveValue('');
  await independent.setOffline(false);
  await expect(secondDevice.getByLabel('Калорії, ккал')).toHaveValue('2100', { timeout: 20000 });
  await firstDevice.reload();
  await openAccountSection(firstDevice, 'nutrition');
  await expect(firstDevice.getByLabel('Білки, г')).toHaveValue('110');

  await secondDevice.goto(origin + '/menu');
  await expect(secondDevice.getByRole('region', { name: 'Добові цілі' })).toContainText(/2.100|2100/);
  await expect(secondDevice.getByRole('region', { name: 'Добові цілі' })).toContainText('%');
  await expect(menuCard(secondDevice, ragout)).toHaveCount(0);
  await expect(menuSummary(secondDevice, 'Порції страв за тиждень')).toContainText('5');

  await openAccountSection(firstDevice, 'food');
  await firstDevice.getByLabel('Улюблені кухні', { exact: true }).selectOption('UA');
  await firstDevice.getByLabel('Алергії').selectOption('eggs');
  await firstDevice.getByLabel('Максимальний час').selectOption('30');
  await button(firstDevice, 'Зберегти зміни').click();
  await expect(firstDevice.getByText('Зміни збережено на цьому пристрої.')).toBeVisible();
  await firstDevice.goto(origin + '/');
  const personal = firstDevice.getByRole('region', { name: 'Персональний огляд' });
  await expect(personal.getByText('Вітаємо, Олена Смакота!')).toBeVisible();
  await expect(personal.getByRole('heading', { name: 'Рекомендуємо саме тобі' })).toBeVisible();

  await account(firstDevice);
  await openAccountSection(firstDevice, 'app');
  await firstDevice.emulateMedia({ colorScheme: 'dark' });
  await firstDevice.getByLabel('Тема', { exact: true }).selectOption('system');
  await expect(firstDevice.locator('html')).toHaveClass(/dark/);
  await firstDevice.emulateMedia({ colorScheme: 'light' });
  await expect(firstDevice.locator('html')).not.toHaveClass(/dark/);
  await firstDevice.getByLabel('Мова застосунку').selectOption('en');
  await expect(heading(firstDevice, 'App settings')).toBeVisible();
  await firstDevice.getByLabel('App language').selectOption('uk');
  await openAccountSection(firstDevice, 'security');
  const exported = firstDevice.waitForEvent('download');
  await button(firstDevice, 'Експортувати дані (JSON)').click();
  const download = await exported;
  const exportData = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(exportData.account.email, syncAccount);
  assert.equal(exportData.account.displayName, 'Олена Смакота');
  assert.equal(JSON.parse(exportData.stored['smakota-account-goals']).data.kcal, 2100);
  assert.ok(!Object.hasOwn(exportData, 'password'));

  await button(firstDevice, 'Скинути персональні налаштування').click();
  await button(firstDevice, 'Підтвердити скидання').click();
  await expect(firstDevice.getByText('Персональні налаштування скинуто.')).toBeVisible();
  await account(secondDevice);
  await openAccountSection(secondDevice, 'nutrition');
  await expect(secondDevice.getByLabel('Калорії, ккал')).toHaveValue('', { timeout: 20000 });
  await secondDevice.goto(origin + '/menu');
  await expect(menuCard(secondDevice, chickenPotatoes)).toBeVisible();
  await expect(menuCard(secondDevice, ragout)).toHaveCount(0);
  await account(firstDevice);
  await signOut(firstDevice);
  await login(firstDevice, bob, password);
  await expect(firstDevice.getByText('Богдан', { exact: true })).toBeVisible();
  await expect(firstDevice.getByText('Олена Смакота', { exact: true })).toHaveCount(0);
  await openAccountSection(firstDevice, 'nutrition');
  await expect(firstDevice.getByLabel('Калорії, ккал')).toHaveValue('');
  await independent.close();
  await traveler.close();

  const oauth = await browser.newContext({ ignoreHTTPSErrors: true });
  await oauth.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  // The emulator widget can run without optional Material styling from the CDN.
  await oauth.route('https://unpkg.com/**', (route) => route.fulfill({ body: '' }));
  const googlePage = await oauth.newPage();
  await account(googlePage);
  const googleButton = button(googlePage, 'Увійти через Google');
  async function openGoogle() {
    const popupPromise = oauth.waitForEvent('page', { timeout: 14_000 });
    const [popup] = await Promise.all([popupPromise, googleButton.click()]);
    return popup;
  }
  await (await openGoogle()).close();
  await expect(googlePage.getByText(/Вхід через Google скасовано/)).toBeVisible({ timeout: 15_000 });

  await googlePage.evaluate(() => {
    window.open = () => null;
  });
  await googleButton.click();
  await expect(googlePage.getByText(/Дозволь спливні вікна/)).toBeVisible();
  await googlePage.reload();

  const provider = await openGoogle();
  await provider.waitForLoadState('load');
  await provider.getByRole('button', { name: 'Add new account' }).click();
  await provider.locator('#email-input').fill('google-fixture@example.test');
  await provider.locator('#display-name-input').fill('Google test');
  await provider.locator('#sign-in').click();
  await expect(heading(googlePage, locales.profile)).toBeVisible();
  await expect(googlePage.getByText('Електронну пошту підтверджено', { exact: true })).toBeVisible();
  await oauth.close();

  const offline = await browser.newContext();
  await offline.route('http://127.0.0.1:9099/**', (route) => route.abort('internetdisconnected'));
  const offlinePage = await offline.newPage();
  await offlinePage.goto(origin + '/recipes');
  await expect(offlinePage.getByText('Показано 24 із 500 рецептів')).toBeVisible();
  await offlinePage.goto(origin + '/pantry');
  await emptyPantry(offlinePage);
  await offline.close();

  await checkQueueRecovery(browser, origin, actionAuth, password);

  const longAddress = `${'profile-menu.'.repeat(4)}browser@a-long-grocery-domain-for-testing.example.test`;
  await createUserWithEmailAndPassword(actionAuth, longAddress, password);
  await signOutSdk(actionAuth);
  await checkProfileMenu(browser, origin, { email: longAddress, password });
  if (process.env.SMAKOTA_TEST_WEBKIT === '1') {
    const webkitBrowser = await webkit.launch();
    try {
      const webkitAddress = longAddress.replace('browser@', 'webkit@');
      await createUserWithEmailAndPassword(actionAuth, webkitAddress, password);
      await signOutSdk(actionAuth);
      await checkProfileMenu(webkitBrowser, origin, { email: webkitAddress, password }, true);
      console.log('WebKit iPhone emulation: 320, 375, 390, 393, 430, 768 and 1440px in both themes.');
    } finally {
      await webkitBrowser.close();
    }
  }
  assert.deepEqual(errors, []);

  console.log('Production browser flow passed: configuration, auth, guest mode, UID isolation, cross-device sync, import, offline queue, conflicts, simultaneous transfers, menu totals, online/offline deletion and undo, account personalization, theme, translations, and JSON export.');
} finally {
  await browser?.close();
  await deleteApp(app);
  await new Promise((resolve) => server.httpServer.close(resolve));
}
