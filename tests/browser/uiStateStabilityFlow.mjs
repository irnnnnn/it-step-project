import assert from 'node:assert/strict';
import { chromium, devices, expect as playwrightExpect, webkit } from 'playwright/test';
import { preview } from 'vite';

const expect = playwrightExpect.configure({ timeout: 10_000 });
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
const engines = [chromium, ...(process.env.SMAKOTA_TEST_WEBKIT === '1' ? [webkit] : [])];
const problems = [];
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });

function check(ok, message, observations) {
  if (!ok) problems.push({ message, observations });
}

async function watch(page, type) {
  await page.evaluate((type) => {
    const frames = [];
    const sample = () => {
      const dialog = document.querySelector('[role="dialog"]');
      let state;
      if (type === 'planner') {
        const main = document.querySelector('main');
        state = {
          progress: main?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow'),
          heading: main?.querySelector('h2')?.textContent,
          y: window.scrollY,
          savedStep: JSON.parse(localStorage.getItem('smakota-planner') ?? '{}').data?.activeStep,
        };
      } else {
        state = {
          heading: dialog?.querySelector('h2')?.textContent,
          checked: [...(dialog?.querySelectorAll('input[type="checkbox"]:checked') ?? [])].map((input) => input.parentElement.textContent.trim()),
          text: [...(dialog?.querySelectorAll('[role="status"]') ?? [])].map((item) => item.textContent.trim()),
          fields: dialog?.querySelector('details')?.open === true,
        };
      }
      const previous = frames.at(-1);
      if (!previous || JSON.stringify(previous.state) !== JSON.stringify(state)) frames.push({ ms: Math.round(performance.now()), state });
      window.uiFrame = requestAnimationFrame(sample);
    };
    window.uiStates = frames;
    sample();
  }, type);
}

const stop = (page) => page.evaluate(() => {
  cancelAnimationFrame(window.uiFrame);
  return window.uiStates.map(({ state }) => state);
});

async function openPantryPicker(page, loc) {
  await page.goto(origin + '/pantry');
  await button(page, loc('Додати продукти', 'Add ingredients')).first().click();
  return page.getByRole('dialog', { name: loc('Додати продукти', 'Add ingredients'), exact: true });
}

try {
  for (const engine of engines) {
    const mobile = engine === webkit;
    const loc = (uk, en) => mobile ? en : uk;
    const browser = await engine.launch(mobile ? {} : { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
    const context = await browser.newContext({
      ...(mobile ? devices['iPhone 13'] : { viewport: { width: 1366, height: 770 } }),
      reducedMotion: 'no-preference',
      storageState: { cookies: [], origins: [{ origin, localStorage: [
        { name: 'smakota-lang', value: loc('uk', 'en') },
        { name: 'smakota-cart', value: JSON.stringify({ version: 6, data: {
          selectedStoreId: 'atb', pantryStock: { milk: { quantity: 500, unit: 'ml' } },
        } }) },
      ] }] },
    });
    try {
      if (process.env.SMAKOTA_UI_TRACE) await context.tracing.start({ screenshots: true, snapshots: true });
      await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
      await context.addInitScript(() => {
        const handler = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete');
        let release;
        Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
          ...handler,
          set(callback) {
            handler.set.call(this, (event) => {
              if (window.holdPantryCompletion && this.db.name === 'smakota-storage' && this.mode === 'readwrite') {
                window.holdPantryCompletion = false;
                release = () => callback.call(this, event);
                window.pantryCompletionHeld = true;
              } else callback.call(this, event);
            });
          },
        });
        window.releasePantryCompletion = () => release?.();
      });

      const page = await context.newPage();
      await page.goto(origin);
      await button(page.getByRole('main'), loc('Що приготувати?', 'What to cook?')).click();
      const oldHeading = loc('Який супермаркет ви обираєте?', 'Which supermarket do you prefer?');
      const newHeading = loc('Хто буде їсти?', 'Who will be eating?');
      await expect(page.getByRole('heading', { name: oldHeading, exact: true })).toBeVisible();
      await watch(page, 'planner');
      await page.evaluate(() => new Promise((locked) => {
        void navigator.locks.request('smakota-planner', () => new Promise((release) => {
          window.releasePlannerWrite = release;
          locked();
        }));
      }));
      try {
        await button(page, loc('Далі: Хто буде їсти?', 'Next: Who is eating?')).click();
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      } finally {
        await page.evaluate(() => window.releasePlannerWrite());
      }
      await expect(page.getByRole('heading', { name: newHeading, exact: true })).toBeVisible();
      // A locator can see the DOM before the first animation frame paints it.
      await page.waitForFunction((heading) => window.uiStates.some(({ state }) => state.progress === '20' && state.heading === heading), newHeading);
      const planner = await stop(page);
      check(planner.some((state) => state.progress === '20') &&
        planner.filter((state) => state.progress === '20').every((state) =>
          state.heading === newHeading && state.savedStep === 'diners' && state.y < 1),
      'The planner must show the new panel and progress together after the local step is durable', planner);

      const next = button(page, loc('Далі: Прийоми їжі', 'Next: Meal schedule'));
      await next.click();
      const schedule = loc('Які прийоми їжі?', 'Which meals are you planning?');
      await expect(page.getByRole('heading', { name: schedule, exact: true })).toBeVisible();
      const meals = [loc('Сніданок', 'Breakfast'), loc('Перекус', 'Snack')];
      await page.evaluate((labels) => {
        for (const label of labels) {
          const option = [...document.querySelectorAll('main button[aria-pressed]')].find((button) => button.textContent.includes(label));
          if (!option) throw new Error('Meal control not found: ' + label);
          option.click();
        }
      }, meals);
      for (const meal of meals) await expect(button(page, new RegExp('^' + meal))).toHaveAttribute('aria-pressed', 'true');

      let picker = await openPantryPicker(page, loc);
      const potato = picker.getByRole('checkbox', { name: loc('Картопля', 'Potatoes'), exact: true });
      const carrot = picker.getByRole('checkbox', { name: loc('Морква', 'Carrots'), exact: true });
      await expect(potato).toBeVisible();
      await picker.evaluate((dialog, names) => {
        for (const name of names) [...dialog.querySelectorAll('input[type="checkbox"]')]
          .find((input) => input.parentElement.textContent.trim() === name).click();
      }, [loc('Картопля', 'Potatoes'), loc('Морква', 'Carrots')]);
      await expect(carrot).toBeChecked();
      await expect(potato).toBeChecked();
      await picker.getByText(loc('Вказати кількість (необов’язково)', 'Enter quantities (optional)'), { exact: true }).click();
      await picker.getByRole('textbox', { name: loc('Кількість · Картопля', 'Quantity · Potatoes') }).fill('325');
      await watch(page, 'pantry');
      await page.evaluate(() => { window.holdPantryCompletion = true; });
      await button(picker, loc('Додати вибране', 'Add selected')).click();
      await page.waitForFunction(() => window.pantryCompletionHeld);
      // The write callback ran, but the browser has not yet delivered the transaction completion to the caller.
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const pantry = await stop(page);
      check(pantry.length > 0 && pantry.every((state) => state.checked.length === 2 && state.fields &&
        state.text.includes(loc('Вибрано · 2', 'Selected · 2'))),
      'The picker must retain its submitted selection and expanded quantities until it closes', pantry);
      await page.evaluate(() => window.releasePantryCompletion());
      await expect(picker).toHaveCount(0);
      await expect(page.getByRole('button', { name: loc('Партії · Картопля', 'Lots · Potatoes') })).toContainText(loc('325 г', '325 g'));

      picker = await openPantryPicker(page, loc);
      const search = picker.getByRole('searchbox');
      await search.fill(loc('молоко', 'milk'));
      // Create enough scrollable results to observe the scroll offset on return from the lot form.
      await search.fill('');
      const category = picker.getByRole('button', { name: loc(/Овочі/, /Vegetables/) }).first();
      await category.click();
      await expect(category).toHaveAttribute('aria-expanded', 'true');
      const milk = button(picker, loc('Додати партію · Молоко', 'Add lot · Milk'));
      const scroller = milk.locator('xpath=ancestor::div[contains(@class,"overscroll-contain")][1]');
      const y = await milk.evaluate((element) => {
        const catalog = element.closest('.overscroll-contain');
        catalog.scrollTop = 80;
        const offset = catalog.scrollTop;
        // Click without Playwright adjusting the scroll position for its pointer.
        element.click();
        return offset;
      });
      const lot = page.getByRole('dialog', { name: loc('Додати партію · Молоко', 'Add lot · Milk'), exact: true });
      await expect(lot).toBeVisible();
      await button(lot, loc('До каталогу', 'Back to catalog')).click();
      await expect(picker).toBeVisible();
      const returned = await scroller.evaluate((element) => element.scrollTop);
      check(y > 0 && Math.abs(y - returned) < 2, 'Returning from the lot form must restore catalog scroll', { before: y, after: returned });
      await button(picker, loc('Закрити вікно', 'Close dialog')).click();

      picker = await openPantryPicker(page, loc);
      await picker.getByRole('searchbox').fill(loc('буряк', 'beetroot'));
      const beetroot = picker.getByRole('checkbox', { name: loc('Буряк', 'Beetroot'), exact: true });
      await beetroot.check();
      await picker.getByText(loc('Вказати кількість (необов’язково)', 'Enter quantities (optional)'), { exact: true }).click();
      const amount = picker.getByRole('textbox', { name: loc('Кількість · Буряк', 'Quantity · Beetroot') });
      await amount.fill('225');
      await page.evaluate(() => {
        const native = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
          if (key === 'smakota-cart') {
            Storage.prototype.setItem = native;
            throw new DOMException('Test storage quota', 'QuotaExceededError');
          }
          return native.call(this, key, value);
        };
      });
      await button(picker, loc('Додати вибране', 'Add selected')).click();
      await expect(picker.getByRole('alert')).toContainText(loc('Не вдалося додати продукти', 'Could not add ingredients'));
      await expect(beetroot).toBeChecked();
      await expect(amount).toHaveValue('225');
      await button(picker, loc('Додати вибране', 'Add selected')).click();
      await expect(picker).toHaveCount(0);
      await expect(button(page, loc('Партії · Буряк', 'Lots · Beetroot'))).toContainText(loc('225 г', '225 g'));

      const otherTab = await context.newPage();
      try {
        const otherPicker = await openPantryPicker(otherTab, loc);
        for (const name of [loc('Яйця', 'Eggs'), loc('Помідори', 'Tomatoes'), loc('Огірки', 'Cucumbers')]) {
          await otherPicker.getByRole('checkbox', { name, exact: true }).check();
        }
        picker = await openPantryPicker(page, loc);
        const salt = picker.getByRole('checkbox', { name: loc('Сіль', 'Salt'), exact: true });
        await salt.check();
        await picker.evaluate(async (dialog) => {
          await Promise.all(dialog.getAnimations().map((animation) => animation.finished));
        });
        await salt.evaluate((input) => {
          const dialog = input.closest('[role="dialog"]');
          const list = input.closest('.overscroll-contain');
          const frames = [];
          const sample = () => {
            const state = {
              dialog: dialog.isConnected, list: list.isConnected, selected: input.isConnected && input.checked,
              scroll: list.scrollTop, top: Math.round(input.getBoundingClientRect().top),
            };
            if (JSON.stringify(state) !== JSON.stringify(frames.at(-1))) frames.push(state);
          };
          list.scrollTop = 180;
          let frame;
          const paint = () => { sample(); frame = requestAnimationFrame(paint); };
          paint();
          const observer = new MutationObserver(sample);
          observer.observe(dialog, { subtree: true, childList: true, attributes: true });
          window.stopCatalogObservation = () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
            return frames;
          };
        });
        await button(otherPicker, loc('Додати вибране', 'Add selected')).click();
        await expect(otherPicker).toHaveCount(0);
        await expect(button(picker, loc('Додати партію · Яйця', 'Add lot · Eggs'))).toBeVisible();
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const catalog = await page.evaluate(() => window.stopCatalogObservation());
        check(catalog.length === 1 && catalog[0].scroll > 0 && catalog[0].selected,
          'An update from another tab must not move the open pantry catalog or reset the current selection', catalog);
      } finally {
        await otherTab.close();
      }
    } finally {
      if (process.env.SMAKOTA_UI_TRACE) await context.tracing.stop({ path: `${process.env.SMAKOTA_UI_TRACE}-${engine.name()}.zip` });
      await context.close();
      await browser.close();
    }
  }
  console.log(JSON.stringify(problems, null, 2));
  assert.equal(problems.length, 0, 'unexpected intermediate UI states');
  console.log('Planner and pantry intermediate states preserved in all configured browsers.');
} finally {
  await new Promise((resolve) => server.httpServer.close(resolve));
}
