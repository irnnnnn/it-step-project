import assert from 'node:assert/strict';
import { chromium, expect as playwrightExpect, webkit } from 'playwright/test';
import { preview } from 'vite';

// Smart shopping list 2.0: store mode with progress, actual prices on their basis, unknown prices, finishing the trip
// with independent lots, excluded household goods, a guarded double submit, purchase history and a new list from it.
const expect = playwrightExpect.configure({ timeout: 15000 });
const server = await preview({ build: { outDir: process.env.SMAKOTA_AUDIT_DIST ?? 'dist' }, preview: { host: '127.0.0.1', port: 0 } });
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const engines = process.env.SMAKOTA_TEST_WEBKIT === '1' ? [chromium, webkit] : [chromium];
const errors = [];
const button = (scope, name) => scope.getByRole('button', { name, exact: typeof name === 'string' });
const cart = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('smakota-cart')).data);
const chickenName = 'Філе курчат-бройлерів Чебатурочка охолоджене';
const eggsName = 'Яйце куряче 10 шт Своя лінія 1 категорія фас';
const oldLot = { id: 'chicken-old', ingredientId: 'chicken_fillet', name: null, stock: { quantity: 400, unit: 'g' },
  acquiredOn: '2026-12-01', expiresOn: '2026-12-15', openedOn: null, createdAt: null, updatedAt: null, note: null };
const seed = JSON.stringify({ version: 6, data: {
  selectedStoreId: 'atb', pantryLots: { [oldLot.id]: oldLot },
  entries: { chicken_fillet: { quantity: 1, amount: { value: 1000, unit: 'g' } }, eggs: { quantity: 2, amount: { value: 20, unit: 'piece' } } },
  customItems: [{ id: 'soap', name: 'Мило', category: 'Інше', quantity: 2, checked: false },
    { id: 'bags', name: 'Пакети для сміття', category: 'Інше', quantity: 1, checked: false }],
} });
const planner = JSON.stringify({ version: 2, data: { selectedDays: ['mon'], selectedMeals: ['dinner'], weeklyBudget: 600 } });

async function noHorizontalScroll(page, width) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
}

for (const engine of engines) {
  const browser = await engine.launch(engine === chromium ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
  try {
    const context = await browser.newContext({
      viewport: { width: 320, height: 760 }, isMobile: engine === chromium, hasTouch: true, colorScheme: 'dark', reducedMotion: 'reduce',
      storageState: { cookies: [], origins: [{ origin, localStorage: [{ name: 'smakota-lang', value: 'uk' }, { name: 'smakota-theme', value: 'dark' },
        { name: 'smakota-cart', value: seed }, { name: 'smakota-planner', value: planner }] }] },
    });
    await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (error) => errors.push(`${engine.name()} · ${error.message}`));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(`${engine.name()} · ${message.text()}`); });
    await page.clock.setFixedTime(new Date('2026-12-13T10:00:00Z'));
    await page.goto(origin + '/shopping-list');

    // Store mode: large check boxes, progress and remaining items first.
    await button(page, 'У магазині').click();
    const progress = page.getByRole('progressbar', { name: 'Прогрес покупок' });
    await expect(progress).toHaveAttribute('aria-valuenow', '0');
    await expect(page.getByRole('status').filter({ hasText: 'Придбано 0 із 4' })).toBeVisible();
    const chicken = page.getByRole('checkbox', { name: chickenName });
    assert.ok((await chicken.boundingBox()).height >= 32, 'the check box is large enough for one-handed use');
    // The line moves to the purchased section, so it is tapped rather than checked in place.
    await chicken.click();
    await expect(progress).toHaveAttribute('aria-valuenow', '25');
    const bought = page.locator('details').filter({ hasText: 'Придбане (1)' });
    await expect(bought.getByRole('checkbox', { name: chickenName })).toBeChecked();
    await expect(page.getByText('Залишилося купити: 3', { exact: true })).toBeVisible();

    // Actual price for the whole line.
    await button(page, `Фактична ціна · ${chickenName}`).click();
    await page.getByRole('textbox', { name: `Фактична ціна, ₴ · ${chickenName}` }).fill('199,90');
    await button(page, 'Зберегти ціну').click();
    await expect(bought.getByText('Сплачено 199,9 ₴', { exact: true })).toBeVisible();

    // A price per piece is multiplied once by the 20 eggs bought and stored as the line total.
    await page.getByRole('checkbox', { name: eggsName }).click();
    await button(page, `Фактична ціна · ${eggsName}`).click();
    await page.getByRole('textbox', { name: `Фактична ціна, ₴ · ${eggsName}` }).fill('6,5');
    await page.getByRole('combobox', { name: `Основа ціни · ${eggsName}` }).selectOption('piece');
    await expect(page.getByText('Разом за позицію: 130 ₴', { exact: true })).toBeVisible();
    await button(page, 'Зберегти ціну').click();
    await expect(page.getByText('Сплачено 130 ₴', { exact: true })).toBeVisible();
    const prices = (await cart(page)).actualPrices;
    assert.deepEqual(Object.values(prices).map(({ basis, priceKopecks, totalKopecks }) => [basis, priceKopecks, totalKopecks]).sort(),
      [['line', 19990, 19990], ['piece', 650, 13000]]);

    // A household item without a price stays an unknown price, not zero.
    await page.getByRole('checkbox', { name: 'Мило' }).click();
    const spending = page.getByRole('region', { name: 'Фактичні витрати' });
    await expect(spending).toContainText('329,9 ₴ · без ціни: 1');
    await expect(spending).toContainText('Залишок бюджету');
    // Adding an item does not leave store mode.
    await page.getByText('Додати власний товар', { exact: true }).click();
    await page.getByRole('textbox', { name: 'Назва товару' }).fill('Хліб');
    await button(page, 'Додати власну позицію').click();
    await expect(page.getByRole('status').filter({ hasText: 'Придбано 3 із 5' })).toBeVisible();
    await expect(button(page, 'У магазині')).toHaveAttribute('aria-pressed', 'true');
    await noHorizontalScroll(page, 320);

    // Check-offs and prices survive a reload.
    await page.reload();
    await expect(page.getByText('Сплачено 130 ₴', { exact: true })).toBeVisible();

    // Finish shopping: actual amount, purchase date, household goods excluded.
    await button(page, 'Перенести в запаси (3)').click();
    const dialog = page.getByRole('dialog', { name: 'Перенести покупки в запаси' });
    await dialog.getByLabel('Дата покупки', { exact: true }).fill('2026-12-12');
    await dialog.getByRole('spinbutton', { name: `Придбано · ${chickenName}` }).fill('950');
    await dialog.getByRole('checkbox', { name: 'Не переносити · Мило' }).check();
    await expect(dialog.getByRole('combobox', { name: 'Продукт у запасах · Мило' })).toHaveCount(0);
    await expect(dialog).toContainText('До запасів: 2 · Без перенесення: 1 · Залишиться у списку: 0');
    await noHorizontalScroll(page, 320);
    await expect(button(dialog, 'Підтвердити перенесення (2)')).toBeEnabled();
    // Two submits in the same moment, like a double tap: the trip and its lots are saved once.
    await dialog.locator('form').evaluate((form) => { form.requestSubmit(); form.requestSubmit(); });
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: 'Перенесено в запаси · 2 поз. · без перенесення: 1' })).toBeVisible();
    const finished = await cart(page);
    const lots = Object.values(finished.pantryLots);
    assert.deepEqual(finished.pantryLots['chicken-old'], oldLot, 'the lot already in the fridge is not changed');
    assert.deepEqual(lots.filter(({ ingredientId }) => ingredientId === 'chicken_fillet').map(({ stock }) => stock.quantity).sort(), [400, 950]);
    assert.deepEqual(lots.filter(({ ingredientId }) => ingredientId === 'eggs').map(({ stock, acquiredOn }) => [stock.quantity, acquiredOn]), [[20, '2026-12-12']]);
    assert.equal(lots.length, 3);
    assert.equal(lots.some(({ name }) => name === 'Мило'), false);
    assert.equal(finished.shoppingTrips.length, 1);
    assert.deepEqual(finished.shoppingTrips[0].items.map(({ name, transferred, totalKopecks }) => [name, transferred, totalKopecks]).sort(),
      [[chickenName, true, 19990], [eggsName, true, 13000], ['Мило', false, null]].sort());
    assert.deepEqual(finished.actualPrices, {});
    assert.deepEqual(finished.customItems.map(({ name }) => name), ['Пакети для сміття', 'Хліб']);
    await expect(page.getByRole('checkbox', { name: chickenName })).toHaveCount(0);

    // History: date, store, total, unknown prices and transfer status. A new list never touches the pantry.
    await button(page, 'Огляд').click();
    const history = page.getByRole('region', { name: 'Історія покупок' });
    await expect(history).toContainText('12 грудня 2026 р. · АТБ');
    await expect(history).toContainText('Позицій: 3 · сплачено 329,9 ₴ · без ціни: 1 · Частково перенесено в запаси');
    await history.getByText('12 грудня 2026 р. · АТБ').click();
    await expect(history).toContainText('Мило × 2');
    await expect(history).toContainText('у запасах');
    await button(history, 'Створити список із цієї покупки').click();
    await expect(history.getByRole('status')).toHaveText('Додано до списку: 3');
    await page.reload();
    const repeated = await cart(page);
    assert.deepEqual(repeated.pantryLots, finished.pantryLots, 'repeating a past purchase never adds stock');
    assert.equal(repeated.shoppingTrips.length, 1);
    assert.equal(repeated.entries.chicken_fillet.quantity, 1);
    assert.equal(repeated.entries.eggs.quantity, 2);
    assert.deepEqual(repeated.customItems.map(({ name }) => name).sort(), ['Мило', 'Пакети для сміття', 'Хліб']);
    await noHorizontalScroll(page, 320);
    await context.close();
  } finally {
    await browser.close();
  }
}
server.httpServer.close();
assert.deepEqual(errors, []);
console.log(`Shopping list 2.0 browser flow passed (${engines.map((engine) => engine.name()).join(', ')}): store mode progress, actual prices per line and per piece, unknown prices, budget, finishing with independent lots, excluded household goods, guarded double submit, history and a new list from a past trip.`);
