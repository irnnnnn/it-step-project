import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium, expect as playwrightExpect, webkit } from 'playwright/test';
import { preview } from 'vite';

const expect = playwrightExpect.configure({ timeout: 15000 });
const server = process.env.SMAKOTA_URL ? undefined : await preview({
  build: { outDir: process.env.SMAKOTA_AUDIT_DIST ?? 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
});
const origin = process.env.SMAKOTA_URL ?? `http://127.0.0.1:${server.httpServer.address().port}`;
const errors = [];
let browser;
let activeContext;

// The app works in Kyiv calendar days; the flow plans for today so it runs on any date.
const dayMs = 86_400_000;
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date());
const weekdayIndex = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
const menuWeek = new Date(Date.parse(`${today}T00:00:00Z`) - weekdayIndex * dayMs).toISOString().slice(0, 10);
const dayIds = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const todayId = dayIds[weekdayIndex];
const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - dayMs).toISOString().slice(0, 10);
const longAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 6 * dayMs).toISOString().slice(0, 10);
const borscht = 'Український домашній борщ';
const borschtEn = 'Traditional Ukrainian Borscht';
const snapshot = (version, data) => JSON.stringify({ version, data });
const button = (scope, name) => scope.getByRole('button', { name, exact: typeof name === 'string' });
const storedCart = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('smakota-cart')).data);
const storedMenu = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('smakota-planner')).data.menuEntries);
const planner = (menuEntries) => snapshot(4, {
  selectedDays: dayIds, selectedMeals: ['lunch', 'dinner'], selectedAppliances: ['oven', 'stove'], hasSelectedAppliances: true,
  hasInitializedPlan: true, activeStep: 'summary', hasReachedSummary: true, menuWeek, legacyMenuWeek: menuWeek, weeklyBudget: 3000, menuEntries,
});
const stamp = `${today}T08:00:00.000Z`;
const dish = (id, fields) => ({ id, recipeId: null, name: null, servings: 2, cookedOn: today, expiresOn: null, storage: 'fridge', cookingId: null,
  createdAt: stamp, updatedAt: stamp, ...fields });

async function setup({ route, menu = [], cart = {}, width = 390, language = 'uk', theme = 'light' }) {
  await activeContext?.close();
  const localStorage = [{ name: 'smakota-lang', value: language }, { name: 'smakota-theme', value: theme },
    { name: 'smakota-planner', value: planner(menu) },
    { name: 'smakota-cart', value: snapshot(6, { selectedStoreId: 'atb', pantryStock: { beetroot: { quantity: 1, unit: 'kg' } }, ...cart }) }];
  const context = await browser.newContext({
    viewport: { width, height: 860 }, isMobile: width < 700, hasTouch: width < 700, reducedMotion: 'reduce',
    storageState: { cookies: [], origins: [{ origin, localStorage }] },
  });
  activeContext = context;
  await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (error) => errors.push(`${page.url()} · ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(`${page.url()} · ${message.type()}: ${message.text()}`);
  });
  await page.goto(`${origin}${route}`, { waitUntil: 'domcontentloaded' });
  return page;
}

async function noHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 1, `horizontal overflow ${overflow}px`);
}

const engines = [['Chromium', () => chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE })]];
if (existsSync(webkit.executablePath())) engines.push(['WebKit', () => webkit.launch()]);
else console.log('WebKit is not installed here; the smart leftovers flow runs in Chromium only.');

try {
  for (const [engineName, launch] of engines) {
    browser = await launch();

    // Cook 4 servings, keep 2: ingredients are deducted once; eating and undoing never touches the pantry again.
    {
      const page = await setup({ route: '/menu', menu: [{ id: 'cook', day: todayId, meal: 'dinner', recipeId: 'ukrainian-borscht', servings: 4, source: 'manual' }] });
      await expect(page.getByRole('heading', { name: 'Моє меню', exact: true })).toBeVisible();
      await button(page, `Позначити приготованим · ${borscht}`).click();
      const form = page.getByRole('dialog');
      await form.getByRole('spinbutton', { name: 'Порцій залишити' }).fill('2');
      await expect(form.getByText(/З'їдено зараз: 2, на потім: 2/)).toBeVisible();
      await expect(form.getByRole('combobox', { name: 'Де зберігати' })).toHaveValue('fridge');
      await button(form, 'Підтвердити приготування').click();
      await expect(page.getByText('Страву позначено приготованою. Покупки оновлено.')).toBeVisible();
      const cooked = await storedCart(page);
      assert.equal(cooked.cookingHistory.length, 1);
      assert.equal(cooked.cookingHistory[0].servings, 4);
      assert.equal(cooked.preparedDishes.length, 1);
      assert.deepEqual([cooked.preparedDishes[0].servings, cooked.preparedDishes[0].expiresOn, cooked.preparedDishes[0].cookingId],
        [2, null, cooked.cookingHistory[0].id], 'no expiry date is invented');
      const deducted = cooked.pantryStock.beetroot;
      assert.ok(!deducted || deducted.quantity < 1, 'the cooked batch used the beetroot once');

      await page.goto(`${origin}/pantry`, { waitUntil: 'domcontentloaded' });
      const useFirst = page.getByRole('region', { name: 'Використати першими' });
      await expect(useFirst.getByText(borscht)).toBeVisible();
      await expect(useFirst.getByText(/Готова страва · порцій: 2/)).toBeVisible();
      const prepared = page.getByRole('region', { name: 'Готові страви' });
      await button(prepared, `Використати · ${borscht}`).click();
      const use = page.getByRole('dialog', { name: 'Використати або списати' });
      await expect(use.getByRole('spinbutton', { name: 'Порцій' })).toHaveValue('1');
      await button(use, 'Підтвердити').click();
      await expect(page.getByText(`Позначено зʼїденим: ${borscht} · 1`)).toBeVisible();
      await expect(prepared.getByText(/Порцій: 1/)).toBeVisible();
      assert.deepEqual((await storedCart(page)).pantryStock, cooked.pantryStock, 'eating leftovers deducts nothing');
      await button(page, 'Скасувати').click();
      await expect(prepared.getByText(/Порцій: 2/)).toBeVisible();
      const undone = await storedCart(page);
      assert.equal(undone.preparedUses.length, 1);
      assert.equal(undone.preparedUses[0].reversed, true);
      assert.deepEqual(undone.pantryStock, cooked.pantryStock);

      // A dish without a catalog recipe, added by hand, survives a reload.
      await button(prepared, 'Додати готову страву').click();
      const add = page.getByRole('dialog', { name: 'Додати готову страву' });
      await add.getByRole('textbox', { name: 'Назва страви' }).fill('Вареники від бабусі');
      await add.getByRole('spinbutton', { name: 'Порцій' }).fill('3');
      await add.getByRole('combobox', { name: 'Де зберігається' }).selectOption('freezer');
      await expect(add.getByText(/Загальна порада, не дата вашої страви/)).toBeVisible();
      await button(add, 'Зберегти').click();
      await expect(prepared.getByText('Вареники від бабусі')).toBeVisible();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('region', { name: 'Готові страви' }).getByText('Вареники від бабусі')).toBeVisible();
      await expect(page.getByRole('region', { name: 'Готові страви' }).getByText(/морозильник/)).toBeVisible();
      await noHorizontalOverflow(page);
    }

    // Ready food planned for a meal: nothing to buy, never more than is left, and removing the meal keeps the stock.
    {
      const cart = { preparedDishes: [
        dish('00000000-0000-4000-8000-000000000001', { recipeId: 'ukrainian-borscht', cookedOn: yesterday }),
        dish('00000000-0000-4000-8000-000000000002', { name: 'Old stew', cookedOn: longAgo, expiresOn: yesterday }),
      ], preparedUses: [] };
      const page = await setup({ route: '/menu', cart, width: 1280, language: 'en', theme: 'dark' });
      await expect(page.getByRole('heading', { name: 'My Menu', exact: true })).toBeVisible();
      const slot = page.getByRole('region', { name: new RegExp(`· Lunch$`) }).nth(weekdayIndex);
      await button(slot, /Add from the fridge/).click();
      const dialog = page.getByRole('dialog', { name: 'Add a prepared dish from the fridge' });
      await expect(dialog.getByText(borschtEn)).toBeVisible();
      await expect(dialog.getByText('Old stew')).toHaveCount(0);
      await expect(dialog.getByText('2 free')).toBeVisible();
      await dialog.getByRole('spinbutton', { name: 'Servings' }).fill('3');
      await expect(button(dialog, 'Add to menu')).toBeDisabled();
      await dialog.getByRole('spinbutton', { name: 'Servings' }).fill('2');
      await button(dialog, 'Add to menu').click();
      await expect(page.getByText('Prepared dish added to the menu. Shopping is unchanged.')).toBeVisible();
      await expect(page.getByText('From the fridge · nothing to buy')).toBeVisible();
      const [planned] = await storedMenu(page);
      assert.equal(planned.leftoverOf, 'prepared-00000000-0000-4000-8000-000000000001');
      assert.equal(planned.servings, 2);
      await expect(button(page, /Add from the fridge/)).toHaveCount(0);
      await button(page, `Mark as eaten · ${borschtEn}`).click();
      await expect(page.getByText(`Marked as eaten: ${borschtEn}`)).toBeVisible();
      await expect(page.getByText('Eaten · from the fridge')).toBeVisible();
      const eaten = await storedCart(page);
      assert.deepEqual(eaten.preparedUses.map(({ servings, entryId, reversed }) => [servings, entryId, reversed]), [[2, planned.id, false]]);
      await button(page, `Remove dish · ${borschtEn}`).click();
      await expect(page.getByText('From the fridge · nothing to buy')).toHaveCount(0);
      assert.equal((await storedCart(page)).preparedDishes.length, 2, 'removing a planned meal never deletes the prepared stock');
      await noHorizontalOverflow(page);

      // The expired dish sits apart in the fridge and can only be written off.
      await page.goto(`${origin}/pantry`, { waitUntil: 'domcontentloaded' });
      const useFirst = page.getByRole('region', { name: 'Use first' });
      await useFirst.getByText(/Expired \(1\) — not for cooking/).click();
      await button(useFirst, 'Write off · Old stew').click();
      const writeOff = page.getByRole('dialog', { name: 'Use or write off' });
      await expect(writeOff.getByRole('radio', { name: 'Eaten' })).toBeDisabled();
      await expect(writeOff.getByRole('radio', { name: 'Write off' })).toBeChecked();
      await button(writeOff, 'Confirm').click();
      await expect(page.getByText('Written off: Old stew · 2')).toBeVisible();
      await page.setViewportSize({ width: 320, height: 760 });
      await noHorizontalOverflow(page);
    }

    assert.deepEqual(errors, []);
    await activeContext?.close();
    activeContext = undefined;
    await browser.close();
    browser = undefined;
    console.log(`Smart leftovers flow passed in ${engineName}.`);
  }
} finally {
  await activeContext?.close();
  await browser?.close();
  await server?.close();
}
