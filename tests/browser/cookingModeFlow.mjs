import assert from 'node:assert/strict';
import { chromium, devices, expect as playwrightExpect, webkit } from 'playwright/test';
import { preview } from 'vite';

// Cooking mode 2.0: several named timers, signals that fire once, restore after reload, servings, prepared ingredients,
// step completion, finishing with a visible write-off, protection against a double write-off and an undo.
const expect = playwrightExpect.configure({ timeout: 15000 });
const server = process.env.SMAKOTA_URL ? undefined : await preview({
  build: { outDir: process.env.SMAKOTA_AUDIT_DIST ?? 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
});
const origin = process.env.SMAKOTA_URL ?? `http://127.0.0.1:${server.httpServer.address().port}`;
const engines = process.env.SMAKOTA_TEST_WEBKIT === '1' ? [chromium, webkit] : [chromium];
const errors = [];
const button = (scope, name) => scope.getByRole('button', { name, exact: typeof name === 'string' });
const stored = (page, key) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
const ragoutKey = 'smakota-cooking:vegetable-ragout';
const session = (page) => stored(page, ragoutKey).then((value) => value?.data);
const cart = (page) => stored(page, 'smakota-cart').then((value) => value.data);
const signals = (page) => page.evaluate(() => ({ ...window.__signals }));
const timerOf = (data, label) => Object.values(data.timers).find((timer) => timer.label === label);
const cartSnapshot = JSON.stringify({ version: 5, data: {
  selectedStoreId: 'atb',
  pantryStock: { potato: { quantity: 300, unit: 'g' }, carrot: { quantity: 450, unit: 'g' }, zucchini: { quantity: 500, unit: 'g' } },
  pantryDetails: { zucchini: { ingredientId: 'zucchini', name: null, expiresOn: '2000-01-01', openedOn: null, stock: { quantity: null, unit: null } } },
} });
// Several carrot lots: the one expiring soonest is used first, an expired lot is never used (FEFO).
const lot = (id, ingredientId, quantity, expiresOn) => ({ id, ingredientId, name: null, stock: { quantity, unit: 'g' },
  acquiredOn: null, expiresOn, openedOn: null, createdAt: null, updatedAt: null, note: null });
const lotsSnapshot = JSON.stringify({ version: 6, data: { selectedStoreId: 'atb', pantryLots: Object.fromEntries([
  lot('carrot-later', 'carrot', 300, '2026-12-20'), lot('carrot-soon', 'carrot', 300, '2026-12-12'),
  lot('carrot-expired', 'carrot', 200, '2026-12-01'), lot('potato-undated', 'potato', 500, null),
].map((item) => [item.id, item])) } });

// Sound and vibration are counted instead of played, so the test can prove that every timer signals exactly once.
function installSignalSpies() {
  window.__signals = { beeps: 0, vibrations: 0 };
  class FakeAudioContext {
    state = 'running';
    currentTime = 0;
    destination = {};
    resume() { return Promise.resolve(); }
    createGain() { return { connect() {}, disconnect() {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; }
    createOscillator() {
      window.__signals.beeps += 1;
      return { type: 'sine', frequency: { setValueAtTime() {} }, connect() {}, start() {}, stop() {} };
    }
  }
  window.AudioContext = FakeAudioContext;
  Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value() { window.__signals.vibrations += 1; return true; } });
}

async function open(engine, { width, language = 'uk', theme = 'light', cart = cartSnapshot }) {
  const browser = await engine.launch(engine === chromium ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
  const phone = width < 768 ? devices[engine === webkit ? 'iPhone 13' : 'Pixel 7'] : {};
  const context = await browser.newContext({
    ...phone, viewport: { width, height: 800 }, reducedMotion: 'reduce',
    storageState: { cookies: [], origins: [{ origin, localStorage: [
      { name: 'smakota-lang', value: language }, { name: 'smakota-theme', value: theme }, { name: 'smakota-cart', value: cart },
    ] }] },
  });
  await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  await context.addInitScript(installSignalSpies);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (error) => errors.push(`${engine.name()} · ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${engine.name()} · ${message.text()}`);
  });
  await page.clock.install({ time: new Date('2026-12-10T10:00:00+02:00') });
  return { browser, page };
}

async function startRagout(page, label) {
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
  await button(page, /(Відкрити покроковий рецепт|Open step-by-step recipe):.*(Рагу з овочів|ragout)/i).first().click();
  await button(page, label).click();
}

async function addTimer(page, name, minutes) {
  await button(page, /^(Додати таймер|Ще один таймер|Add timer|Another timer)$/).click();
  await page.getByRole('textbox', { name: /^(Назва таймера|Timer name)$/ }).fill(name);
  await page.getByRole('spinbutton', { name: /^(Хвилини|Minutes)$/ }).fill(String(minutes));
  await page.getByRole('spinbutton', { name: /^(Секунди|Seconds)$/ }).fill('0');
  await button(page, /^(Запустити таймер|Start new timer)$/).click();
}

const remaining = (page, name) => page.getByRole('timer', { name });

try {
  for (const engine of engines) {
    {
      const { browser, page } = await open(engine, { width: 390 });
      await startRagout(page, 'Почати готувати');
      await expect(page.getByText('Крок 1 із 5', { exact: true })).toBeVisible();

      // Three independent timers: a custom one on step 1, the step 2 timer and a second custom one on step 2.
      await addTimer(page, 'Духовка', 3);
      await expect(remaining(page, 'Залишилося · Духовка')).toHaveText(/^0(3:00|2:5\d)$/);
      await button(page, 'Далі').click();
      await expect(page.getByRole('heading', { name: 'Пасеруйте цибулю й моркву' })).toBeVisible();
      await expect(page.getByText(/Наступний крок · 3/)).toBeVisible();
      await expect(page.getByText(/Попередній крок · 1/)).toBeVisible();
      await expect(remaining(page, 'Залишилося · Духовка')).toBeVisible();
      await button(page, 'Запустити').click();
      await button(page, 'Додати 1 хвилину').click();
      await expect(page.getByRole('timer', { name: 'Залишилося часу' })).toHaveText(/^0(6:00|5:5\d)$/);
      await addTimer(page, 'Соус', 1);
      await button(page, 'Пауза · Духовка').click();
      const paused = await remaining(page, 'Залишилося · Духовка').innerText();
      await expect.poll(async () => 'remainingMs' in timerOf(await session(page), 'Духовка')).toBe(true);
      let data = await session(page);
      assert.equal(Object.keys(data.timers).length, 3);
      assert.equal(data.timers['02'].seconds, 360);

      // The tab sleeps for a minute (as a throttled background tab would): the end time is exact and the signal fires once.
      await page.clock.fastForward(61_000);
      await expect(page.getByRole('alert')).toContainText('Час вийшов: Соус');
      await expect.poll(() => signals(page)).toEqual({ beeps: 6, vibrations: 1 });
      await expect.poll(() => page.title()).toMatch(/^⏰ Час вийшов · /);
      await expect.poll(async () => timerOf(await session(page), 'Соус').alerted).toBe(true);
      await expect(remaining(page, 'Залишилося · Духовка')).toHaveText(paused);
      await expect(page.getByRole('timer', { name: 'Залишилося часу' })).toHaveText(/^0(4:5\d|5:00)$/);
      await page.clock.runFor(3000);
      assert.deepEqual(await signals(page), { beeps: 6, vibrations: 1 }, 'a finished timer must not ring again');

      await button(page, 'Звук таймерів').click();
      await expect(button(page, 'Звук таймерів')).toHaveAttribute('aria-pressed', 'false');
      await expect.poll(async () => (await session(page)).muted).toBe(true);

      // Reload restores every timer from its saved end time without ringing again for the timer that already signalled.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await button(page, /Відкрити покроковий рецепт.*Рагу з овочів/).first().click();
      await button(page, 'Продовжити готувати').click();
      await expect(page.getByText('Крок 2 із 5', { exact: true })).toBeVisible();
      await expect(page.getByRole('alert')).toContainText('Час вийшов: Соус');
      await expect(remaining(page, 'Залишилося · Духовка')).toHaveText(paused);
      await expect(page.getByRole('timer', { name: 'Залишилося часу' })).toHaveText(/^0(4:5\d|5:00)$/);
      await expect(button(page, 'Звук таймерів')).toHaveAttribute('aria-pressed', 'false');
      await page.clock.runFor(2000);
      assert.deepEqual(await signals(page), { beeps: 0, vibrations: 0 });
      await button(page, 'Зрозуміло').click();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect.poll(() => page.title()).not.toMatch(/⏰/);
      await expect.poll(async () => timerOf(await session(page), 'Соус')).toBe(undefined);

      // The step timer ends while the page is not refreshed: muted, so only vibration and the on-screen alert.
      await page.clock.fastForward(300_000);
      await expect(page.getByRole('alert')).toContainText('Час вийшов: Пасеруйте цибулю й моркву');
      await expect.poll(() => signals(page)).toEqual({ beeps: 0, vibrations: 1 });

      // Ingredients: change servings inside cooking mode and tick off what is already measured.
      await button(page, /^Інгредієнти/).click();
      await button(page, 'Більше порцій').click();
      await expect(page.getByRole('group', { name: 'Порції' })).toContainText('5 порцій');
      const potato = page.getByRole('checkbox', { name: /Картопля/ });
      await expect(page.getByRole('listitem').filter({ has: potato })).toContainText('500 г');
      await potato.check();
      await expect.poll(async () => (await session(page)).prepared).toEqual(['0']);
      await button(page, 'Усі кроки').click();
      await button(page, 'Виконано · Крок 3').click();
      await expect.poll(async () => (await session(page)).completed).toEqual(['01', '03']);

      // Leaving and re-entering keeps the step, servings, prepared ingredients and timers.
      await button(page, 'До рецепта').click();
      await button(page, 'Продовжити готувати').click();
      await expect(page.getByText('Крок 2 із 5', { exact: true })).toBeVisible();
      await expect(page.getByText(/Режим готування · 5 порцій/)).toBeVisible();
      await expect.poll(async () => (await session(page)).servings).toBe(5);
      data = await session(page);
      assert.deepEqual({ servings: data.servings, prepared: data.prepared, timers: Object.keys(data.timers).length }, { servings: 5, prepared: ['0'], timers: 2 });

      await button(page, 'Зрозуміло').click();
      await button(page, 'Видалити таймер · Духовка').click();
      await expect(page.getByRole('list', { name: 'Активні таймери' })).toHaveCount(0);
      const screenButton = button(page, 'Не вимикати екран');
      const wakeLock = await screenButton.count() > 0;
      if (engine === chromium) assert.ok(wakeLock, 'Chromium supports the Screen Wake Lock API on a secure origin');
      if (wakeLock) {
        await screenButton.click();
        await expect(screenButton).toHaveAttribute('aria-pressed', 'true');
      }
      for (const label of ['Далі', 'Далі', 'Далі', 'Завершити']) await button(page, label).click();
      await expect(page.getByRole('heading', { name: 'Страва готова!' })).toBeVisible();
      if (wakeLock) await expect(screenButton).toHaveAttribute('aria-pressed', 'false');

      // Finishing: the form explains what is deducted, what is missing and that expired stock is skipped.
      await button(page, 'Позначити приготованим').click();
      const record = page.getByRole('dialog', { name: 'Позначити приготованим', exact: true });
      await expect(record.getByText(/^Буде списано продуктів: 2\. Не вистачає: 1\. Немає придатних у запасах: 8\./)).toBeVisible();
      await expect(record.getByText('Не вистачає 200 г', { exact: true })).toBeVisible();
      await expect(record.getByText('Термін придатності минув. Списання немає.', { exact: true })).toBeVisible();
      await expect(record.getByText('Немає в запасах. Списання немає.', { exact: true }).first()).toBeVisible();
      await button(record, 'Підтвердити приготування').dblclick();
      await expect(page.getByText('Збережено в історії приготувань')).toBeVisible();
      const deductions = page.getByRole('region', { name: 'Списання із запасів' });
      await expect(deductions).toContainText('Картопля−300 г');
      await expect(deductions).toContainText('Морква−125 г');
      await expect.poll(async () => (await cart(page)).cookingHistory?.length).toBe(1);
      let saved = await cart(page);
      assert.deepEqual(saved.pantryStock, { carrot: { quantity: 325, unit: 'g' }, zucchini: { quantity: 500, unit: 'g' } });
      await button(deductions, 'Скасувати списання').click();
      await expect(deductions.getByText('Списання скасовано. Продукти повернуто в запаси.')).toBeVisible();
      await expect.poll(async () => (await cart(page)).cookingHistory[0].reversed).toBe(true);
      saved = await cart(page);
      assert.deepEqual(saved.pantryStock, { potato: { quantity: 300, unit: 'g' }, carrot: { quantity: 450, unit: 'g' }, zucchini: { quantity: 500, unit: 'g' } });
      await browser.close();
    }
    {
      // Finishing with lots: FEFO order, expired stock skipped, and the undo returns the exact lots.
      const { browser, page } = await open(engine, { width: 390, cart: lotsSnapshot });
      await startRagout(page, 'Почати готувати');
      for (const label of ['Далі', 'Далі', 'Далі', 'Далі', 'Завершити']) await button(page, label).click();
      await button(page, 'Позначити приготованим').click();
      const record = page.getByRole('dialog', { name: 'Позначити приготованим', exact: true });
      await expect(record.getByText(/першими списуються партії з найближчим терміном/)).toBeVisible();
      await button(record, 'Підтвердити приготування').dblclick();
      const deductions = page.getByRole('region', { name: 'Списання із запасів' });
      await expect(deductions).toContainText('Морква−100 г');
      await expect.poll(async () => (await cart(page)).cookingHistory?.length).toBe(1);
      const lots = (await cart(page)).pantryLots;
      assert.deepEqual([lots['carrot-soon'].stock.quantity, lots['carrot-later'].stock.quantity, lots['carrot-expired'].stock.quantity],
        [200, 300, 200], 'only the lot expiring soonest is used; the expired lot is untouched');
      assert.equal(lots['potato-undated'].stock.quantity, 100, 'an undated lot is used too, after dated ones');
      await button(deductions, 'Скасувати списання').click();
      await expect(deductions.getByText('Списання скасовано. Продукти повернуто в запаси.')).toBeVisible();
      await expect.poll(async () => (await cart(page)).pantryLots['carrot-soon'].stock.quantity).toBe(300);
      assert.equal((await cart(page)).pantryLots['potato-undated'].stock.quantity, 500);
      await browser.close();
    }
    for (const { width, language, theme } of [{ width: 320, language: 'en', theme: 'dark' }, { width: 1440, language: 'en', theme: 'light' }]) {
      const { browser, page } = await open(engine, { width, language, theme });
      await startRagout(page, 'Start cooking');
      await addTimer(page, 'Oven', 3);
      await button(page, 'Next').click();
      await button(page, 'Start timer').click();
      await addTimer(page, 'Sauce sauce sauce sauce sauce', 1);
      await expect(page.getByRole('list', { name: 'Active timers' }).getByRole('listitem')).toHaveCount(2);
      for (const name of ['Step', 'All steps', 'Previous', 'Next']) await expect(button(page, name)).toBeVisible();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `${engine.name()} ${width}px must not scroll sideways`);
      const footer = await page.getByRole('navigation', { name: 'Cooking steps' }).boundingBox();
      assert.ok(footer && footer.y + footer.height <= 800, 'the step buttons stay within one-handed reach at the bottom');
      await button(page, /^Ingredients/).click();
      await expect(page.getByRole('checkbox', { name: /Potato|Картопля/ })).toBeVisible();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
  console.log(`Cooking mode passed (${engines.map((engine) => engine.name()).join(', ')}): three named timers, pause and resume, added time, exact time after a background sleep, one signal per timer, mute, restore after reload, servings and prepared ingredients, completed steps, exit and re-entry, screen lock release, visible write-off with shortage and expiry, double-click protection, undo, and 320/390/1440 px layouts.`);
} finally {
  await server?.close();
}
