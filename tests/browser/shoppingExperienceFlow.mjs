import assert from 'node:assert/strict';
import { chromium, expect as playwrightExpect, webkit } from 'playwright/test';
import { preview } from 'vite';

// Shopping experience 2.1: the list comes before the store comparison, compact lines with details on request,
// pantry stock with an unknown amount (never treated as enough), store mode on the first screen, an accidental
// second tap, state after a reload and a transfer that cannot be repeated.
const expect = playwrightExpect.configure({ timeout: 15000 });
const server = await preview({ build: { outDir: process.env.SMAKOTA_AUDIT_DIST ?? 'dist' }, preview: { host: '127.0.0.1', port: 0 } });
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const engines = process.env.SMAKOTA_TEST_WEBKIT === '1' ? [chromium, webkit] : [chromium];
const errors = [];
const button = (scope, name) => scope.getByRole('button', { name, exact: typeof name === 'string' });
const cart = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('smakota-cart')).data);
const lot = (id, ingredientId, expiresOn) => ({ id, ingredientId, name: null, stock: { quantity: null, unit: null },
  acquiredOn: '2026-12-10', expiresOn, openedOn: null, createdAt: null, updatedAt: null, note: null });
const potatoLot = lot('potato-home', 'potato', '2026-12-30');
const chickenLot = lot('chicken-home', 'chicken_fillet', '2026-12-16');
const seed = JSON.stringify({ version: 6, data: { selectedStoreId: 'atb', pantryLots: { [potatoLot.id]: potatoLot, [chickenLot.id]: chickenLot } } });
const planner = JSON.stringify({ version: 2, data: {
  selectedDays: ['mon'], selectedMeals: ['dinner'], selectedAppliances: ['oven', 'stove'], hasSelectedAppliances: true,
  weeklyBudget: 1500, usePantryForPlan: true, menuWeek: '2026-12-14',
  menuEntries: [{ id: 'manual-1', recipeId: 'roasted-chicken-potatoes', day: 'mon', meal: 'dinner', servings: 4, source: 'manual' }],
} });
const noHorizontalScroll = async (page) =>
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), await page.evaluate(() => innerWidth));

for (const engine of engines) {
  const browser = await engine.launch(engine === chromium ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, isMobile: engine === chromium, hasTouch: true, reducedMotion: 'reduce',
      storageState: { cookies: [], origins: [{ origin, localStorage: [{ name: 'smakota-lang', value: 'uk' }, { name: 'smakota-theme', value: 'light' },
        { name: 'smakota-cart', value: seed }, { name: 'smakota-planner', value: planner }] }] },
    });
    await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (error) => errors.push(`${engine.name()} · ${error.message}`));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(`${engine.name()} · ${message.text()}`); });
    await page.clock.setFixedTime(new Date('2026-12-13T10:00:00Z'));
    await page.goto(origin + '/shopping-list');

    // Overview: the list starts on the first screen; the store cards open on request, and price coverage stays visible.
    const listHeading = page.getByRole('heading', { name: /^Позицій у списку: \d+$/ });
    await expect(listHeading).toBeVisible();
    assert.ok((await listHeading.boundingBox()).y < 844, 'the shopping list starts on the first screen');
    const comparison = page.getByRole('region', { name: 'Порівняння кошиків' });
    await expect(comparison).toContainText(/оцінено \d+ з \d+/);
    await expect(comparison.getByRole('button', { name: 'АТБ', exact: true })).toBeHidden();
    const stores = comparison.getByRole('button', { name: /^Магазини \(\d+\)$/ });
    await expect(stores).toHaveAttribute('aria-expanded', 'false');
    await stores.click();
    await expect(comparison.getByRole('button', { name: 'АТБ', exact: true })).toBeVisible();
    await button(comparison, 'Згорнути').click();
    await expect(comparison.getByRole('button', { name: 'АТБ', exact: true })).toBeHidden();

    // Unknown amounts at home are not enough: the lines still buy, and say why.
    const before = await cart(page);
    await expect(page.getByText('Є вдома, кількість не вказана', { exact: true })).toHaveCount(2);
    const potatoConfirm = button(page, 'Так, потрібно купити · Картопля');
    await potatoConfirm.click();
    await expect(page.getByText('Є вдома, кількість не вказана · купівлю підтверджено', { exact: true })).toBeVisible();
    await expect(potatoConfirm).toHaveCount(0);
    assert.deepEqual((await cart(page)).pantryLots, before.pantryLots, 'a confirmation never changes stock');

    // Compact lines: the calculation and the price source are one tap away.
    const firstDetails = page.getByRole('button', { name: /^Деталі · / }).first();
    await expect(firstDetails).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('link', { name: /^Знайти в магазині · / })).toHaveCount(0);
    await firstDetails.click();
    await expect(firstDetails).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('link', { name: /^Знайти в магазині · / })).toHaveCount(1);
    await expect(page.getByText('Залишиться з покупки', { exact: true }).first()).toBeVisible();
    await firstDetails.click();

    // Giving the remaining amount uses the existing lot: its dates stay, no lot is added, and the list recalculates.
    await button(page, 'Вказати залишок · Куряче філе').click();
    const lots = page.getByRole('dialog', { name: 'Партії · Куряче філе' });
    await button(lots, 'Редагувати').click();
    await lots.getByLabel('Кількість', { exact: true }).fill('5');
    await lots.getByLabel('Одиниця', { exact: true }).selectOption('kg');
    await button(lots, 'Зберегти').click();
    await expect(lots.getByText('5 кг', { exact: true })).toBeVisible();
    await expect(button(lots, 'Редагувати')).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(lots).toBeHidden();
    const specified = await cart(page);
    assert.equal(Object.keys(specified.pantryLots).length, 2, 'no lot is added');
    assert.deepEqual(specified.pantryLots[chickenLot.id].stock, { quantity: 5, unit: 'kg' });
    assert.equal(specified.pantryLots[chickenLot.id].expiresOn, chickenLot.expiresOn, 'the expiry date is kept');
    assert.deepEqual(specified.pantryLots[potatoLot.id], potatoLot);
    await expect(button(page, 'Вказати залишок · Куряче філе')).toHaveCount(0);
    await expect(page.getByText('Є вдома, кількість не вказана', { exact: true })).toHaveCount(0);
    await noHorizontalScroll(page);

    // The confirmation survives a reload.
    await page.reload();
    await expect(page.getByText('Є вдома, кількість не вказана · купівлю підтверджено', { exact: true })).toBeVisible();

    // Store mode: the first line is on the first screen, with a large check box and the progress above it.
    await button(page, 'У магазині').click();
    const progress = page.getByRole('progressbar', { name: 'Прогрес покупок' });
    await expect(progress).toHaveAttribute('aria-valuenow', '0');
    const boxes = page.getByRole('main').getByRole('checkbox');
    const total = await boxes.count();
    assert.ok(total >= 3, `the plan needs several lines (${total})`);
    const first = await boxes.first().boundingBox();
    assert.ok(first.y + first.height < 844 * 0.6, `the first line is near the top of the first screen (${Math.round(first.y)} px)`);
    assert.ok(first.height >= 32, 'the check box is large enough for one-handed use');
    await expect(page.getByLabel('Магазин для покупок')).toHaveValue('atb');

    // A double tap checks one line, even though the next line slides under the finger.
    const x = first.x + first.width / 2;
    const y = first.y + first.height / 2;
    await page.mouse.click(x, y);
    await page.mouse.click(x, y);
    await expect(page.getByRole('status').filter({ hasText: `Придбано 1 із ${total}` })).toBeVisible();
    await page.waitForTimeout(600);
    // A deliberate tap a moment later is not blocked.
    await boxes.filter({ hasNot: page.locator(':checked') }).first().click();
    await expect(page.getByRole('status').filter({ hasText: `Придбано 2 із ${total}` })).toBeVisible();
    await noHorizontalScroll(page);

    // State after a reload: still in the store, with the same lines checked.
    await page.reload();
    await expect(button(page, 'У магазині')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('status').filter({ hasText: `Придбано 2 із ${total}` })).toBeVisible();

    // Finish: each purchase is a new lot; the earlier lots and their dates are untouched; it cannot be repeated.
    await button(page, 'Перенести в запаси (2)').click();
    const dialog = page.getByRole('dialog', { name: 'Перенести покупки в запаси' });
    await expect(dialog).toContainText('Фактичну ціну не вказано');
    await expect(button(dialog, /^Підтвердити перенесення \(\d\)$/)).toBeEnabled();
    const [toPantry, , waiting] = (await dialog.getByText(/^До запасів: \d+ · Без перенесення: \d+ · Залишиться у списку: \d+$/).innerText())
      .match(/\d+/g).map(Number);
    assert.ok(toPantry >= 1, 'at least one purchase is ready to transfer');
    await dialog.locator('form').evaluate((form) => { form.requestSubmit(); form.requestSubmit(); });
    await expect(dialog).toBeHidden();
    const finished = await cart(page);
    assert.equal(finished.shoppingTrips.length, 1);
    assert.deepEqual(finished.pantryLots[potatoLot.id], potatoLot, 'the lot with an unknown amount is not overwritten');
    assert.deepEqual(finished.pantryLots[chickenLot.id], specified.pantryLots[chickenLot.id]);
    assert.equal(Object.keys(finished.pantryLots).length - 2, toPantry, 'each transferred purchase is its own lot');
    // Only a purchase that still needs an amount stays on the list, and only it can still be transferred.
    if (waiting) await expect(button(page, `Перенести в запаси (${waiting})`)).toBeVisible();
    else await expect(button(page, /^Перенести в запаси/)).toHaveCount(0);
    await page.reload();
    const reloaded = await cart(page);
    assert.deepEqual(reloaded.pantryLots, finished.pantryLots, 'a reload never adds stock again');
    assert.equal(reloaded.shoppingTrips.length, 1);
    await context.close();
  } finally {
    await browser.close();
  }
}
server.httpServer.close();
assert.deepEqual(errors, []);
console.log(`Shopping experience 2.1 browser flow passed (${engines.map((engine) => engine.name()).join(', ')}): list first with collapsible store comparison, compact lines with details, unknown pantry amounts confirmed or specified without changing lots or dates, store mode on the first screen, double-tap guard, reload and a transfer that is not repeated.`);
