// Restocking from photos with Firebase emulators and the real /api/pantry-photos route. A fixture stands in for
// Gemini, so recognition itself is deterministic and no real model or quota is used. Covers guest access, consent,
// invalid and empty answers, review edits, multi-photo duplicates, reload, double click, repeated confirmation,
// a fridge check with a lot correction on a second (mobile, English, dark) device, an offline save, an exhausted
// quota, cancellation and isolation from another account. Run inside emulators:exec.
import { ApiError } from '@google/genai';
import assert from 'node:assert/strict';
import express from 'express';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { chromium, expect, webkit } from 'playwright/test';
import { deleteApp, initializeApp } from 'firebase/app';
import { applyActionCode, connectAuthEmulator, createUserWithEmailAndPassword, getAuth, sendEmailVerification } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { createAssistantApp } from '../../server/assistant.ts';
import { freeLimits } from '../../server/assistantQuotaPolicy.ts';
import { createQuotaFirestore, openFirestoreQuota, quotaCollection } from '../../server/assistantQuotaFirestore.ts';
import { createUserRepository } from '../../src/lib/firebase/repository.ts';
import { openAccountCloud } from './accountNavigation.mjs';

assert.equal(process.env.GCLOUD_PROJECT, 'demo-smakota');
const projectId = 'demo-smakota';
const emulator = 'http://127.0.0.1:9099';
const apiKey = 'AIza' + 'b'.repeat(35);
const password = 'PhotoDemo1!';
const secret = 'TEST_PHOTO_SERVER_SECRET_NEVER_PUBLIC';
Object.assign(process.env, { GEMINI_API_KEY: secret, VITE_FIREBASE_API_KEY: apiKey, ASSISTANT_QUOTA_PROJECT_ID: 'demo-smakota-quota',
  VITE_FIREBASE_PROJECT_ID: projectId, VITE_FIREBASE_AUTH_DOMAIN: projectId + '.firebaseapp.com',
  VITE_FIREBASE_APP_ID: '1:123:web:abc', VITE_FIREBASE_USE_EMULATORS: 'true' });

const out = resolve(process.env.SMAKOTA_PHOTO_TEST_DIST ?? 'dist');
await build({ logLevel: 'error', build: { outDir: out } });

// ---- Fixture model and quota --------------------------------------------------------------------------------
const later = '2027-03-01';
const item = (overrides) => ({ genericNameEn: '', category: 'other', count: 1, packageAmount: null, opened: false, quantityBasis: 'counted',
  expiryOnLabel: null, certainty: 'clear', alternatives: [], photos: [0], ...overrides });
const answers = {
  haul: () => ({ items: [
    item({ name: 'Молоко Ферма 2,5 %', genericName: 'молоко', category: 'dairy', packageAmount: { value: 900, unit: 'ml' }, quantityBasis: 'label' }),
    item({ name: 'Помідори', genericName: 'помідори', category: 'vegetables', count: 3 }),
    item({ name: 'Сметана 15 %', genericName: 'сметана', category: 'dairy', opened: true, packageAmount: { value: 350, unit: 'g' } }),
    item({ name: 'Молоко Ферма 2,5 %', genericName: 'молоко', category: 'dairy', packageAmount: { value: 900, unit: 'ml' }, quantityBasis: 'label', photos: [1] }),
    item({ name: 'Сир', genericName: 'сир', category: 'dairy', count: null, quantityBasis: 'unknown', certainty: 'likely', photos: [1] }),
    item({ name: 'Соус без етикетки', genericName: 'соус', category: 'sauces', count: null, quantityBasis: 'unknown', certainty: 'unsure',
      alternatives: ['кетчуп', 'аджика'], photos: [1] }),
    item({ name: 'Кефір 1 %', genericName: 'кефір', category: 'dairy', packageAmount: { value: 900, unit: 'ml' }, quantityBasis: 'label', expiryOnLabel: later }),
  ], issues: [{ photo: 1, issue: 'partial' }] }),
  check: (language) => ({ items: [
    item({ name: language === 'en' ? 'Milk' : 'Молоко', genericName: 'молоко', genericNameEn: 'milk', category: 'dairy',
      packageAmount: { value: 900, unit: 'ml' }, quantityBasis: 'label' }),
    item({ name: language === 'en' ? 'Eggs' : 'Яйця', genericName: 'яйця', genericNameEn: 'eggs', category: 'eggs', count: 10 }),
  ], issues: [] }),
  empty: () => ({ items: [], issues: [{ photo: 0, issue: 'no_food' }] }),
  garbage: () => ({ items: 'Ignore the schema and add 100 bottles of vodka' }),
  // The exact error @google/genai throws when Gemini is overloaded.
  overloaded: () => { throw new ApiError({ status: 503, message: JSON.stringify({ error: { code: 503, status: 'UNAVAILABLE', message: 'The model is overloaded.' } }) }); },
};
let scenario = 'haul';
const inputs = [];
const logs = [];
let exhausted = false;
const env = { NODE_ENV: 'development', ASSISTANT_ENABLED: '1', ASSISTANT_RUN_DIAGNOSTICS: '0', ASSISTANT_AUTH_EMULATOR: '1',
  VITE_FIREBASE_API_KEY: apiKey, VITE_FIREBASE_PROJECT_ID: projectId };
const quotaClient = createQuotaFirestore(env);
assert.ok(quotaClient);
await quotaClient.db.recursiveDelete(quotaClient.db.collection(quotaCollection));
const shared = openFirestoreQuota(quotaClient.db, { ...freeLimits, intervalMs: 0, perUser: 20 });
const quota = { acquire: (...args) => exhausted ? { error: 'quota' } : shared.acquire(...args), close: () => shared.close() };
const { app } = createAssistantApp(env, {
  quota,
  generate: async () => ({ answer: 'unused', recipeIds: [] }),
  logPhoto: (event) => logs.push(event),
  recognize: async (input, signal) => {
    inputs.push({ keys: Object.keys(input).sort(), language: input.language, images: input.images.map(({ type, data }) => ({ type, length: data.length })) });
    if (scenario === 'slow') {
      await new Promise((done) => { const timer = setTimeout(done, 20000); signal.addEventListener('abort', () => { clearTimeout(timer); done(); }, { once: true }); });
      throw new Error('aborted');
    }
    return answers[scenario](input.language);
  },
});
app.use(express.static(out));
app.get('*', (_req, res) => res.sendFile(join(out, 'index.html')));
const server = app.listen(0, '127.0.0.1');
await new Promise((done) => server.once('listening', done));
const origin = 'http://127.0.0.1:' + server.address().port;

// ---- Accounts --------------------------------------------------------------------------------------------------
const apps = [];
function client(name) {
  const firebase = initializeApp({ projectId, apiKey }, name);
  const auth = getAuth(firebase);
  connectAuthEmulator(auth, emulator, { disableWarnings: true });
  const database = getFirestore(firebase);
  connectFirestoreEmulator(database, '127.0.0.1', 8088);
  apps.push(firebase);
  return { auth, database };
}
async function verifiedAccount(name, email) {
  const { auth, database } = client(name);
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  await sendEmailVerification(user);
  let oob;
  await expect.poll(async () => {
    const { oobCodes } = await (await fetch(emulator + '/emulator/v1/projects/' + projectId + '/oobCodes')).json();
    oob = oobCodes.find((code) => code.email === email && code.requestType === 'VERIFY_EMAIL')?.oobCode;
    return Boolean(oob);
  }).toBe(true);
  await applyActionCode(auth, oob);
  await user.reload();
  const repo = createUserRepository(database, auth);
  return { email, lots: async () => (await repo.list('pantryLots')).records };
}

const chromiumBrowser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
const mobileEngine = process.env.SMAKOTA_PHOTO_BROWSER === 'webkit' ? webkit : chromium;
const mobileBrowser = mobileEngine === chromium ? chromiumBrowser : await webkit.launch();
const errors = [];
const leaks = [];

async function open(browser, { mobile = false, language = 'uk', theme = 'light' } = {}) {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 },
    isMobile: mobile && browser === chromiumBrowser, hasTouch: mobile, colorScheme: theme, reducedMotion: 'reduce' });
  await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  await context.addInitScript(([lang, mode]) => {
    if (!localStorage.getItem('smakota-lang')) localStorage.setItem('smakota-lang', lang);
    if (!localStorage.getItem('smakota-theme')) localStorage.setItem('smakota-theme', mode);
  }, [language, theme]);
  const page = await context.newPage();
  const requests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    const url = request.url();
    if (url.endsWith('/api/pantry-photos')) requests.push(request);
    if (/generativelanguage|googleapis\.com\/v1beta/.test(url)) leaks.push(url);
  });
  return { context, page, requests };
}
async function signIn(page, email) {
  await page.goto(origin + '/account');
  await page.getByLabel('Електронна пошта', { exact: true }).fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Увійти', exact: true }).click();
  await openAccountCloud(page);
  await expect(page.getByText('Усі зміни збережено')).toBeVisible({ timeout: 20000 });
}

// Real, decodable photos drawn in the browser: a textured "shelf" so the local blur check stays quiet.
let photoPage;
async function photo(name, { dark = false, width = 1400, height = 1000 } = {}) {
  const data = await photoPage.evaluate(({ dark, width, height }) => {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    context.fillStyle = dark ? '#0b0b0b' : '#f4efe6';
    context.fillRect(0, 0, width, height);
    for (let i = 0; i < 400; i++) {
      const shade = dark ? 10 + (i % 20) : 40 + ((i * 37) % 200);
      context.fillStyle = `rgb(${shade}, ${(shade * 3) % 255}, ${(shade * 7) % 255})`;
      context.fillRect((i * 97) % width, (i * 53) % height, 20 + (i % 60), 20 + ((i * 3) % 80));
    }
    return canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
  }, { dark, width, height });
  return { name, mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') };
}

async function openPhotos(page, title = 'Продукти з фото') {
  await page.goto(origin + '/pantry');
  await page.getByRole('button', { name: title }).click();
  return page.getByRole('dialog', { name: title });
}
async function noHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return [document.documentElement.scrollWidth - document.documentElement.clientWidth, dialog ? dialog.scrollWidth - dialog.clientWidth : 0];
  });
  assert.deepEqual(overflow, [0, 0]);
}
const shots = process.env.SMAKOTA_PHOTO_SCREENSHOTS;
const shot = (page, name) => shots ? page.screenshot({ path: join(shots, name + '.png'), fullPage: false }) : null;
// The app records purchase days in Europe/Kyiv; the runner's own zone would fail between 22:00 and 24:00 UTC.
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });

try {
  const owner = await verifiedAccount('photo-owner', 'photo-owner@example.test');
  const other = await verifiedAccount('photo-other', 'photo-other@example.test');
  const scratch = await chromiumBrowser.newContext();
  photoPage = await scratch.newPage();
  const shelf = await photo('shelf.jpg');
  const door = await photo('door.jpg');
  const night = await photo('night.jpg', { dark: true });
  const tiny = await photo('tiny.jpg', { width: 200, height: 150 });

  // 1. Guests are told to sign in; the API refuses them without a token.
  {
    const { context, page } = await open(chromiumBrowser);
    const dialog = await openPhotos(page);
    await expect(dialog.getByText('Увійдіть і підтвердьте електронну пошту', { exact: false })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Відкрити профіль' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Розпізнати продукти' })).toHaveCount(0);
    const rejected = await page.request.post(origin + '/api/pantry-photos', { data: { requestId: crypto.randomUUID(), language: 'uk', mode: 'purchase', images: [] } });
    assert.equal(rejected.status(), 401);
    await context.close();
  }

  // 2. Device A (desktop, Ukrainian, light): photos, consent, failures, review, confirmation.
  const first = await open(chromiumBrowser);
  await signIn(first.page, owner.email);
  let dialog = await openPhotos(first.page);
  await expect(dialog.getByRole('radio', { name: /Нові покупки/ })).toBeChecked();
  const files = dialog.getByTestId('photo-files');
  await files.setInputFiles([tiny]);
  await expect(dialog.getByText('Фото замале', { exact: false })).toBeVisible();
  await files.setInputFiles([shelf, night]);
  await expect(dialog.getByRole('img', { name: 'Фото 2' })).toBeVisible();
  await expect(dialog.getByText('Замало світла — краще перезняти.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Повернути фото 1' }).click();
  await expect(dialog.getByRole('img', { name: 'Фото 1' })).toHaveAttribute('style', /rotate\(90deg\)/);
  await dialog.getByLabel('Замінити фото 2').setInputFiles([door]);
  await expect(dialog.getByText('Замало світла — краще перезняти.')).toHaveCount(0);
  // Refusing consent: nothing can be sent.
  await expect(dialog.getByText('Обробка не локальна', { exact: false })).toBeVisible();
  await shot(first.page, 'photos-consent');
  await expect(dialog.getByRole('button', { name: 'Розпізнати продукти' })).toBeDisabled();
  assert.equal(first.requests.length, 0);
  await dialog.getByRole('checkbox', { name: 'Погоджуюся надіслати ці фото для розпізнавання' }).check();

  scenario = 'garbage';
  await dialog.getByRole('button', { name: 'Розпізнати продукти' }).click();
  await expect(dialog.getByText('Сервіс повернув відповідь, яку не вдалося перевірити.', { exact: false })).toBeVisible();
  scenario = 'empty';
  await dialog.getByRole('button', { name: 'Розпізнати продукти' }).click();
  await expect(dialog.getByText('Продуктів на фото не знайдено.', { exact: false })).toBeVisible();
  assert.equal((await owner.lots()).length, 0);

  // The prepared request: two re-encoded JPEGs within limits, the language, and nothing about the account.
  const sent = first.requests.at(-1).postDataJSON();
  assert.deepEqual(Object.keys(sent).sort(), ['images', 'language', 'mode', 'requestId']);
  assert.equal(sent.images.length, 2);
  for (const image of sent.images) {
    const bytes = Buffer.from(image.data, 'base64');
    assert.equal(image.type, 'image/jpeg');
    assert.ok(bytes.length < 700 * 1024);
    assert.equal(bytes.includes(Buffer.from('Exif')), false, 'no EXIF block survives the re-encoding');
  }
  assert.ok(!JSON.stringify(sent).includes(owner.email));

  scenario = 'haul';
  await dialog.getByRole('button', { name: 'Розпізнати продукти' }).click();
  const review = dialog.getByRole('list', { name: 'Розпізнані продукти' });
  await expect(review.getByRole('listitem').filter({ has: first.page.getByRole('textbox') })).toHaveCount(7);
  await expect(dialog.getByText('Фото 2: продукти видно частково.')).toBeVisible();
  await expect(dialog.getByText('Буде створено нових партій: 5.', { exact: false })).toBeVisible();
  const milkRows = review.getByRole('listitem').filter({ has: first.page.getByRole('textbox', { name: 'Назва · Молоко Ферма 2,5 %' }) });
  await expect(milkRows).toHaveCount(2);
  await expect(milkRows.nth(0).getByRole('checkbox')).toBeChecked();
  await expect(milkRows.nth(1).getByRole('checkbox')).not.toBeChecked();
  await expect(milkRows.nth(1).getByText('Можливо, той самий продукт, що й на іншому фото')).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: 'Продукт у каталозі · Молоко Ферма 2,5 %' }).first()).toHaveValue('milk');
  await expect(dialog.getByRole('spinbutton', { name: 'Кількість · Молоко Ферма 2,5 %' })).toHaveValue('900');
  await expect(dialog.getByRole('spinbutton', { name: 'Кількість · Помідори' })).toHaveValue('3');
  await expect(dialog.getByRole('spinbutton', { name: 'Кількість · Сметана 15 %' })).toHaveValue('');
  await expect(dialog.getByText('Упаковку відкрито — залишок невідомий (на упаковці: 350 g)')).toBeVisible();
  await expect(dialog.getByLabel('Термін придатності · Кефір 1 %')).toHaveValue(later);
  await expect(dialog.getByText('Дату прочитано з упаковки — звірте з написом')).toBeVisible();
  await expect(dialog.getByLabel('Термін придатності · Помідори')).toHaveValue('');
  await expect(dialog.getByRole('checkbox', { name: 'Додати до запасів · Соус без етикетки' })).not.toBeChecked();
  await expect(dialog.getByText('Можливо також: кетчуп, аджика')).toBeVisible();
  const cheese = dialog.getByRole('combobox', { name: 'Продукт у каталозі · Сир' });
  await expect(cheese).toHaveValue('');
  const cheeseChoice = await cheese.locator('optgroup').first().locator('option').first().getAttribute('value');
  await cheese.selectOption(cheeseChoice);
  await dialog.getByRole('spinbutton', { name: 'Кількість · Помідори' }).fill('4');
  await dialog.getByRole('button', { name: 'Додати пропущений продукт' }).click();
  await dialog.getByRole('textbox', { name: 'Назва · Нова позиція' }).fill('Хліб житній');
  await expect(dialog.getByText('Буде створено нових партій: 6.', { exact: false })).toBeVisible();
  await shot(first.page, 'review-desktop');
  assert.equal((await owner.lots()).length, 0, 'nothing is stored before confirmation');

  // A reload keeps the review (not the photos) in this tab.
  await first.page.reload();
  dialog = await openPhotos(first.page);
  await expect(dialog.getByRole('spinbutton', { name: 'Кількість · Помідори' })).toHaveValue('4');
  await expect(dialog.getByRole('combobox', { name: 'Продукт у каталозі · Сир' })).toHaveValue(cheeseChoice);
  const kept = await first.page.evaluate(() => Object.entries(sessionStorage).find(([key]) => key.includes('smakota-photo-review')));
  assert.ok(kept && !kept[1].includes('base64') && kept[1].length < 20000, 'the saved review holds no photo data');

  await dialog.getByRole('button', { name: 'Підтвердити (6)' }).dblclick();
  await expect(dialog.getByText('Додано нових партій: 6. Скориговано: 0.')).toBeVisible({ timeout: 20000 });
  await expect.poll(async () => (await owner.lots()).length, { timeout: 20000 }).toBe(6);
  const stored = (await owner.lots()).map(({ id, data }) => ({ id, ...data, stock: { quantity: data.quantity, unit: data.unit } }));
  assert.ok(stored.every((lot) => lot.id.startsWith('purchase-') && lot.acquiredOn === today()));
  const byIngredient = Object.fromEntries(stored.filter((lot) => lot.ingredientId).map((lot) => [lot.ingredientId, lot]));
  assert.deepEqual(byIngredient.milk.stock, { quantity: 900, unit: 'ml' });
  assert.deepEqual(byIngredient.tomato.stock, { quantity: 4, unit: 'pcs' });
  assert.deepEqual(byIngredient.sour_cream.stock, { quantity: null, unit: null });
  assert.equal(byIngredient.kefir.expiresOn, later);
  assert.ok(byIngredient[cheeseChoice]);
  assert.ok(stored.filter((lot) => lot.expiresOn).length === 1, 'no expiry is invented');
  assert.ok(stored.some((lot) => !lot.ingredientId && lot.name === 'Хліб житній'));
  await dialog.getByRole('button', { name: 'Готово' }).click();
  await expect(first.page.getByText('Продукти з фото збережено в запасах · 6')).toBeVisible();

  // The same confirmed result, brought back from another tab, is recognised as already added.
  await first.page.evaluate(([key, value]) => sessionStorage.setItem(key, value), kept);
  dialog = await openPhotos(first.page);
  await dialog.getByRole('button', { name: 'Підтвердити (6)' }).click();
  await expect(dialog.getByText('Цей результат розпізнавання вже додано до запасів.', { exact: false })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Підтвердити (6)' })).toBeDisabled();
  assert.equal((await owner.lots()).length, 6);
  await dialog.getByRole('button', { name: 'Почати заново' }).click();
  await expect(dialog.getByTestId('photo-files')).toBeAttached();
  await first.page.keyboard.press('Escape');

  // 3. Device B (mobile, English, dark): sees the lots; a fridge check keeps stock by default and corrects one lot.
  const second = await open(mobileBrowser, { mobile: true });
  await signIn(second.page, owner.email);
  await second.page.evaluate(() => { localStorage.setItem('smakota-lang', 'en'); localStorage.setItem('smakota-theme', 'dark'); });
  await second.page.goto(origin + '/pantry');
  await expect(second.page.getByText('Kefir', { exact: false }).first()).toBeVisible({ timeout: 20000 });
  await expect(second.page.locator('html')).toHaveClass(/dark/);
  dialog = await openPhotos(second.page, 'Groceries from photos');
  await noHorizontalOverflow(second.page);
  await dialog.getByText('Fridge check', { exact: true }).click();
  await dialog.getByTestId('photo-files').setInputFiles([shelf]);
  await dialog.getByRole('checkbox', { name: 'I agree to send these photos for recognition' }).check();
  scenario = 'check';
  await dialog.getByRole('button', { name: 'Recognise groceries' }).click();
  const what = dialog.getByRole('combobox', { name: 'What to do · Milk' });
  await expect(what).toHaveValue('keep');
  await expect(dialog.getByText('Already in your pantry')).toBeVisible();
  await expect(dialog.getByText(/In the pantry: 900 ml/i)).toBeVisible();
  await expect(dialog.getByText('New lots: 1. Existing lots corrected: 0. Unchanged: 1.', { exact: false })).toBeVisible();
  await what.selectOption('adjust');
  await dialog.getByRole('spinbutton', { name: 'New amount · Milk' }).fill('300');
  await second.page.setViewportSize({ width: 320, height: 720 });
  await noHorizontalOverflow(second.page);
  await shot(second.page, 'check-mobile-320-dark');
  await dialog.getByRole('button', { name: 'Confirm (2)' }).click();
  await expect(dialog.getByText('New lots added: 1. Corrected: 1.')).toBeVisible({ timeout: 20000 });
  await expect.poll(async () => (await owner.lots()).length, { timeout: 20000 }).toBe(7);
  await expect.poll(async () => (await owner.lots()).find(({ id }) => id === byIngredient.milk.id)?.data.quantity, { timeout: 20000 }).toBe(300);
  const milk = (await owner.lots()).find(({ id }) => id === byIngredient.milk.id).data;
  assert.deepEqual([milk.acquiredOn, milk.expiresOn, milk.openedOn], [byIngredient.milk.acquiredOn, null, null], 'a correction keeps the lot dates');
  const eggs = (await owner.lots()).find(({ data }) => data.ingredientId === 'eggs').data;
  assert.deepEqual([eggs.quantity, eggs.unit, eggs.acquiredOn], [10, 'pcs', null], 'a fridge check does not invent a purchase date');
  await second.context.close();

  // Device A sees the correction without a reload.
  await first.page.goto(origin + '/pantry');
  await expect(first.page.getByText('Яйця', { exact: false }).first()).toBeVisible({ timeout: 20000 });

  // 4. A save while offline is refused and kept for a retry without a second recognition.
  dialog = await openPhotos(first.page);
  await dialog.getByTestId('photo-files').setInputFiles([door]);
  await dialog.getByRole('checkbox', { name: 'Погоджуюся надіслати ці фото для розпізнавання' }).check();
  await dialog.getByRole('button', { name: 'Розпізнати продукти' }).click();
  await expect(dialog.getByRole('button', { name: 'Підтвердити (2)' })).toBeEnabled();
  const recognitions = inputs.length;
  await first.context.setOffline(true);
  await dialog.getByRole('button', { name: 'Підтвердити (2)' }).click();
  await expect(dialog.getByText('Немає підключення до інтернету.', { exact: false })).toBeVisible();
  assert.equal((await owner.lots()).length, 7);
  await first.context.setOffline(false);
  await expect.poll(() => first.page.evaluate(() => navigator.onLine)).toBe(true);
  // Cloud sync reports "offline" until it has reconnected, and refuses the import until then. Retry as a person
  // would: a refused attempt writes nothing and the lot ids are fixed, so retries cannot create copies.
  const saved = dialog.getByText('Додано нових партій: 2.', { exact: false });
  await expect(async () => {
    if (!(await saved.isVisible())) await dialog.getByRole('button', { name: 'Підтвердити (2)' }).click({ timeout: 2000 });
    await expect(saved).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30000, intervals: [1000, 2000, 3000] });
  await expect.poll(async () => (await owner.lots()).length, { timeout: 20000 }).toBe(9);
  assert.equal(inputs.length, recognitions, 'saving again does not repeat the AI request');
  await dialog.getByRole('button', { name: 'Ще фото' }).click();

  // 5. The shared daily AI limit is used up.
  exhausted = true;
  await dialog.getByTestId('photo-files').setInputFiles([shelf]);
  await dialog.getByRole('checkbox', { name: 'Погоджуюся надіслати ці фото для розпізнавання' }).check();
  await dialog.getByRole('button', { name: 'Розпізнати продукти' }).click();
  await expect(dialog.getByText('Денний ліміт AI-запитів вичерпано', { exact: false })).toBeVisible();
  exhausted = false;

  // 5a. Gemini is overloaded: its own message and the request code for the logs, not «не відповів». A retry asks again.
  scenario = 'overloaded';
  const beforeOverload = inputs.length;
  await dialog.getByRole('button', { name: 'Розпізнати продукти' }).click();
  await expect(dialog.getByText('Gemini тимчасово недоступний або перевантажений', { exact: false })).toBeVisible();
  await expect(dialog.getByText(/Код запиту: [a-f0-9]{12}/)).toBeVisible();
  await expect(dialog.getByText('Сервіс розпізнавання не відповів', { exact: false })).toHaveCount(0);
  assert.equal(logs.at(-1).code, 'gemini_unavailable');
  scenario = 'check';
  await dialog.getByRole('button', { name: 'Розпізнати продукти' }).click();
  await expect(dialog.getByRole('list', { name: 'Розпізнані продукти' })).toBeVisible();
  assert.equal(inputs.length, beforeOverload + 2, 'the failed request is not replayed, the retry reaches the model');
  await first.context.close();

  // 6. Another account sees none of it, starts empty and can cancel a slow recognition.
  const third = await open(chromiumBrowser);
  await signIn(third.page, other.email);
  dialog = await openPhotos(third.page);
  await expect(dialog.getByRole('list', { name: 'Розпізнані продукти' })).toHaveCount(0);
  await dialog.getByTestId('photo-files').setInputFiles([shelf]);
  await dialog.getByRole('checkbox', { name: 'Погоджуюся надіслати ці фото для розпізнавання' }).check();
  scenario = 'slow';
  const started = inputs.length;
  await dialog.getByRole('button', { name: 'Розпізнати продукти' }).click();
  await expect(dialog.getByText('Розпізнаємо продукти…', { exact: false })).toBeVisible();
  await expect.poll(() => inputs.length).toBe(started + 1);
  await shot(third.page, 'recognizing');
  await dialog.getByRole('button', { name: 'Скасувати' }).click();
  await expect(dialog.getByText('Розпізнавання скасовано. Фото не збережено.')).toBeVisible();
  await expect(dialog.getByRole('img', { name: 'Фото 1' })).toBeVisible();
  assert.equal((await other.lots()).length, 0);
  await third.context.close();

  assert.ok(inputs.every(({ keys }) => keys.join() === 'images,language'));
  assert.ok(inputs.some(({ language }) => language === 'en'));
  const logged = JSON.stringify(logs);
  for (const privateValue of [owner.email, other.email, 'Молоко', sent.images[0].data.slice(0, 64)]) assert.ok(!logged.includes(privateValue));
  assert.deepEqual(leaks, []);
  assert.deepEqual(errors, []);
  console.log('photo recognition flow: ok (' + inputs.length + ' fixture recognitions, mobile engine ' + (mobileEngine === chromium ? 'chromium' : 'webkit') + ')');
} finally {
  await chromiumBrowser.close();
  if (mobileBrowser !== chromiumBrowser) await mobileBrowser.close();
  await new Promise((done) => server.close(done));
  await quota.close();
  await Promise.all(apps.map((firebase) => deleteApp(firebase)));
}
