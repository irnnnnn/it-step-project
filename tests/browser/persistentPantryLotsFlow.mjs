import assert from 'node:assert/strict';
import { chromium, expect, webkit } from 'playwright/test';
import { preview } from 'vite';
import { addSecondMilkLot, checkMilkLots, editMilkLot, firstMilkDates, milkCard, openMilkLots, secondMilkDates } from './pantryMilkScenario.mjs';

const server = await preview({ build: { outDir: process.env.SMAKOTA_AUDIT_DIST ?? 'dist' }, preview: { host: '127.0.0.1', port: 0 } });
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
const engine = process.env.SMAKOTA_PANTRY_BROWSER === 'webkit' ? webkit : chromium;
const browser = await engine.launch(engine === chromium ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  const seed = {
    selectedStoreId: 'atb', pantryStock: { milk: { quantity: 500, unit: 'ml' } },
    pantryDetails: { milk: { ingredientId: 'milk', name: null, stock: { quantity: null, unit: null }, expiresOn: '2026-12-13', openedOn: null } },
    customItems: [{ id: 'new-milk', name: 'Молоко з магазину', checked: true, checkedId: 'purchase-one', quantity: 1, category: 'Інше' }],
  };
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.clock.setFixedTime(new Date('2026-12-13T12:00:00Z'));
  await page.addInitScript((data) => {
    if (localStorage.getItem('smakota-cart')) return;
    localStorage.setItem('smakota-lang', 'uk');
    localStorage.setItem('smakota-theme', 'dark');
    localStorage.setItem('smakota-cart', JSON.stringify({ version: 5, data }));
  }, seed);
  await page.goto(origin + '/shopping-list');
  await page.getByRole('button', { name: /Перенести в запаси/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Перенести покупки в запаси' });
  await dialog.getByRole('combobox', { name: 'Продукт у запасах · Молоко з магазину' }).selectOption('milk');
  await dialog.getByRole('spinbutton', { name: 'Придбано · Молоко з магазину' }).fill('1000');
  await dialog.getByRole('combobox', { name: 'Одиниця · Молоко з магазину' }).selectOption('ml');
  await dialog.getByLabel('Термін придатності · Молоко з магазину', { exact: true }).fill('2026-12-30');
  await dialog.getByRole('button', { name: 'Підтвердити перенесення (1)' }).click();
  await expect(dialog).toBeHidden();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('smakota-cart')).data);
  await expect.poll(async () => (await saved()).pantryStock.milk.quantity).toBe(1500);
  await expect(page.getByRole('button', { name: /Перенести в запаси/ })).toHaveCount(0);
  await page.clock.setFixedTime(new Date('2026-12-14T12:00:00Z'));
  await page.goto(origin + '/pantry');
  await expect(page.getByText('Партій: 2 · Є прострочені', {exact:true})).toBeVisible();
  await page.getByRole('button', { name: 'Партії · Молоко' }).click();
  const lots = page.getByRole('dialog', { name: 'Партії · Молоко' });
  const animatedBounds = await lots.evaluate((modal) => {
    const popIn = modal.getAnimations().find((animation) => animation.animationName === 'modal-pop-in');
    if (popIn) { popIn.pause(); popIn.currentTime = 90; }
    const { left, right } = modal.getBoundingClientRect();
    popIn?.play();
    return { left, right, viewport: document.documentElement.clientWidth };
  });
  assert.ok(animatedBounds.left >= 0 && animatedBounds.right <= animatedBounds.viewport, JSON.stringify(animatedBounds));
  const expired = lots.getByRole('listitem').filter({ hasText: 'Термін минув · 2026-12-13' });
  const fresh = lots.getByRole('listitem').filter({ hasText: 'До 2026-12-30' });
  await expect(expired).toContainText('500 мл');
  await expect(fresh).toContainText('1000 мл');
  await fresh.getByRole('button', { name: 'Редагувати', exact: true }).click();
  await lots.getByLabel('Відкрито', { exact: true }).fill('2026-12-14');
  await lots.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(fresh).toContainText('Відкрито 2026-12-14');
  await fresh.getByRole('button', { name: 'Списати', exact: true }).click();
  await lots.getByLabel('Кількість · мл', { exact: true }).fill('100');
  await lots.getByRole('button', { name: 'Списати частину' }).click();
  await expect(fresh).toContainText('900 мл');
  await expired.getByRole('button', { name: 'Видалити', exact: true }).click();
  await lots.getByRole('button', { name: 'Підтвердити видалення' }).click();
  await expect(expired).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Партій: 1', {exact:true})).toBeVisible();
  assert.equal((await saved()).pantryStock.milk.quantity, 900);
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  await desktop.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  const manual = await desktop.newPage();
  manual.on('pageerror', (error) => errors.push(error.message));
  await manual.clock.setFixedTime(new Date('2026-12-14T09:00:00Z'));
  await manual.addInitScript((dates) => {
    if (localStorage.getItem('smakota-cart')) return;
    localStorage.setItem('smakota-lang', 'en');
    localStorage.setItem('smakota-theme', 'light');
    localStorage.setItem('smakota-cart', JSON.stringify({ version: 5, data: {
      selectedStoreId: 'atb', pantryStock: { milk: { quantity: 1, unit: 'l' } },
      pantryDetails: { milk: { ingredientId: 'milk', name: null, stock: { quantity: null, unit: null }, ...dates } },
    } }));
    localStorage.setItem('smakota-planner', JSON.stringify({ version: 4, data: {
      menuWeek: '2026-12-14', legacyMenuWeek: '2026-12-14', usePantryForPlan: true,
      menuEntries: [{ id: 'milk-dinner', source: 'manual', day: 'wed', meal: 'breakfast', recipeId: 'nalysnyky-cottage-cheese', servings: 15 }],
    } }));
  }, firstMilkDates);
  await manual.goto(origin + '/pantry');
  await expect(milkCard(manual, 'en')).toContainText('Lots: 1');
  await manual.getByRole('button', { name: 'Edit · Milk', exact: true }).click();
  await manual.getByRole('dialog', { name: 'Milk', exact: true }).getByRole('button', { name: 'Add lot', exact: true }).click();
  const addFromEdit = manual.getByRole('dialog', { name: 'Lots · Milk', exact: true });
  await expect(addFromEdit.getByRole('form', { name: 'New lot' }).getByLabel('Quantity', { exact: true })).toHaveValue('');
  await addFromEdit.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await expect(milkCard(manual, 'en')).toContainText('Lots: 1');
  const picker = await addSecondMilkLot(manual, 'en', async (catalog, search) => {
    await search.fill('Potato');
    await catalog.getByRole('checkbox', { name: 'Potatoes', exact: true }).check();
    await search.fill('Carrot');
    await catalog.getByRole('checkbox', { name: 'Carrots', exact: true }).check();
  });
  await expect(picker.getByText('Selected · 2', { exact: true })).toBeVisible();
  await picker.getByRole('button', { name: 'Add selected', exact: true }).click();
  await expect(picker).toBeHidden();
  await expect(manual.getByRole('button', { name: 'Lots · Potatoes', exact: true })).toBeVisible();
  await expect(manual.getByRole('button', { name: 'Lots · Carrots', exact: true })).toBeVisible();
  await expect(milkCard(manual, 'en')).toContainText('1.5 L');
  await expect(milkCard(manual, 'en')).toContainText('Next expiry · 2026-12-15');
  await expect(milkCard(manual, 'en')).toHaveCount(1);
  const manualLots = await openMilkLots(manual, 'en');
  await checkMilkLots(manualLots, 'en');
  await editMilkLot(manualLots, firstMilkDates.expiresOn, { quantity: '1.1' }, 'en');
  await expect(manualLots.getByRole('listitem').filter({ hasText: secondMilkDates.expiresOn })).toContainText('500 mL');
  await editMilkLot(manualLots, firstMilkDates.expiresOn, { quantity: '1' }, 'en');
  await checkMilkLots(manualLots, 'en');

  await manual.clock.setFixedTime(new Date('2026-12-16T09:00:00Z'));
  await manual.reload();
  await expect(milkCard(manual, 'en')).toContainText('1.5 L');
  await expect(milkCard(manual, 'en')).toContainText('Excluding expired · 1 L');
  await expect(milkCard(manual, 'en')).toContainText('Expired stock · 500 mL');
  await expect(milkCard(manual, 'en')).toContainText('Next expiry · 2026-12-26');
  await manual.goto(origin + '/menu');
  await manual.getByText('Ingredients needed for the week', { exact: true }).click();
  const milkNeed = manual.getByRole('listitem').filter({ hasText: 'Milk' }).filter({ hasText: 'Still needed' });
  await expect(milkNeed).toContainText('200 mL');
  assert.deepEqual(errors, []);
  console.log('Persistent pantry browser passed: legacy milk, checked purchase, expiry, opening, partial write-off, removal, exact manual milk case, bulk selection and dated menu shortage.');
} finally {
  await browser.close();
  server.httpServer.close();
}
