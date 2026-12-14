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
const menuWeek = '2026-12-07';
const borscht = 'Український домашній борщ';
const potatoes = 'Запечена картопля з курячим філе та часником';
const snapshot = (version, data) => JSON.stringify({ version, data });
const button = (scope, name) => scope.getByRole('button', { name, exact: typeof name === 'string' });
const planner = (data) => snapshot(4, {
  selectedDays: ['mon', 'tue', 'wed'], selectedMeals: ['lunch', 'dinner'], selectedAppliances: ['oven', 'stove'],
  hasSelectedAppliances: true, hasInitializedPlan: true, activeStep: 'summary', hasReachedSummary: true,
  menuWeek, legacyMenuWeek: menuWeek, weeklyBudget: 3000, ...data,
});
const cart = snapshot(5, { selectedStoreId: 'atb', pantryStock: { beetroot: { quantity: 300, unit: 'g' } } });
const entry = (id, day, meal, recipeId, servings, extra = {}) => ({ id, day, meal, recipeId, servings, source: 'manual', ...extra });
const storedMenu = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('smakota-planner')).data.menuEntries);
const storedPlanner = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('smakota-planner')).data);

async function setup({ menu, diners = { adults: 2, children: 0 }, width = 390, language = 'uk', theme = 'light' }) {
  await activeContext?.close();
  const localStorage = [{ name: 'smakota-lang', value: language }, { name: 'smakota-theme', value: theme },
    { name: 'smakota-planner', value: planner({ menuEntries: menu, diners }) }, { name: 'smakota-cart', value: cart }];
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
  await page.goto(`${origin}/menu`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: language === 'uk' ? 'Моє меню' : 'My Menu', exact: true })).toBeVisible();
  return page;
}

async function noHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 1, `horizontal overflow ${overflow}px`);
}

// WebKit runs wherever Playwright installed it (CI installs both engines); a local machine may only have Chromium.
const engines = [['Chromium', () => chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE })]];
if (existsSync(webkit.executablePath())) engines.push(['WebKit', () => webkit.launch()]);
else console.log('WebKit is not installed here; the family planner flow runs in Chromium only.');

try {
  for (const [engineName, launch] of engines) {
    browser = await launch();

    // 4 servings of borscht cooked on Monday for Monday and Tuesday: one cooking, removal offers both outcomes.
    {
      const menu = [entry('cook', 'mon', 'dinner', 'ukrainian-borscht', 2), entry('eat', 'tue', 'dinner', 'ukrainian-borscht', 2, { leftoverOf: 'cook' }),
        entry('other', 'wed', 'dinner', 'roasted-chicken-potatoes', 2)];
      const page = await setup({ menu, width: 1280 });
      await expect(page.getByText('Приготувати · 4 порції')).toBeVisible();
      await expect(page.getByText('З готової партії')).toBeVisible();
      await expect(button(page, `Замінити страву · ${borscht}`)).toHaveCount(0);
      await button(page, `Видалити страву · ${borscht}`).first().click();
      const dialog = page.getByRole('dialog', { name: `Видалити «${borscht}»?` });
      await expect(dialog).toContainText('Готових порцій в інші дні: 1');
      await button(dialog, 'Скасувати').click();
      assert.deepEqual(await storedMenu(page), menu);
      await button(page, `Видалити страву · ${borscht}`).first().click();
      await button(page.getByRole('dialog'), 'Залишити порції').click();
      await expect(page.getByText('Страву видалено.')).toBeVisible();
      const kept = await storedMenu(page);
      assert.deepEqual(kept.map(({ id, leftoverOf }) => [id, leftoverOf]), [['eat', undefined], ['other', undefined]]);
      await button(page, 'Скасувати зміну').click();
      await expect(page.getByText('Зміну скасовано.')).toBeVisible();
      assert.deepEqual(await storedMenu(page), menu);
      await button(page, `Видалити страву · ${borscht}`).first().click();
      await button(page.getByRole('dialog'), 'Видалити разом із порціями').click();
      await expect(page.getByText('Страву видалено.')).toBeVisible();
      assert.deepEqual((await storedMenu(page)).map(({ id }) => id), ['other']);
    }

    // Replacing one dinner keeps the rest; quick servings and clearing a day need no rebuild and ask before deleting.
    {
      const menu = [entry('a', 'mon', 'dinner', 'roasted-chicken-potatoes', 2, { source: 'automatic' }),
        entry('b', 'tue', 'dinner', 'ukrainian-borscht', 2), entry('c', 'wed', 'lunch', 'ukrainian-borscht', 3, { pinned: true })];
      const page = await setup({ menu, width: 1280 });
      await button(page, `Замінити страву · ${potatoes}`).click();
      await expect(page.getByText(/Страву замінено на «.+»\. Інші страви тижня не змінено\./)).toBeVisible();
      const replaced = await storedMenu(page);
      assert.notEqual(replaced[0].recipeId, 'roasted-chicken-potatoes');
      assert.deepEqual([replaced[0].id, replaced[0].day, replaced[0].meal, replaced[0].servings], ['a', 'mon', 'dinner', 2]);
      assert.deepEqual(replaced.slice(1), menu.slice(1));
      await button(page, `Більше порцій · ${borscht}`).first().click();
      await expect.poll(async () => (await storedMenu(page))[1].servings).toBe(3);
      await button(page, 'Очистити день · Вівторок').click();
      const dialog = page.getByRole('dialog', { name: 'Очистити вівторок?' });
      await expect(dialog).toContainText('Буде видалено страв: 1');
      await button(dialog, 'Очистити день').click();
      await expect(page.getByText('День очищено.')).toBeVisible();
      assert.deepEqual((await storedMenu(page)).map(({ id }) => id), ['a', 'c']);
    }

    // A people-count change proposes recalculation and never changes the menu without confirmation.
    {
      const menu = [entry('a', 'mon', 'dinner', 'roasted-chicken-potatoes', 2), entry('b', 'tue', 'dinner', 'ukrainian-borscht', 2),
        entry('c', 'wed', 'dinner', 'ukrainian-borscht', 6)];
      const page = await setup({ menu, diners: { adults: 4, children: 0 } });
      const notice = page.getByText(/Зараз планується 4 порції на прийом їжі, а більшість страв цього тижня — на 2 порції/);
      await expect(notice).toBeVisible();
      assert.deepEqual(await storedMenu(page), menu);
      await button(page, 'Перерахувати меню').click();
      const dialog = page.getByRole('dialog', { name: 'Порції в меню' });
      await expect(dialog.getByRole('checkbox')).toHaveCount(3);
      await expect(dialog.getByRole('checkbox').nth(2)).not.toBeChecked();
      await expect(dialog.getByText('Оцінка після зміни', { exact: false })).toBeVisible();
      await button(dialog, 'Застосувати (2)').click();
      await expect(page.getByText('Порції оновлено. Покупки й вартість перераховано.')).toBeVisible();
      assert.deepEqual((await storedMenu(page)).map(({ servings }) => servings), [4, 4, 6]);
      await expect(notice).toHaveCount(0);
      await noHorizontalOverflow(page);
      // One-off planning strategies do not change the synced preference.
      await page.getByText('Налаштування автопідбору', { exact: true }).click();
      await page.getByRole('combobox', { name: 'Режим меню' }).selectOption('pantry');
      await expect(page.getByText(/Спершу страви з наявних продуктів/)).toBeVisible();
      assert.equal((await storedPlanner(page)).menuPreferences.mode, 'balanced');
    }

    // Keeping the previous servings hides the proposal; the weekly budget separates its parts in English and dark mode.
    {
      const menu = [entry('a', 'mon', 'dinner', 'ukrainian-borscht', 2), entry('b', 'tue', 'dinner', 'ukrainian-borscht', 2, { leftoverOf: 'a' })];
      const page = await setup({ menu, diners: { adults: 3, children: 0 }, language: 'en', theme: 'dark' });
      await button(page, 'Keep as is').click();
      await expect(page.getByText(/You now plan/)).toHaveCount(0);
      assert.deepEqual(await storedMenu(page), menu);
      await page.getByText('Weekly budget breakdown', { exact: true }).click();
      const budget = page.getByTestId('menu-weekly-budget');
      for (const label of ['Ingredients for all dishes', 'Missing ingredients', 'Packs to buy', 'Budget remaining']) {
        await expect(budget.getByText(label, { exact: true })).toBeVisible();
      }
      await expect(budget).toContainText('Only the missing quantity — pantry stock subtracted once');
      await expect(budget).toContainText('prices are approximate');
      await noHorizontalOverflow(page);
      await page.setViewportSize({ width: 320, height: 760 });
      await noHorizontalOverflow(page);
    }

    assert.deepEqual(errors, []);
    await activeContext?.close();
    activeContext = undefined;
    await browser.close();
    browser = undefined;
    console.log(`Family meal planner flow passed in ${engineName}.`);
  }
} finally {
  await activeContext?.close();
  await browser?.close();
  await server?.close();
}
