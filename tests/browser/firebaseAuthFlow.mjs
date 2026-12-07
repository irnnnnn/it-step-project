import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { chromium, expect } from 'playwright/test';
import { build, preview } from 'vite';
import { deleteApp, initializeApp } from 'firebase/app';
import { applyActionCode, confirmPasswordReset, connectAuthEmulator, getAuth } from 'firebase/auth';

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
await build({ logLevel: 'error' });
const artifacts = (await readdir('dist/assets')).filter((name) => name.endsWith('.js'));
const bundle = (await Promise.all(artifacts.map((file) => readFile('dist/assets/' + file, 'utf8')))).join('\n');
for (const [field, value] of Object.entries(publicConfig)) {
  assert.ok(bundle.includes(value), `Production bundle is missing ${field}`);
}
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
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
  await button(page, 'Вийти').click();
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
  await addPantry(page, 'Картопля');
  await page.getByRole('link', { name: 'Увійти', exact: true }).click();
  await expect(heading(page, 'Увійти до Смакоти')).toBeVisible();
  for (const width of [320, 390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 780 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Account has horizontal overflow at ${width}px`);
  }
  await page.setViewportSize({ width: 320, height: 780 });
  await enroll(page, 'Олена', alice, true);
  await page.reload();
  await expect(heading(page, 'Підтвердь електронну пошту')).toBeVisible();
  await expect(button(page, /Повторити через \d+ с/)).toBeDisabled();
  await button(page, 'Перевірити підтвердження').click();
  await expect(page.getByText('Пошта ще не підтверджена.', { exact: false })).toBeVisible();
  await applyActionCode(actionAuth, await codeFor(alice, 'VERIFY_EMAIL'));
  await button(page, 'Перевірити підтвердження').click();
  await expect(page.getByText('Електронну пошту підтверджено', { exact: true })).toBeVisible();

  await button(page, 'Перевірити гостьові дані').click();
  await expect(page.getByText(/Групи запасів: [1-9]/)).toBeVisible();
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
  await expect(offlinePage.getByText('Показано 24 із 300 рецептів')).toBeVisible();
  await offlinePage.goto(origin + '/pantry');
  await emptyPantry(offlinePage);
  await offline.close();

  assert.deepEqual(errors, []);

  console.log('Production browser flow passed: configuration, auth lifecycle, guest data, UID isolation, multi-tab, themes and languages.');
} finally {
  await browser?.close();
  await deleteApp(app);
  await new Promise((resolve) => server.httpServer.close(resolve));
}
