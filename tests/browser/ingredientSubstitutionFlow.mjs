import assert from 'node:assert/strict';
import { chromium, devices, expect as playwrightExpect, webkit } from 'playwright/test';
import { preview } from 'vite';

// Contextual substitutions on a planned meal: stock already promised to another meal and expired lots are not
// offered, the confirmed variant belongs to one meal only, survives a reload, feeds the shopping list and can be undone.
const expect = playwrightExpect.configure({ timeout: 15000 });
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const engines = process.env.SMAKOTA_TEST_WEBKIT === '1' ? [chromium, webkit] : [chromium];
const errors = [];
const week = '2026-12-14';
const recipeId = 'herb-chicken-veggies';
const turkey = { 0: 'turkey-breast-for-chicken' };
const lot = (id, quantity, expiresOn) => ({ id, ingredientId: 'turkey', name: null, stock: { quantity, unit: 'g' },
  acquiredOn: null, expiresOn, openedOn: null, createdAt: null, updatedAt: null, note: null });
const cart = JSON.stringify({ version: 6, data: { selectedStoreId: 'atb', pantryLots: {
  'turkey-fresh': lot('turkey-fresh', 800, '2026-12-20'), 'turkey-old': lot('turkey-old', 500, '2026-12-10'),
} } });
const entry = (id, day, substitutions) => ({ id, recipeId, day, meal: 'dinner', servings: 4, source: 'manual', pinned: true, substitutions });
const planner = JSON.stringify({ version: 4, data: {
  selectedDays: ['tue', 'wed'], selectedMeals: ['dinner'], selectedAppliances: ['oven', 'stove'], hasInitializedPlan: true,
  menuWeek: week, legacyMenuWeek: week, menuEntries: [entry('tue-dinner', 'tue', turkey), entry('wed-dinner', 'wed', {})],
} });
const stored = (page, key) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).data, key);

try {
  for (const engine of engines) {
    for (const { language, theme, width } of [{ language: 'uk', theme: 'light', width: 1440 }, { language: 'en', theme: 'dark', width: 390 }]) {
      const t = (uk, en) => language === 'uk' ? uk : en;
      const browser = await engine.launch(engine === chromium ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
      try {
        const phone = width < 768 ? devices[engine === webkit ? 'iPhone 13' : 'Pixel 7'] : {};
        const context = await browser.newContext({
          ...phone, viewport: { width, height: 900 }, colorScheme: theme, reducedMotion: 'reduce',
          storageState: { cookies: [], origins: [{ origin, localStorage: [
            { name: 'smakota-lang', value: language }, { name: 'smakota-theme', value: theme },
            { name: 'smakota-cart', value: cart }, { name: 'smakota-planner', value: planner },
          ] }] },
        });
        await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
        const page = await context.newPage();
        page.setDefaultTimeout(8000);
        page.on('pageerror', (error) => errors.push(`${engine.name()} ${language} · ${error.message}`));
        await page.clock.install({ time: new Date('2026-12-14T09:00:00+02:00') });
        const title = t('Куряче філе з запеченими овочами та зеленню', 'Herb-Roasted Chicken with Vegetables');
        const ingredient = t('Куряче філе', 'Chicken fillet');
        const openWednesday = async () => {
          // Phones show one day at a time, so the Wednesday tab is chosen first.
          if (width < 768) await page.getByRole('button', { name: t('Середа', 'Wednesday'), exact: true }).click();
          await page.getByRole('button', { name: title, exact: true }).nth(width < 768 ? 0 : 1).click();
          return page.getByRole('dialog', { name: title, exact: true });
        };

        await page.goto(origin + '/menu');
        let recipe = await openWednesday();
        await recipe.getByRole('button', { name: t(`Чим замінити? · ${ingredient}`, `What can I substitute? · ${ingredient}`), exact: true }).click();
        let swap = page.getByRole('dialog', { name: t('Чим замінити?', 'What can I substitute?') });
        const option = swap.getByRole('article').filter({ hasText: t('Філе індички', 'Turkey breast fillet') });
        await expect(option).toBeVisible();
        // 800 g are usable on Wednesday; Tuesday's turkey dinner already needs 600 g, and the expired lot is ignored.
        await expect(option).toContainText(t('Вдома є лише частина', 'Only part of it is at home'));
        await expect(option).toContainText(t('доступно 200 г', 'available 200 g'));
        await expect(option).toContainText(t('уже заплановано 600 г', 'already planned 600 g'));
        await expect(option).toContainText(t('Прострочені партії не враховано.', 'Expired lots are not counted.'));
        await expect(option).toContainText(t('74 °C', '74 °C'));
        await expect(option).toContainText(t('Коли підходить', 'Works for'));
        await expect(option).toContainText(t('Не використовуйте для', 'Do not use for'));
        await expect(swap.getByText(t('Рецепт у каталозі не зміниться.', 'The catalog recipe stays the same.'), { exact: false })).toBeVisible();
        await option.getByRole('button', { name: t('Підтвердити заміну', 'Confirm substitution'), exact: true }).click();
        await expect(swap).toBeHidden();

        await expect.poll(async () => (await stored(page, 'smakota-planner')).menuEntries.map(({ substitutions }) => substitutions))
          .toEqual([turkey, turkey]);
        assert.equal((await stored(page, 'smakota-planner')).recipeSubstitutions?.[recipeId], undefined);
        const notes = recipe.getByRole('region', { name: t('Підтверджені заміни', 'Confirmed substitutions') });
        await expect(notes).toContainText(`${ingredient} → ${t('Філе індички', 'Turkey breast fillet')}`);
        await expect(recipe.getByText(t('Заміна застосована', 'Substitution applied'))).toBeVisible();

        // The shopping list now asks for turkey for both meals and no longer for chicken.
        await page.goto(origin + '/shopping-list');
        await expect(page.getByRole('heading', { name: t('Список покупок', 'Shopping list') }).first()).toBeVisible();
        // Both meals need 1.2 kg; only the 800 g lot that is still fresh counts, so 400 g are left to buy.
        await expect(page.getByText(t('Потрібно 1,2 кг · докупити 400 г', 'Required 1.2 kg · buy 400 g'), { exact: false }).first()).toBeVisible();
        await expect(page.getByText(t('Для заміни оберіть · Філе індички', 'For the substitution, choose · Turkey breast fillet'), { exact: false }).first()).toBeVisible();
        await expect(page.getByText(t('Куряче філе', 'Chicken fillet'), { exact: true })).toHaveCount(0);

        // After a reload the Wednesday variant is still there and can be restored without touching Tuesday.
        await page.goto(origin + '/menu');
        await page.reload();
        recipe = await openWednesday();
        await recipe.getByRole('button', { name: t(`Чим замінити? · ${t('Філе індички', 'Turkey breast fillet')}`,
          `What can I substitute? · ${t('Філе індички', 'Turkey breast fillet')}`), exact: true }).click();
        swap = page.getByRole('dialog', { name: t('Чим замінити?', 'What can I substitute?') });
        await swap.getByRole('button', { name: t('Повернути початковий продукт', 'Restore original ingredient'), exact: true }).click();
        await expect.poll(async () => (await stored(page, 'smakota-planner')).menuEntries.map(({ substitutions }) => substitutions))
          .toEqual([turkey, {}]);
        await expect(recipe.getByRole('region', { name: t('Підтверджені заміни', 'Confirmed substitutions') })).toHaveCount(0);
        await context.close();
      } finally {
        await browser.close();
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log('Ingredient substitution flow passed.');
} finally {
  await new Promise((resolve) => server.httpServer.close(resolve));
}
