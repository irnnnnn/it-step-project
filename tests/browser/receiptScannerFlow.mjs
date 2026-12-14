// Receipt scanner, guest mode on the built app: pasted text and a real photo recognised by local OCR,
// review edits, unit warning, non-food exclusion, separate lots, double-click and repeated-import protection,
// cancellation, file validation, and no request leaving the site.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, expect } from 'playwright/test';
import { preview } from 'vite';

const atb = readFileSync('tests/fixtures/receipts/atb-style.txt', 'utf8');
const server = await preview({ build: { outDir: process.env.SMAKOTA_AUDIT_DIST ?? 'dist' }, preview: { host: '127.0.0.1', port: 0 } });
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
const errors = [];
const external = [];
const watch = (page) => {
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:') && !url.startsWith('https://fonts.')) external.push(url);
  });
};
const seed = {
  selectedStoreId: 'atb', pantryStock: { milk: { quantity: 1000, unit: 'ml' } },
  pantryDetails: { milk: { ingredientId: 'milk', name: null, stock: { quantity: null, unit: null }, expiresOn: '2026-12-20', openedOn: null } },
};
const init = (language, theme) => (data) => {
  if (localStorage.getItem('smakota-cart')) return;
  localStorage.setItem('smakota-lang', data.language);
  localStorage.setItem('smakota-theme', data.theme);
  localStorage.setItem('smakota-cart', JSON.stringify({ version: 5, data: data.seed }));
};

try {
  // 1. Pasted text, desktop, light theme, Ukrainian.
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
  await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  const page = await context.newPage();
  watch(page);
  await page.clock.setFixedTime(new Date('2026-12-14T12:00:00Z'));
  await page.addInitScript(init(), { seed, language: 'uk', theme: 'light' });
  await page.goto(origin + '/pantry');
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('smakota-cart')).data);
  const lotsBefore = Object.keys((await saved()).pantryLots ?? {}).length;

  await page.getByRole('button', { name: 'Сканувати чек' }).click();
  const dialog = page.getByRole('dialog', { name: 'Сканувати чек' });
  await expect(dialog.getByText(/не надсилаємо й не зберігаємо/)).toBeVisible();
  await dialog.getByText('Вставити текст чека').click();
  await dialog.getByRole('textbox', { name: 'Текст чека' }).fill(atb);
  await dialog.getByRole('button', { name: 'Розібрати текст' }).click();

  const purchases = dialog.getByRole('list', { name: 'Розпізнані покупки' });
  await expect(purchases.getByRole('listitem')).toHaveCount(5);
  await expect(dialog.getByText('Не продукти — не додаються до холодильника')).toBeVisible();
  await expect(dialog.getByText('ПАКЕТ МАЙКА')).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: 'Продукт у запасах · ФІЛЕ КУР ОХОЛ' })).toHaveValue('chicken_fillet');
  await expect(dialog.getByRole('combobox', { name: 'Продукт у запасах · ЯЙЦЯ С1 10ШТ' })).toHaveValue('eggs');
  const eggs = () => dialog.getByRole('spinbutton', { name: 'Кількість · ЯЙЦЯ С1 10ШТ' });
  const sourCream = purchases.getByRole('listitem').filter({ has: page.getByRole('textbox', { name: 'Назва · СМЕТАНА 15% 350Г' }) });
  await expect(eggs()).toHaveValue('');
  await eggs().fill('10');
  await dialog.getByRole('checkbox', { name: 'Додати до запасів · ЯЙЦЯ С1 10ШТ' }).check();
  await sourCream.getByRole('checkbox', { name: 'Кількість невідома' }).check();
  await expect(dialog.getByRole('spinbutton', { name: 'Кількість · КАРТОПЛЯ ВАГ' })).toHaveValue('1.456');
  await expect(dialog.getByLabel('Дата покупки')).toHaveValue('2026-12-13');
  // Milk is printed in grams; the pantry keeps millilitres. The app warns and does not convert by itself.
  const milk = purchases.getByRole('listitem').filter({ has: page.getByRole('textbox', { name: 'Назва · МОЛОКО 2.5% 900Г' }) });
  await expect(milk.getByText(/обліковуються в «мл»/)).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: 'Одиниця · МОЛОКО 2.5% 900Г' })).toHaveValue('g');
  await dialog.getByRole('combobox', { name: 'Одиниця · МОЛОКО 2.5% 900Г' }).selectOption('ml');
  await expect(milk.getByText(/обліковуються в «мл»/)).toHaveCount(0);
  // No invented expiry dates: every field starts empty.
  await expect(dialog.getByLabel('Термін придатності · СМЕТАНА 15% 350Г')).toHaveValue('');
  await dialog.getByLabel('Термін придатності · СМЕТАНА 15% 350Г').fill('2026-12-24');
  // Remove a wrong line and add a missed one by hand.
  await dialog.getByRole('button', { name: 'Видалити позицію · КАРТОПЛЯ ВАГ' }).click();
  await dialog.getByRole('button', { name: 'Додати пропущену позицію' }).click();
  await expect(dialog.getByText('Виправте позначені позиції.')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Назва · Нова позиція' }).fill('Хліб домашній');
  const manual = purchases.getByRole('listitem').filter({ has: page.getByRole('textbox', { name: 'Назва · Хліб домашній' }) });
  await manual.getByRole('button', { name: 'Пошук у каталозі' }).click();
  await manual.getByRole('searchbox').fill('бульба');
  await expect(manual.getByRole('combobox', { name: /Продукт у запасах/ }).locator('option[value="potato"]')).toHaveCount(1);
  await manual.getByRole('button', { name: 'Пошук у каталозі' }).click();
  await dialog.getByRole('spinbutton', { name: 'Кількість · Хліб домашній' }).fill('1');
  // Nothing is stored before confirmation.
  assert.equal(Object.keys((await saved()).pantryLots ?? {}).length, lotsBefore);

  await dialog.getByRole('button', { name: 'Далі (5)' }).click();
  await expect(dialog.getByText('До запасів буде додано 5 нових партій', { exact: false })).toBeVisible();
  await dialog.getByRole('button', { name: 'Підтвердити й додати (5)' }).dblclick();
  await expect(dialog.getByText('Додано до запасів: 5 партій.')).toBeVisible();
  let data = await saved();
  const lots = Object.values(data.pantryLots);
  const milkLots = lots.filter((lot) => lot.ingredientId === 'milk');
  assert.equal(milkLots.length, 2, 'existing milk and the receipt milk are separate lots');
  assert.deepEqual(milkLots.map((lot) => lot.stock.quantity).sort((a, b) => a - b), [900, 1000]);
  assert.ok(milkLots.some((lot) => lot.expiresOn === '2026-12-20' && lot.stock.quantity === 1000), 'old lot expiry untouched');
  const fromReceipt = lots.filter((lot) => lot.acquiredOn === '2026-12-13');
  assert.equal(fromReceipt.length, 5);
  assert.ok(fromReceipt.every((lot) => /^purchase-[a-f0-9]{64}$/.test(lot.id) && lot.note === null));
  assert.equal(fromReceipt.find((lot) => lot.ingredientId === 'sour_cream').expiresOn, '2026-12-24');
  assert.deepEqual(fromReceipt.find((lot) => lot.ingredientId === 'sour_cream').stock, { quantity: null, unit: null });
  assert.equal(fromReceipt.find((lot) => lot.ingredientId === 'chicken_fillet').expiresOn, null);
  assert.deepEqual(fromReceipt.find((lot) => lot.ingredientId === 'chicken_fillet').stock, { quantity: 0.812, unit: 'kg' });
  assert.equal(fromReceipt.find((lot) => lot.ingredientId === null).name, 'Хліб домашній');
  assert.ok(!lots.some((lot) => lot.name === 'ПАКЕТ МАЙКА' || lot.ingredientId === 'potato'));
  assert.ok(!JSON.stringify(data).includes('307,74') && !JSON.stringify(data).includes('38.9'), 'no receipt prices stored');
  await dialog.getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByText('Покупки з чека додано до запасів · 5')).toBeVisible();
  await expect(page.getByText('Партій: 2', { exact: false }).first()).toBeVisible();
  await page.reload();
  assert.deepEqual(Object.values((await saved()).pantryLots).find((lot) => lot.ingredientId === 'sour_cream').stock,
    { quantity: null, unit: null });

  // 2. The same receipt again: detected, nothing added unless the user insists.
  await page.getByRole('button', { name: 'Сканувати чек' }).click();
  await dialog.getByText('Вставити текст чека').click();
  await dialog.getByRole('textbox', { name: 'Текст чека' }).fill(atb);
  await dialog.getByRole('button', { name: 'Розібрати текст' }).click();
  await eggs().fill('10');
  await dialog.getByRole('checkbox', { name: 'Додати до запасів · ЯЙЦЯ С1 10ШТ' }).check();
  await sourCream.getByRole('checkbox', { name: 'Кількість невідома' }).check();
  await dialog.getByRole('combobox', { name: 'Одиниця · МОЛОКО 2.5% 900Г' }).selectOption('ml');
  await dialog.getByRole('button', { name: /^Далі/ }).click();
  await dialog.getByRole('button', { name: /^Підтвердити й додати/ }).click();
  await expect(dialog.getByText('Цей чек уже імпортовано раніше', { exact: false })).toBeVisible();
  assert.equal(Object.keys((await saved()).pantryLots).length, lots.length);
  await dialog.getByRole('button', { name: 'Все одно додати ще раз' }).click();
  await expect(dialog.getByText('Додано до запасів: 5 партій.')).toBeVisible();
  assert.equal(Object.keys((await saved()).pantryLots).length, lots.length + 5);
  await dialog.getByRole('button', { name: 'Готово' }).click();
  await context.close();

  // 3. A photo on a phone, dark theme, English: local OCR, rotation, cancellation, file checks.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  await phone.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  const mobile = await phone.newPage();
  watch(mobile);
  await mobile.addInitScript(init(), { seed, language: 'en', theme: 'dark' });
  await mobile.goto(origin + '/pantry');
  const png = Buffer.from((await mobile.evaluate((text) => {
    const lines = text.split('\n');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    ctx.font = '26px "DejaVu Sans Mono", monospace';
    canvas.width = Math.ceil(Math.max(...lines.map((line) => ctx.measureText(line).width))) + 80;
    canvas.height = lines.length * 36 + 80;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#222'; ctx.font = '26px "DejaVu Sans Mono", monospace'; ctx.textBaseline = 'top';
    lines.forEach((line, index) => ctx.fillText(line, 40, 40 + index * 36));
    return canvas.toDataURL('image/png');
  }, atb)).split(',')[1], 'base64');

  await mobile.getByRole('button', { name: 'Scan a receipt' }).click();
  const scan = mobile.getByRole('dialog', { name: 'Scan a receipt' });
  const input = scan.getByTestId('receipt-file');
  await input.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(scan.getByRole('alert')).toHaveText('Use a JPEG, PNG or WebP photo.');
  await input.setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: png });
  await expect(scan.getByRole('img', { name: 'Receipt preview' })).toBeVisible();
  await scan.getByRole('button', { name: 'Rotate right' }).click();
  await expect(scan.getByRole('img', { name: 'Receipt preview' })).toHaveAttribute('style', /rotate\(90deg\)/);
  await scan.getByRole('button', { name: 'Rotate left' }).click();
  await scan.getByRole('button', { name: 'Recognise receipt' }).click();
  await scan.getByRole('button', { name: 'Cancel' }).click();
  await expect(scan.getByRole('alert')).toHaveText('Recognition cancelled.');
  await scan.getByRole('button', { name: 'Recognise receipt' }).click();
  await expect(scan.getByRole('list', { name: 'Recognised purchases' })).toBeVisible({ timeout: 90_000 });
  await expect(scan.getByRole('combobox', { name: /^Pantry ingredient · .*ФІЛЕ/ })).toHaveValue('chicken_fillet');
  await expect(scan.getByRole('combobox', { name: /^Pantry ingredient · ЯЙЦЯ/ })).toHaveValue('eggs');
  await expect(scan.getByText('Not food — not added to the pantry')).toBeVisible();
  const milkName = scan.getByRole('textbox', { name: /Name · .*МОЛОКО/ });
  await milkName.fill('Молоко перевірене');
  await scan.getByRole('button', { name: 'Retry locally' }).click();
  // A retry can yield fewer lines. The user chooses whether to replace the reviewed draft.
  await expect(scan.getByRole('button', { name: 'Keep current edits' })).toBeVisible({ timeout: 60_000 });
  await scan.getByRole('button', { name: 'Keep current edits' }).click();
  await expect(scan.getByRole('textbox', { name: 'Name · Молоко перевірене' })).toHaveValue('Молоко перевірене');
  const bounds = await scan.evaluate((modal) => ({ right: modal.getBoundingClientRect().right, width: document.documentElement.clientWidth }));
  assert.ok(bounds.right <= bounds.width + 1, JSON.stringify(bounds));
  await mobile.screenshot({ path: 'screenshots/receipt-review-mobile-dark.png' });
  await scan.getByRole('button', { name: 'Close dialog' }).click();
  await expect(scan).toBeHidden();
  await phone.close();

  assert.deepEqual(errors, []);
  assert.deepEqual(external, [], 'nothing is sent to other sites');
  console.log('receipt scanner flow: ok');
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
