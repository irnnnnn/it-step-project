import { fillPersonalRecipe, openNewRecipe } from './cookbookEditorScenario.mjs';
import assert from 'node:assert/strict';
import express from 'express';
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { chromium, devices, expect, webkit } from 'playwright/test';
import { initializeApp, deleteApp } from 'firebase/app';
import { applyActionCode, connectAuthEmulator, createUserWithEmailAndPassword, getAuth, sendEmailVerification } from 'firebase/auth';
import { createAssistantApp } from '../../server/assistant.ts';
import { freeLimits } from '../../server/assistantQuotaPolicy.ts';
import { createQuotaFirestore, openFirestoreQuota, quotaCollection } from '../../server/assistantQuotaFirestore.ts';
import { createRestFirestore } from '../../server/firestoreRest.ts';
import { INGREDIENTS } from '../../src/data/ingredients.ts';
import { assistantCatalog } from '../../src/lib/assistant/food.ts';

const thighPrompt = 'Запропонуй три страви з курячих стегон, картоплі, сметани, цибулі та моркви';
const thighDrafts = ['Стегна з картоплею в духовці', 'Тушковані стегна зі сметаною', 'Картопляна запіканка зі стегнами'].map((title) => ({
  title, description: 'Курятина з картоплею, цибулею й морквою.', servings: 2, minutes: 50, appliances: ['stove'],
  ingredients: ['chicken_thigh', 'potato', 'sour_cream', 'onion', 'carrot'].map((id, index) => ({
    id, quantity: [450, 350, 100, 80, 100][index], unit: 'g',
  })),
  steps: ['Підготуй овочі.', 'Приготуй курятину до 74 °C у центрі.', 'Подай зі сметаною.'],
}));

assert.equal(process.env.GCLOUD_PROJECT, 'demo-smakota');
const emulator = 'http://127.0.0.1:9099';
const apiKey = 'AIza' + 'a'.repeat(35);
const secret = 'TEST_SERVER_SECRET_SHOULD_NEVER_BE_IN_PUBLIC_ASSETS';
const legacySecret = 'TEST_WRONG_CLIENT_PREFIX_SHOULD_NEVER_BE_IN_PUBLIC_ASSETS';
const authServerMarker = 'TEST_ASSISTANT_AUTH_SERVER_ONLY';
Object.assign(process.env, { GEMINI_API_KEY: secret, VITE_GEMINI_API_KEY: legacySecret, VITE_FIREBASE_API_KEY: apiKey,
  ASSISTANT_AUTH_API_KEY: authServerMarker, ASSISTANT_QUOTA_PROJECT_ID: 'demo-smakota-quota',
  VITE_FIREBASE_PROJECT_ID: 'demo-smakota', VITE_FIREBASE_AUTH_DOMAIN: 'demo-smakota.firebaseapp.com',
  VITE_FIREBASE_APP_ID: '1:123:web:abc', VITE_FIREBASE_USE_EMULATORS: 'true' });

const out = resolve(process.env.SMAKOTA_AI_TEST_DIST ?? 'dist');
await build({ logLevel: 'error', build: { outDir: out } });
const assets = join(out, 'assets');
const js = (await readdir(assets)).filter((file) => file.endsWith('.js'));
assert.ok(js.some((file) => file.startsWith('AssistantPage-')));
for (const file of js) {
  const text = await readFile(join(assets, file), 'utf8');
  assert.equal(text.includes(secret), false);
  assert.equal(text.includes(legacySecret), false);
  assert.equal(text.includes(authServerMarker), false);
  assert.equal(text.includes('demo-smakota-quota'), false);
  assert.equal(text.includes('generativelanguage.googleapis.com'), false);
}
const html = await readFile(join(out, 'index.html'), 'utf8');
assert.equal(html.includes('AssistantPage-'), false);

let count = 0;
let simulatedFailures = 0;
let simulatedOverloads = 0;
const assistantEnv = {
  NODE_ENV: 'development', ASSISTANT_ENABLED: '1', ASSISTANT_RUN_DIAGNOSTICS: '0', ASSISTANT_AUTH_EMULATOR: '1',
  VITE_FIREBASE_API_KEY: apiKey, VITE_FIREBASE_PROJECT_ID: 'demo-smakota',
};
const quotaClient = createQuotaFirestore(assistantEnv);
assert.ok(quotaClient);
const quotaDb = quotaClient.db;
await quotaDb.recursiveDelete(quotaDb.collection(quotaCollection));
const quota = openFirestoreQuota(quotaDb, { ...freeLimits, intervalMs: 0, perUser: 28 });
const { app } = createAssistantApp(assistantEnv, { quota, generate: async (input, signal) => {
  count++;
  const serialized = JSON.stringify(input);
  assert.ok(!serialized.includes('@example.test') && !serialized.includes(secret));
  if (input.request.includes('slow reply')) await new Promise((resolve) => {
    const timer = setTimeout(resolve, 1700);
    signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });
  if (input.request.includes('simulate failure') && simulatedFailures++ === 0) throw new Error('private provider failure');
  // Gemini overloaded once: the SDK error carries the HTTP status and the Google status word.
  if (input.request.includes('simulate overload') && simulatedOverloads++ === 0) {
    throw Object.assign(new Error(JSON.stringify({ error: { code: 503, status: 'UNAVAILABLE', message: 'The model is overloaded.' } })), { status: 503 });
  }
  if (input.request.includes('simulate overload')) return { answer: 'Після перевантаження: тушкуй під кришкою.', recipeIds: [] };
  if (input.request.includes('simulate failure')) return {
    answer: 'Якщо овочі підсихають, додай трохи води.',
    sections: [{ title: 'Тушкування', items: ['Зменш вогонь.', 'Накрий сковорідку кришкою.'] }],
    recipeIds: [],
  };
  if (input.intent === 'plan') return { answer: 'Ready to calculate a preview.', recipeIds: [], plan: { days: 1, meals: ['dinner'], budget: 1500, servings: 3 } };
  if (input.request.includes('курячих стегон')) return { answer: 'Ось три рецепти.', recipeIds: [],
    generatedRecipes: input.request.includes('три рецепти') ? thighDrafts.slice(0, 2) : thighDrafts };
  if (input.request.includes('carrot draft')) return {
    answer: 'A draft with apple and carrot.', recipeIds: [],
    generated: { title: 'Салат із моркви та яблук по-домашньому', description: 'Соковитий салат із двох інгредієнтів.',
      servings: 2, minutes: 10, appliances: [], ingredients: [
        { id: 'carrot', quantity: 150, unit: 'g' }, { id: 'apples', quantity: 150, unit: 'g' }],
      steps: ['Помий моркву та яблука.', 'Натри їх тонкою стружкою.', 'Перемішай і подавай.'] },
  };
  return { answer: 'Ось добірка з каталогу.', recipeIds: input.candidates.slice(0, 1).map(({ id }) => id) };
} });
app.use(express.static(out));
app.get('*', (_req, res) => res.sendFile(join(out, 'index.html')));
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const firebase = initializeApp({ projectId: 'demo-smakota', apiKey }, 'assistant-browser-fixtures');
const auth = getAuth(firebase);
connectAuthEmulator(auth, emulator, { disableWarnings: true });
const password = 'DemoAssistant1!';
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function expectReadableShoppingList(page, language) {
  const title = language === 'uk' ? 'Потрібні покупки' : 'Required purchases';
  const shopping = page.locator('details').filter({ has: page.getByText(title, { exact: true }) });
  await shopping.getByText(title, { exact: true }).click();
  await expect(shopping.getByRole('listitem').first()).toBeVisible();
  const names = await shopping.locator('li > span:first-child').allTextContents();
  const labels = new Set(INGREDIENTS.map((ingredient) => language === 'uk' ? ingredient.label : ingredient.labelEn));
  const ids = new Set(INGREDIENTS.map(({ id }) => id));
  assert.ok(names.some((name) => labels.has(name)), 'shopping preview should show names in the interface language');
  assert.ok(names.every((name) => labels.has(name) || !ids.has(name)), 'shopping preview should never expose a bare ingredient ID');
}

async function verifiedAccount(email) {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  await sendEmailVerification(user);
  let oob;
  await expect.poll(async () => {
    const { oobCodes } = await (await fetch(emulator + '/emulator/v1/projects/demo-smakota/oobCodes')).json();
    oob = oobCodes.find((code) => code.email === email && code.requestType === 'VERIFY_EMAIL')?.oobCode;
    return Boolean(oob);
  }).toBe(true);
  await applyActionCode(auth, oob);
}

async function runUi(engine, mobile, email, otherEmail) {
  const browser = await engine.launch(mobile ? {} : { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  const context = await browser.newContext({ ...(mobile ? devices['iPhone 13'] : { viewport: { width: 1440, height: 900 } }),
    reducedMotion: 'reduce' });
  await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', ({ message }) => {
    if (!mobile || !/127\.0\.0\.1:8088\/google\.firestore\.v1\.Firestore\/Listen\/channel\?.*due to access control checks\./.test(message)) errors.push(message);
  });
  try {
    await page.goto(origin + '/assistant');
    await expect(button(page, 'Відкрити профіль')).toBeVisible();
    const rejected = await page.request.post(origin + '/api/assistant', { data: { message: 'guest', intent: 'ideas', language: 'en' } });
    assert.equal(rejected.status(), 401);
    await button(page, 'Відкрити профіль').click();
    await page.getByLabel('Електронна пошта', { exact: true }).fill(email);
    await page.getByLabel('Пароль', { exact: true }).fill(password);
    await button(page, 'Увійти').click();
    await expect(page.getByRole('heading', { name: 'Мій профіль' })).toBeVisible();
    if (!mobile) {
      await page.goto(origin + '/shopping-list');
      await button(page, 'У магазині').click();
      await page.getByLabel('Магазин для покупок').selectOption('atb');
      await expect(page.getByLabel('Магазин для покупок')).toHaveValue('atb');
    }
    await page.goto(origin + '/assistant');
    const waitForRequest = () => page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/assistant'));
    const send = async (text) => {
      await page.getByRole('textbox', { name: 'Твоє запитання' }).fill(text);
      const lookup = waitForRequest();
      await button(page, 'Надіслати').click();
      return lookup;
    };
    const first = await send('Vegetable ragout');
    assert.equal(first.postDataJSON().context, undefined);
    assert.deepEqual(first.postDataJSON().candidates, []);
    await expect(button(page, 'Відкрити рецепт').first()).toBeVisible({ timeout: 10000 });
    await button(page, 'Відкрити рецепт').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Запитати про заміну' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await button(page, 'Додати до меню').click();
    await expect(button(page, 'Підтвердити додавання до меню')).toBeVisible();
    await button(page, 'Закрити').click();

    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 780 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    }
    if (mobile) {
      await button(page, 'EN').click();
      await expect(page.getByRole('heading', { name: 'Cooking assistant' })).toBeVisible();
      await button(page, 'Switch to dark theme').click();
      await expect(page.locator('html')).toHaveClass(/dark/);
      await page.setViewportSize({ width: 320, height: 780 });
      await page.goto(origin + '/assistant?intent=plan');
      await button(page, 'Send').click();
      await button(page, 'Calculate menu preview').click();
      await expectReadableShoppingList(page, 'en');
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      assert.deepEqual(errors, []);
      return;
    }

    await button(page, 'Переглянути покупки').click();
    await expect(page.getByRole('heading', { name: 'Покупки для рецепта' })).toBeVisible();
    await expect(page.getByText('Упаковки додано до списку покупок.')).toHaveCount(0);
    await button(page, 'Підтвердити додавання упаковок').click();
    await expect(page.getByText('Упаковки додано до списку покупок.')).toBeVisible();

    await page.getByText('Історія розмов', { exact: true }).click();
    await page.getByLabel('Зберігати історію').click();
    await expect(page.getByLabel('Зберігати історію')).toBeChecked();
    await button(page, 'Перейменувати').click();
    await page.getByRole('textbox', { name: 'Назва розмови' }).fill('Перша розмова');
    await button(page, 'Зберегти').click();
    await expect(button(page, 'Перша розмова')).toBeVisible();
    await button(page, 'Нова розмова').click();

    await page.getByLabel('Врахувати мої дані').check();
    const draft = await send('Make a carrot draft');
    assert.ok(draft.postDataJSON().context);
    assert.ok(draft.postDataJSON().candidates.length <= 8);
    await expect(page.getByRole('heading', { name: 'Салат із моркви та яблук по-домашньому' })).toBeVisible();
    const beforeScaling = count;
    await page.getByRole('textbox', { name: 'Твоє запитання' }).fill('Перерахуй попередній рецепт на чотири порції.');
    await button(page, 'Надіслати').click();
    const scaled = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Салат із моркви та яблук по-домашньому' }) }).last();
    await expect(scaled.getByText('4 порції', { exact: true })).toBeVisible();
    await scaled.getByText('Інгредієнти та кроки', { exact: true }).click();
    await expect(scaled.getByRole('listitem').filter({ hasText: 'Морква' }).getByText('300 г', { exact: true })).toBeVisible();
    assert.equal(count, beforeScaling, 'local scaling must not make a Gemini request');
    await button(scaled, 'Зберегти в кулінарну книгу').click();
    await button(scaled, 'Підтвердити збереження').click();
    await expect(page.getByText('Збережено на цьому пристрої.', { exact: true })).toBeVisible();
    await button(scaled, 'Відкрити кулінарну книгу').click();
    await page.getByRole('button', { name: /Рецепти, створені ШІ/ }).click();
    const savedDraft = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Салат із моркви та яблук по-домашньому' }) });
    await expect(savedDraft.getByText('4 порції', { exact: true })).toBeVisible();
    await savedDraft.getByText('Інгредієнти та кроки', { exact: true }).click();
    await expect(savedDraft.getByRole('listitem').filter({ hasText: 'Морква' }).getByText('300 г', { exact: true })).toBeVisible();

    await page.goto(origin + '/assistant');
    await send(thighPrompt);
    await expect(page.getByText('Показано рецептів: 3.', { exact: true })).toBeVisible();
    await expect(page.getByText('Рецепт, створений ШІ', { exact: true })).toHaveCount(3);
    await button(page, 'Нова розмова').click();
    await send(thighPrompt.replace('три страви', 'три рецепти'));
    await expect(page.getByText('Вдалося показати 2 із 3 запитаних рецептів.', { exact: true })).toBeVisible();
    await expect(page.getByText('Рецепт, створений ШІ', { exact: true })).toHaveCount(2);
    await expect(page.getByText('Ось три рецепти.', { exact: true })).toHaveCount(0);

    await page.goto(origin + '/assistant?intent=plan');
    await button(page, 'Надіслати').click();
    await button(page, 'Розрахувати попереднє меню').click();
    await expect(page.getByRole('heading', { name: 'Попереднє меню' })).toBeVisible();
    const meals = page.getByRole('list', { name: 'Прийоми їжі в попередньому меню' });
    await expect(meals.locator(':scope > li')).toHaveCount(5);
    const mealHeadings = await meals.getByRole('heading', { level: 4 }).allTextContents();
    assert.equal(new Set(mealHeadings).size, 5);
    const proposed = await meals.locator('li > ul > li').filter({ hasText: 'Запропоновано' }).locator('span:first-child').allTextContents();
    assert.ok(proposed.length > 0);
    await expectReadableShoppingList(page, 'uk');
    await button(page, 'Підтвердити додавання страв').click();
    await expect(page.getByText('Меню збережено. Список покупок оновлено.', { exact: true })).toBeVisible();
    assert.deepEqual(await meals.locator('li > ul > li').filter({ hasText: 'Додано' }).locator('span:first-child').allTextContents(), proposed);

    const secondDevice = await browser.newContext();
    try {
      const second = await secondDevice.newPage();
      await second.goto(origin + '/account');
      await second.getByLabel('Електронна пошта', { exact: true }).fill(email);
      await second.getByLabel('Пароль', { exact: true }).fill(password);
      await button(second, 'Увійти').click();
      await expect(second.getByRole('heading', { name: 'Мій профіль' })).toBeVisible();
      await expect.poll(async () => {
        const rows = await second.evaluate(() => {
          const key = Object.keys(localStorage).find((item) => item.endsWith('"cloud-sync:v1"]'));
          const cache = key && JSON.parse(localStorage.getItem(key));
          const planner = cache?.snapshots['smakota-planner'];
          return planner ? JSON.parse(planner).data.menuEntries.map(({ recipeId }) => recipeId) : [];
        });
        return rows.map((id) => assistantCatalog.get(id)?.title).sort();
      }, { timeout: 20000 }).toEqual([...proposed].sort());
      const legacyAi = { ...thighDrafts[0], title: 'Мігрований рецепт із браузера' };
      await page.evaluate((recipe) => {
        const cacheKey = Object.keys(localStorage).find((key) => key.endsWith('"cloud-sync:v1"]'));
        const [uid] = JSON.parse(cacheKey.slice('smakota-account:'.length));
        localStorage.setItem('smakota-account:' + JSON.stringify([uid, 'assistant-recipes']),
          JSON.stringify({ version: 1, data: { recipes: [{ id: 'legacy-recipe', recipe }] } }));
      }, legacyAi);
      await page.goto(origin + '/cookbook');
      await page.getByRole('button', { name: /Рецепти, створені ШІ/ }).click();
      await expect(page.getByRole('heading', { name: legacyAi.title })).toBeVisible();
      await second.goto(origin + '/cookbook');
      await second.getByRole('button', { name: /Рецепти, створені ШІ/ }).click();
      const syncedAi = second.getByRole('article').filter({ has: second.getByRole('heading', { name: 'Салат із моркви та яблук по-домашньому' }) });
      await expect(syncedAi.getByText('4 порції', { exact: true })).toBeVisible({ timeout: 20000 });
      await expect(button(syncedAi, 'Додати до меню')).toBeEnabled();
      await expect(second.getByRole('heading', { name: legacyAi.title })).toBeVisible({ timeout: 20000 });
      await second.evaluate(() => {
        const key = Object.keys(localStorage).find((item) => item.endsWith('"cloud-sync:v1"]'));
        const cache = JSON.parse(localStorage.getItem(key));
        delete cache.loadedCookbookCollections;
        delete cache.snapshots['smakota-personal-recipes'];
        for (const id of Object.keys(cache.cloud)) if (id.startsWith('personalRecipes/')) delete cache.cloud[id];
        localStorage.setItem(key, JSON.stringify(cache));
      });
      await second.reload();
      await second.getByRole('button', { name: /Рецепти, створені ШІ/ }).click();
      await expect(second.getByRole('heading', { name: legacyAi.title })).toBeVisible({ timeout: 20000 });

      await page.goto(origin + '/cookbook');
      const recipeEditor = await openNewRecipe(page, 'uk');
      await fillPersonalRecipe(recipeEditor, 'Сімейна хмарна страва');
      await button(recipeEditor, 'Зберегти рецепт').click();
      await expect(page.getByRole('heading', { name: 'Сімейна хмарна страва' })).toBeVisible();
      await second.getByRole('button', { name: /Власні рецепти/ }).click();
      const remoteRecipe = second.getByRole('article').filter({ has: second.getByRole('heading', { name: 'Сімейна хмарна страва' }) });
      await expect(remoteRecipe).toBeVisible({ timeout: 20000 });
      await secondDevice.setOffline(true);
      await button(remoteRecipe, 'Редагувати').click();
      const edit = second.getByRole('dialog', { name: 'Редагувати рецепт' });
      await edit.getByLabel('Назва рецепта', { exact: true }).fill('Оновлена хмарна страва');
      await button(edit, 'Зберегти рецепт').click();
      await expect(second.getByRole('heading', { name: 'Оновлена хмарна страва' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Сімейна хмарна страва' })).toBeVisible();
      await secondDevice.setOffline(false);
      await expect(page.getByRole('heading', { name: 'Оновлена хмарна страва' })).toBeVisible({ timeout: 20000 });
      await expect(page.getByRole('heading', { name: 'Сімейна хмарна страва' })).toHaveCount(0);
      await second.reload();
      await expect(second.getByRole('heading', { name: 'Оновлена хмарна страва' })).toBeVisible({ timeout: 20000 });
    } finally { await secondDevice.close(); }
    await page.goto(origin + '/assistant?intent=shopping');
    await button(page, 'Надіслати').click();
    await expect(page.getByRole('heading', { name: 'Порівняння поточного кошика' })).toBeVisible();
    await expect(button(page, 'Відкрити список і порівняння')).toBeVisible();

    await page.goto(origin + '/assistant');
    await send('simulate failure');
    // A temporary server error has its own message and the request code that matches X-Request-Id in the logs.
    await expect(page.getByRole('alert').getByText('Тимчасова помилка сервера помічника. Спробуй ще раз.')).toBeVisible();
    await expect(page.getByRole('alert').getByText('Код запиту:')).toBeVisible();
    await expect(page.getByRole('alert').locator('code')).toHaveText(/^[0-9a-f]{12}$/);
    await button(page, 'Повторити').click();
    await expect(page.getByRole('heading', { name: 'Тушкування' })).toBeVisible();
    await expect(page.getByText('Накрий сковорідку кришкою.')).toBeVisible();
    // Gemini overloaded: a distinct message, the request code, and a retry that replaces the failed turn instead of duplicating it.
    await send('simulate overload');
    await expect(page.getByRole('alert').getByText('Сервіс Gemini зараз недоступний або перевантажений', { exact: false })).toBeVisible();
    await expect(page.getByRole('alert').locator('code')).toHaveText(/^[0-9a-f]{12}$/);
    await button(page, 'Повторити').click();
    await expect(page.getByText('Після перевантаження: тушкуй під кришкою.')).toBeVisible();
    await expect(page.getByText('simulate overload', { exact: true })).toHaveCount(1);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await context.setOffline(true);
    await page.getByRole('textbox', { name: 'Твоє запитання' }).fill('offline prompt');
    await button(page, 'Надіслати').click();
    await expect(page.getByRole('alert').getByText('Немає підключення до інтернету.')).toBeVisible();
    await context.setOffline(false);
    const beforeSlow = count;
    await send('slow reply');
    await expect.poll(() => count).toBeGreaterThan(beforeSlow);
    await button(page, 'Зупинити').click();
    await expect(page.getByText('Генерацію зупинено.')).toBeVisible();

    // The cancelled request still occupies its server lease until the outcome is known.
    await page.goto(origin + '/assistant');
    await page.getByText('Історія розмов', { exact: true }).click();
    await expect(button(page, 'Перша розмова')).toBeVisible();
    await button(page, 'Перша розмова').click();
    await button(page, 'Видалити розмову').click();
    await button(page, 'Підтвердити видалення').click();
    await expect(button(page, 'Перша розмова')).toHaveCount(0);
    await button(page, 'Очистити історію').click();
    await button(page, 'Підтвердити').click();
    await expect(button(page, 'Очистити історію')).toHaveCount(0);
    await page.goto(origin + '/account');
    await button(page, 'Вийти з акаунта').click();
    await page.getByLabel('Електронна пошта', { exact: true }).fill(otherEmail);
    await page.getByLabel('Пароль', { exact: true }).fill(password);
    await button(page, 'Увійти').click();
    await expect(page.getByRole('heading', { name: 'Мій профіль' })).toBeVisible();
    await page.goto(origin + '/cookbook');
    await page.getByRole('button', { name: /Рецепти, створені ШІ/ }).click();
    await expect(page.getByRole('heading', { name: 'Салат із моркви та яблук по-домашньому' })).toHaveCount(0);
    await page.getByRole('button', { name: /Власні рецепти/ }).click();
    await expect(page.getByRole('heading', { name: 'Оновлена хмарна страва' })).toHaveCount(0);
    assert.deepEqual(errors, []);
  } finally { await context.close(); await browser.close(); }
}

try {
  const primary = 'assistant-browser@example.test';
  const secondary = 'assistant-webkit@example.test';
  await verifiedAccount(primary);
  await verifiedAccount(secondary);
  await runUi(chromium, false, primary, secondary);
  if (process.env.SMAKOTA_TEST_WEBKIT === '1') {
    await runUi(webkit, true, secondary);
  }
  assert.ok(count >= 5);
  const quotaService = (await quotaDb.doc(quotaCollection + '/service').get()).data();
  assert.ok(quotaService.count >= count);
  // The quota lives only in its isolated project: the app's own project must have no quota document.
  const mainDb = createRestFirestore({ projectId: 'demo-smakota', emulator: true });
  try { assert.equal((await mainDb.doc(quotaCollection + '/service').get()).exists, false); }
  finally { await mainDb.terminate(); }
  console.log('Assistant browser scenarios passed against Auth/Firestore Emulators and controlled model responses.');
} finally {
  await deleteApp(firebase);
  await new Promise((resolve) => server.close(resolve));
  await quota.close();
}
