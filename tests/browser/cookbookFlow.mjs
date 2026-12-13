import assert from 'node:assert/strict';
import { chromium, devices, expect as playwrightExpect, webkit } from 'playwright/test';
import { preview } from 'vite';
import { button, fillPersonalRecipe, openNewRecipe } from './cookbookEditorScenario.mjs';

const expect = playwrightExpect.configure({ timeout: 15_000 });
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
const ownTitle = 'My family casserole';
const editedTitle = 'My family weekend casserole';
const copyTitle = 'My family borscht copy';
const catalogTitle = 'Traditional Ukrainian Borscht';

try {
  for (const [engine, language] of [[chromium, 'uk'], ...(process.env.SMAKOTA_TEST_WEBKIT === '1' ? [[webkit, 'en']] : [])]) {
    const loc = (uk, en) => language === 'uk' ? uk : en;
    const publicTitle = loc('Український домашній борщ', catalogTitle);
    const browser = await engine.launch(engine === chromium ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
    const snapshot = (data, version = 1) => JSON.stringify({ version, data });
    const context = await browser.newContext({
      ...(engine === webkit ? devices['iPhone 13'] : { viewport: { width: 1440, height: 900 } }),
      storageState: { cookies: [], origins: [{ origin, localStorage: [
        { name: 'smakota-lang', value: language },
        { name: 'smakota-theme', value: engine === webkit ? 'dark' : 'light' },
        { name: 'smakota-cookbook', value: snapshot({ favoriteIds: ['ukrainian-borscht'], notes: { 'ukrainian-borscht': 'Legacy note' },
          collections: [] }) },
        { name: 'smakota-cart', value: snapshot({ selectedStoreId: 'atb', pantryStock: { potato: { quantity: 100, unit: 'g' } } }, 6) },
      ] }] },
    });
    try {
      await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const card = (name) => page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
      const dialog = (name) => page.getByRole('dialog', { name, exact: true });
      const openDetails = (name) => button(card(name), loc(`Відкрити рецепт · ${name}`, `Open recipe · ${name}`)).click();
      await page.goto(origin + '/cookbook');
      await expect(card(publicTitle).getByText('Legacy note')).toBeVisible();
      let editor = await openNewRecipe(page, language);
      await fillPersonalRecipe(editor, ownTitle, language);
      await button(editor, loc('Додати інгредієнт', 'Add ingredient')).click();
      await editor.getByLabel(loc('Інгредієнт 2', 'Ingredient 2'), { exact: true }).fill('Family seasoning');
      await editor.getByLabel(loc('Кількість 2', 'Amount 2'), { exact: true }).fill('1');
      await editor.getByLabel(loc('Одиниця 2', 'Unit 2'), { exact: true }).selectOption('tsp');
      await button(editor, loc('Додати крок', 'Add step')).click();
      await editor.getByLabel(loc('Крок 2', 'Step 2'), { exact: true }).fill('Cook until tender.');
      await button(editor, loc('Підняти крок 2', 'Move step 2 up')).click();
      await expect(editor.getByLabel(loc('Крок 1', 'Step 1'), { exact: true })).toHaveValue('Cook until tender.');
      await button(editor, loc('Скасувати', 'Cancel')).click();
      await button(editor, loc('Залишити чернетку', 'Keep draft')).click();
      await page.reload();
      editor = await openNewRecipe(page, language);
      await expect(editor.getByText(loc('Відновлено чернетку з цього пристрою.', 'Draft restored from this device.'), { exact: true })).toBeVisible();
      await expect(editor.getByLabel(loc('Назва рецепта', 'Recipe title'), { exact: true })).toHaveValue(ownTitle);
      await editor.getByLabel(loc('Особиста нотатка', 'Personal note'), { exact: true }).fill('Keep the leftovers.');
      await button(editor, loc('Зберегти рецепт', 'Save recipe')).click();
      await expect(card(ownTitle)).toBeVisible();
      await button(card(ownTitle), loc('Редагувати', 'Edit')).click();
      editor = dialog(loc('Редагувати рецепт', 'Edit recipe'));
      await editor.getByLabel(loc('Назва рецепта', 'Recipe title'), { exact: true }).fill(editedTitle);
      await button(editor, loc('Зберегти рецепт', 'Save recipe')).click();
      await expect(card(editedTitle)).toBeVisible();
      await expect(card(ownTitle)).toHaveCount(0);

      await button(card(editedTitle), loc('Нотатка', 'Note')).click();
      const notes = dialog(loc('Нотатка до рецепта', 'Recipe note'));
      await notes.getByLabel(loc('Особисті теги через кому', 'Personal tags, separated by commas')).fill('Сімейні');
      await button(notes, loc('Оцінити на 5 із 5', 'Rate 5 out of 5')).click();
      await button(notes, loc('Готово', 'Done')).click();
      await expect(card(editedTitle).getByText(/5\/5/)).toBeVisible();
      const search = page.getByRole('searchbox', { name: loc('Пошук у кулінарній книзі', 'Search cookbook') });
      await search.fill('сімейними');
      await expect(card(editedTitle)).toBeVisible();
      await search.fill('картоплю');
      await expect(card(editedTitle)).toBeVisible();
      await search.fill('');

      for (const name of ['Family list', 'Weekend list']) {
        await button(card(editedTitle), loc('У добірки', 'Collections')).click();
        const collections = dialog(loc('Добірки рецепта', 'Recipe collections'));
        await collections.getByLabel(loc('Назва нової добірки', 'Name of new collection')).fill(name);
        await button(collections, loc('Створити й додати рецепт', 'Create and add recipe')).click();
        await expect(card(editedTitle).getByText(name, { exact: true })).toBeVisible();
      }
      const summary = page.locator('aside summary');
      if (!(await summary.evaluate((el) => el.parentElement.open))) await summary.click();
      await page.getByRole('button', { name: /Family list/ }).click();
      await button(page, loc('Редагувати добірку', 'Edit collection')).click();
      const collection = dialog(loc('Редагувати добірку', 'Edit collection'));
      await collection.getByLabel(loc('Назва добірки', 'Collection name')).fill('Edited family list');
      await button(collection, loc('Зберегти назву', 'Save name')).click();
      await expect(page.getByRole('heading', { name: 'Edited family list', exact: true })).toBeVisible();
      await button(page, loc('Редагувати добірку', 'Edit collection')).click();
      await button(collection, loc('Видалити добірку', 'Delete collection')).click();
      await button(collection, loc('Підтвердити видалення', 'Confirm deletion')).click();
      await expect(card(editedTitle)).toBeVisible();
      await expect(card(editedTitle).getByText('Weekend list')).toBeVisible();

      await openDetails(editedTitle);
      const recipe = dialog(editedTitle);
      await expect(recipe.getByText(loc('Дані КБЖВ відсутні.', 'Nutrition information is unavailable.'))).toBeVisible();
      await button(recipe, loc('Збільшити кількість порцій', 'Increase servings')).click();
      await expect(recipe.getByRole('listitem').filter({ hasText: loc('Картопля', 'Potatoes') }).first().getByText('450 ' + loc('г', 'g'), { exact: true })).toBeVisible();
      await button(recipe, loc('Почати готувати', 'Start cooking')).click();
      await expect(recipe.getByText('Cook until tender.', { exact: true })).toBeVisible();
      await button(recipe, loc('Закрити вікно', 'Close dialog')).click();

      await button(card(editedTitle), loc('Додати до меню', 'Add to menu')).click();
      const menu = dialog(loc('Додати страву до меню', 'Add a dish to the menu'));
      await menu.getByLabel(loc('Кількість порцій', 'Servings'), { exact: true }).fill('4');
      const confirmation = menu.getByRole('checkbox', { name: loc(/Погоджуюся/, /I accept/) });
      if (await confirmation.isVisible()) await confirmation.check();
      await button(menu, loc('Додати до меню', 'Add to menu')).click();
      await expect(page.getByRole('status').filter({ hasText: editedTitle })).toBeVisible();
      await page.goto(origin + '/shopping-list');
      await page.locator('summary').filter({ hasText: loc(/Потрібно уточнити вручну/, /Review manually/) }).click();
      const customNeed = page.getByRole('listitem').filter({ hasText: 'Family seasoning' });
      await expect(customNeed.getByText('10 ' + loc('мл', 'mL'), { exact: true }).first()).toBeVisible();

      await page.goto(origin + '/cookbook');
      await openDetails(editedTitle);
      await button(recipe, loc('Продовжити готувати', 'Resume cooking')).click();
      await button(recipe, loc('Далі', 'Next')).click();
      await button(recipe, loc('Завершити', 'Finish')).click();
      await button(recipe, loc('Позначити приготованим', 'Mark as cooked')).click();
      await button(page.getByRole('dialog', { name: loc('Позначити приготованим', 'Mark as cooked') }),
        loc('Підтвердити приготування', 'Confirm cooking')).click();
      await expect(recipe.getByRole('status').filter({ hasText: loc('Збережено в історії приготувань', 'Saved to cooking history') })).toBeVisible();
      await button(recipe, loc('Закрити вікно', 'Close dialog')).click();
      await expect(card(editedTitle).getByText(loc(/Востаннє готували/, /Last cooked/))).toBeVisible();

      await openDetails(publicTitle);
      await button(dialog(publicTitle), loc('Створити власну копію', 'Make a personal copy')).click();
      editor = dialog(loc('Власна копія рецепта', 'Personal recipe copy'));
      await expect(editor.getByLabel(loc('Назва рецепта', 'Recipe title'), { exact: true })).toHaveValue(publicTitle);
      await editor.getByLabel(loc('Назва рецепта', 'Recipe title'), { exact: true }).fill(copyTitle);
      await button(editor, loc('Зберегти рецепт', 'Save recipe')).click();
      await expect(dialog(publicTitle).getByText(/Копію збережено|Copy saved/)).toBeVisible();
      await button(dialog(publicTitle), loc('Закрити вікно', 'Close dialog')).click();
      await page.reload();
      await expect(card(copyTitle)).toBeVisible();
      await expect(card(publicTitle)).toBeVisible();

      await button(card(editedTitle), loc(`Видалити рецепт · ${editedTitle}`, `Remove recipe · ${editedTitle}`)).click();
      await expect(card(editedTitle)).toHaveCount(0);
      await page.getByText(loc(/Видалені рецепти/, /Recently removed recipes/)).click();
      await button(page, loc('Відновити', 'Restore')).click();
      await expect(card(editedTitle)).toBeVisible();
      assert.deepEqual(errors, []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width);
      console.log(`${engine.name()}: cookbook editor, local draft recovery, legacy notes, portions, cooking, lists, menu and archive passed.`);
    } finally { await context.close(); await browser.close(); }
  }
} finally {
  await new Promise((done) => server.httpServer.close(done));
}
