import assert from 'node:assert/strict';
import { chromium, devices, expect as playwrightExpect, webkit } from 'playwright/test';
import { build, preview } from 'vite';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { ACCOUNT_DEFAULTS } from '../../src/lib/accountDefaults.ts';
import { cloudCacheKey } from '../../src/lib/firebase/cloudSync.ts';
import { createUserRepository } from '../../src/lib/firebase/repository.ts';
import { PLANNER_STORAGE_KEY } from '../../src/lib/plannerStorage.ts';
import { openAccountCloud, openAccountSection } from './accountNavigation.mjs';

const expect = playwrightExpect.configure({ timeout: 15_000 });
const projectId = 'demo-smakota';
const authEmulator = '127.0.0.1:9099';
const firestoreEmulator = '127.0.0.1:8088';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, authEmulator);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, firestoreEmulator);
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
const secondBrowser = process.env.SMAKOTA_TEST_WEBKIT === '1' ? await webkit.launch() : browser;
const app = initializeApp({ projectId, apiKey }, 'ui-stability-fixtures');
const auth = getAuth(app);
connectAuthEmulator(auth, 'http://' + authEmulator, { disableWarnings: true });
const db = getFirestore(app);
connectFirestoreEmulator(db, '127.0.0.1', 8088);
const email = 'ui-stability@example.test';
const password = 'UiStateDemo1!';
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function newDevice(engine, mobile) {
  const context = await engine.newContext(mobile ? devices['iPhone 13'] : { viewport: { width: 1366, height: 770 } });
  try {
    await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
    const page = await context.newPage();
    await page.goto(origin + '/account');
    await page.getByLabel('Електронна пошта', { exact: true }).fill(email);
    await page.getByLabel('Пароль', { exact: true }).fill(password);
    await button(page, 'Увійти').click();
    await openAccountCloud(page);
    await expect(page.getByText('Усі зміни збережено')).toBeVisible();
    return { context, page };
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function addIngredient(page, ingredient, quantity) {
  await button(page, 'Додати продукти').first().click();
  const picker = page.getByRole('dialog', { name: 'Додати продукти', exact: true });
  await picker.getByRole('searchbox').fill(ingredient);
  await picker.getByRole('checkbox', { name: ingredient, exact: true }).check();
  await picker.getByText('Вказати кількість (необов’язково)', { exact: true }).click();
  await picker.getByRole('textbox', { name: 'Кількість · ' + ingredient }).fill(quantity);
  await button(picker, 'Додати вибране').click();
  await expect(picker).toHaveCount(0);
}

async function observe(page, selector) {
  await page.evaluate((selector) => {
    const changes = new Set();
    const sample = () => {
      const element = document.querySelector(selector);
      changes.add(element?.textContent.trim() ?? '(absent)');
    };
    sample();
    const observer = new MutationObserver(sample);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    window.endObservation = () => { observer.disconnect(); return [...changes]; };
  }, selector);
}

async function watchActiveSurface(page, selector) {
  await page.evaluate((selector) => {
    const surface = document.querySelector(selector);
    if (!surface) throw new Error('Active surface not found: ' + selector);
    const frames = [];
    const sample = () => {
      const current = document.querySelector(selector);
      const state = {
        sameSurface: current === surface,
        heading: document.querySelector('main h2')?.textContent,
        progress: document.querySelector('main [role="progressbar"]')?.getAttribute('aria-valuenow'),
        pressed: [...(current?.querySelectorAll('button[aria-pressed="true"]') ?? [])].map((button) => button.getAttribute('aria-label')),
        scroll: window.scrollY,
      };
      if (JSON.stringify(state) !== JSON.stringify(frames.at(-1))) frames.push(state);
    };
    let frame;
    const paint = () => { sample(); frame = requestAnimationFrame(paint); };
    paint();
    const observer = new MutationObserver(sample);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    window.stopSurfaceObservation = () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      return frames;
    };
  }, selector);
}

try {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  const repo = createUserRepository(db, auth);
  const cacheKey = cloudCacheKey(user.uid);
  const first = await newDevice(browser, false);
  const second = await newDevice(secondBrowser, secondBrowser !== browser);
  try {
    await first.page.goto(origin + '/cook');
    await first.page.getByRole('button', { name: /^АТБ/ }).click();
    await expect.poll(async () => (await repo.get('plannerPreferences', 'main'))?.data.store).toBe('atb');
    const initialRevision = (await repo.readSignal()).revision;
    const firstPantry = await first.context.newPage();
    await firstPantry.goto(origin + '/pantry');
    await expect(firstPantry.getByRole('heading', { name: 'Мої продукти вдома' })).toBeVisible();

    await first.context.setOffline(true);
    await button(first.page, 'Далі: Хто буде їсти?').click();
    await button(first.page, 'Далі: Прийоми їжі').click();
    await expect(first.page.getByRole('heading', { name: 'Які прийоми їжі?' })).toBeVisible();
    await addIngredient(firstPantry, 'Морква', '200');
    await expect(button(firstPantry, 'Партії · Морква')).toContainText('200 г');
    await observe(first.page, 'main h2');
    await observe(firstPantry, 'main button[aria-label="Партії · Морква"]');

    // Another device really advances the Firestore revision while the local wizard and pantry edits are pending.
    await second.page.goto(origin + '/pantry');
    await addIngredient(second.page, 'Картопля', '325');
    await expect.poll(async () => (await repo.get('pantry', 'potato'))?.data.quantity).toBe(325);
    const remoteSignal = await repo.readSignal();
    assert.ok(remoteSignal.revision > initialRevision);
    assert.equal((await repo.get('plannerPreferences', 'main')).data.activeStep, 'supermarket');
    assert.equal(await repo.get('pantry', 'carrot'), null);

    // Slow only the outgoing emulator commit. Incoming snapshots can reconcile through the real worker.
    let release;
    const waitForRelease = new Promise((resolve) => { release = resolve; });
    let held = 0;
    await first.context.route((url) => url.host === firestoreEmulator && url.pathname.endsWith(':commit'), async (route) => {
      held++;
      await waitForRelease;
      await route.continue();
    });
    try {
      await first.context.setOffline(false);
      await expect.poll(() => held).toBeGreaterThan(0);
      await expect.poll(() => first.page.evaluate((key) => JSON.parse(localStorage.getItem(key)).signal.revision, cacheKey))
        .toBeGreaterThanOrEqual(remoteSignal.revision);
      await expect(button(firstPantry, 'Партії · Картопля')).toContainText('325 г');
      await expect(button(firstPantry, 'Партії · Морква')).toContainText('200 г');
      await expect(first.page.getByRole('heading', { name: 'Які прийоми їжі?' })).toBeVisible();
    } finally { release(); }

    await expect.poll(async () => (await repo.get('plannerPreferences', 'main'))?.data.activeStep).toBe('schedule');
    await expect.poll(async () => (await repo.get('pantry', 'carrot'))?.data.quantity).toBe(200);
    await expect(button(second.page, 'Партії · Морква')).toContainText('200 г');
    await expect.poll(() => first.page.evaluate((key) => JSON.parse(localStorage.getItem(key)).operations.length, cacheKey)).toBe(0);
    assert.deepEqual(await first.page.evaluate(() => window.endObservation()), ['Які прийоми їжі?']);
    const pantryText = await firstPantry.evaluate(() => window.endObservation());
    assert.ok(pantryText.every((text) => text.includes('200 г')), JSON.stringify(pantryText));

    await button(second.page, 'Партії · Картопля').click();
    const lots = second.page.getByRole('dialog', { name: 'Партії · Картопля' });
    await button(lots, 'Редагувати').click();
    const editor = lots.getByRole('form', { name: 'Редагувати наявну партію' });
    await editor.getByLabel('Кількість', { exact: true }).fill('450');
    // Reconciliation in the other context must leave this open form and its draft untouched.
    await first.page.reload();
    await expect(first.page.getByRole('heading', { name: 'Які прийоми їжі?' })).toBeVisible();
    await expect(editor.getByLabel('Кількість', { exact: true })).toHaveValue('450');
    await button(editor, 'Зберегти').click();
    await expect(lots.getByText('450 г', { exact: true })).toBeVisible();
    await expect(button(firstPantry, 'Партії · Картопля')).toContainText('450 г');
    console.log('Emulator delivered a stale base during reconnect: planner step and local stock stayed visible, unrelated stock merged, lot edits synced.');

    await repo.applySync([{ before: null, after: { collection: 'foodPreferences', id: 'main', data: {
      ...ACCOUNT_DEFAULTS.foodPreferences, appliances: ['grill', 'airfryer'], allergens: ['eggs'],
    } } }], { operationId: 'legacy-appliances-fixture', kind: 'adjust' });
    for (const { page } of [first, second]) {
      await page.goto(origin + '/account');
      await openAccountSection(page, 'food');
      await expect(button(page, 'Видалити Аерогриль')).toBeVisible();
      await expect(button(page, 'Видалити grill')).toHaveCount(0);
      await expect(page.getByRole('combobox', { name: 'Доступна кухонна техніка' }).locator('option[value="grill"]')).toHaveCount(0);
    }
    await first.page.getByRole('combobox', { name: 'Доступна кухонна техніка' }).selectOption('waffle_iron');
    await button(first.page, 'Зберегти зміни').click();
    await expect(button(second.page, 'Видалити Вафельниця')).toBeVisible();
    const updated = (await repo.get('foodPreferences', 'main')).data;
    assert.deepEqual(updated.appliances, ['airfryer', 'waffle_iron']);
    assert.deepEqual(updated.allergens, ['eggs']);
    console.log('Legacy equipment synchronized across two sessions, and editing retained the air fryer and allergies.');

    await first.page.goto(origin + '/cook');
    await button(first.page, 'Далі: Що є на кухні?').click();
    const kitchen = (page) => page.getByRole('region', { name: 'Що є на кухні?', exact: true });
    const cloudKitchen = async () => (await repo.get('plannerPreferences', 'main')).data;
    await expect.poll(async () => (await cloudKitchen()).activeStep).toBe('kitchen');
    await button(kitchen(first.page), 'Очистити').click();
    await button(kitchen(first.page), 'Вафельниця').click();
    await expect.poll(async () => (await cloudKitchen()).appliances).toEqual(['waffle_iron']);

    await second.page.goto(origin + '/cook');
    const secondWaffle = button(kitchen(second.page), 'Вафельниця');
    await expect(secondWaffle).toHaveAttribute('aria-pressed', 'true');
    await second.page.reload();
    await expect(secondWaffle).toHaveAttribute('aria-pressed', 'true');
    await secondWaffle.click();
    await expect.poll(async () => (await cloudKitchen()).appliances).toEqual([]);
    await expect(button(kitchen(first.page), 'Вафельниця')).toHaveAttribute('aria-pressed', 'false');
    assert.deepEqual((await repo.get('foodPreferences', 'main')).data, updated);
    console.log('Illustrated kitchen selection and removal synchronized through Firestore without changing account preferences.');
    await button(kitchen(first.page), 'Аерогриль').click();
    await expect(button(kitchen(second.page), 'Аерогриль')).toHaveAttribute('aria-pressed', 'true');

    const readCache = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), cacheKey);
    const savedStep = (cache) => JSON.parse(cache.snapshots[PLANNER_STORAGE_KEY]).data.activeStep;
    const waitForRevision = async (page) => {
      const { revision } = await repo.readSignal();
      await expect.poll(async () => (await readCache(page)).signal.revision).toBeGreaterThanOrEqual(revision);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    const regressions = [];
    await first.page.evaluate(() => window.scrollTo({ top: 240, behavior: 'instant' }));
    await watchActiveSurface(first.page, '[aria-labelledby="planner-kitchen-title"]');
    await button(kitchen(second.page), 'Назад').click();
    await expect.poll(async () => (await cloudKitchen()).activeStep).toBe('schedule');
    await waitForRevision(first.page);
    await button(second.page, 'Далі: Що є на кухні?').click();
    await expect.poll(async () => (await cloudKitchen()).activeStep).toBe('kitchen');
    await waitForRevision(first.page);
    const remoteNavigation = await first.page.evaluate(() => window.stopSurfaceObservation());
    console.log('Remote planner navigation frames:', JSON.stringify(remoteNavigation));
    if (remoteNavigation.length !== 1 || remoteNavigation[0].scroll === 0 ||
        !remoteNavigation[0].pressed.includes('Аерогриль')) regressions.push({ remoteNavigation });

    const commits = '**/documents:commit*';
    const denyPlanner = (route) => route.request().postData()?.includes('/plannerPreferences/main')
      ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({
        error: { code: 403, message: 'injected by test', status: 'PERMISSION_DENIED' },
      }) }) : route.continue();
    await first.context.route(commits, denyPlanner);
    await button(kitchen(first.page), 'Вафельниця').click();
    await expect.poll(async () => Object.values((await readCache(first.page)).failures).map(({ code }) => code))
      .toContain('permission-denied');
    await button(kitchen(first.page), 'Далі: Стиль харчування').click();
    await expect(first.page.getByRole('heading', { name: 'Оберіть стиль харчування' })).toBeVisible();
    await expect.poll(async () => savedStep(await readCache(first.page))).toBe('diet');
    await watchActiveSurface(first.page, 'main h2');
    await second.page.goto(origin + '/pantry');
    await addIngredient(second.page, 'Буряк', '180');
    await expect(button(firstPantry, 'Партії · Буряк')).toContainText('180 г');
    await waitForRevision(first.page);
    const failedDraft = await first.page.evaluate(() => window.stopSurfaceObservation());
    console.log('Failed-draft reconciliation frames:', JSON.stringify(failedDraft));
    const local = await readCache(first.page);
    const draftStep = savedStep(local);
    if (failedDraft.length !== 1 || draftStep !== 'diet') regressions.push({ failedDraft, draftStep });
    assert.deepEqual(regressions, [], 'Background synchronization changed the active planner surface');
    assert.equal(local.operations.length, 2);
    assert.equal((await cloudKitchen()).activeStep, 'kitchen');
    await first.context.unroute(commits, denyPlanner);
    await first.page.reload();
    await expect(first.page.getByRole('heading', { name: 'Оберіть стиль харчування' })).toBeVisible();
    await first.page.goto(origin + '/account');
    await openAccountCloud(first.page);
    await button(first.page.locator('[data-sync-failure="permission-denied"]'), 'Повторити').click();
    await expect.poll(async () => (await cloudKitchen()).activeStep).toBe('diet');
    await expect.poll(async () => (await readCache(first.page)).operations.length).toBe(0);
    assert.deepEqual((await cloudKitchen()).appliances, ['airfryer', 'waffle_iron']);
  } finally {
    await first.context.close();
    await second.context.close();
  }
} finally {
  if (secondBrowser !== browser) await secondBrowser.close();
  await browser.close();
  await deleteApp(app);
  await new Promise((resolve) => server.httpServer.close(resolve));
}
