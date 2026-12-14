import assert from 'node:assert/strict';
import { chromium, expect as playwrightExpect } from 'playwright/test';
import { preview } from 'vite';

const expect = playwrightExpect.configure({ timeout: 15000 });
const server = process.env.SMAKOTA_URL ? undefined : await preview({
  build: { outDir: process.env.SMAKOTA_AUDIT_DIST ?? 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
});
const origin = process.env.SMAKOTA_URL ?? `http://127.0.0.1:${server.httpServer.address().port}`;
let browser;
let activeContext;
const errors = [];
const stored = (page, key) => page.evaluate((key) => JSON.parse(localStorage.getItem('smakota-' + key)),key);
const snapshot = (version, data) => JSON.stringify({version, data});
const button = (page,name) => page.getByRole('button',{name,exact:typeof name === 'string'});
const heading = (page,name) => page.getByRole('heading',{name,exact:true});
const recipeCount = 508;
const pageSize = 24;
const dishTitle = 'Запечена картопля з курячим філе та часником';
const dishId = 'roasted-chicken-potatoes';
const ragoutTitle = 'Рагу з овочів у томатному соусі';
const ragoutCookingKey = 'smakota-cooking:vegetable-ragout';
const openRagout = (page) => button(page,/Відкрити покроковий рецепт.*Рагу з овочів/).click();
const readRagoutSession = (page) => page.evaluate(key=>JSON.parse(localStorage.getItem(key))?.data,ragoutCookingKey);
const dish = { id:'manual-1', recipeId:dishId, day:'mon', meal:'dinner', servings:4, source:'manual' };
const stock = (quantity,unit='g') => ({quantity,unit});
const cartSnapshot = (data,version=5) => snapshot(version,{selectedStoreId:'atb',...data});
const plannerSnapshot = (data,version=2) => snapshot(version,{
  selectedDays:['mon'], selectedMeals:['dinner'], selectedAppliances:['oven','stove'],
  hasSelectedAppliances:true,...data,
});
const card = (page,title) => page.getByRole('article').filter({has:heading(page,title)});

async function setup({ cart, planner, cookbook, width=390, language='uk', theme='light', reuse } = {}) {
  await activeContext?.close();
  const localStorage = [{name:'smakota-lang',value:language},{name:'smakota-theme',value:theme}];
  for (const [key,value] of Object.entries({cart, planner, cookbook})) if (value) localStorage.push({name:'smakota-'+key,value});
  const context = await browser.newContext({
    viewport:{width,height:823}, isMobile:width<700, hasTouch:width<700, reducedMotion:'reduce',
    storageState:reuse ?? {cookies:[],origins:[{origin,localStorage}]},
  });
  activeContext = context;
  await context.route('https://fonts.googleapis.com/**',route => route.fulfill({contentType:'text/css',body:''}));
  context.on('page',(page) => {
    page.setDefaultTimeout(8000);
    page.on('pageerror',error=>errors.push(`${page.url()} · ${error.message}`));
    page.on('console',(message)=>{
      if (message.type()==='error' || message.type()==='warning') errors.push(`${page.url()} · ${message.type()}: ${message.text()}`);
    });
  });
  const page = await context.newPage();
  return {page, context, go:(path)=>page.goto(origin+path,{waitUntil:'domcontentloaded'})};
}

async function findDish(page,title=dishTitle) {
  await page.getByRole('searchbox',{name:'Пошук рецептів'}).fill(title);
  await expect(card(page,title)).toBeVisible();
  return card(page,title);
}

try {
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  {
    const {page,go} = await setup();
    await go('/pantry');
    await button(page,'Що можна приготувати?').click();
    await expect(page.getByText('У твоїх запасах поки немає продуктів. Додай інгредієнти або переглянь усі рецепти.',{exact:true})).toBeVisible();
    assert.equal(new URL(page.url()).pathname,'/pantry');
    await button(page,'Додати продукти').last().click();
    await expect(page.getByRole('dialog',{name:'Додати продукти'})).toBeVisible();
    await button(page,'Закрити вікно').click();
    await button(page,'Переглянути всі рецепти').click();
    await expect(page.getByText(`Показано ${pageSize} із ${recipeCount} рецептів`)).toBeVisible();
    await expect(page.getByRole('article').first()).toContainText('Потрібно придбати інгредієнти');
    await expect(page.getByRole('article').first()).toContainText('Легкий');
    await expect(page.getByText(/0% за запасами/)).toHaveCount(0);
    await page.getByText('Додаткові фільтри',{exact:true}).click();
    await expect(page.getByRole('checkbox',{name:'Усі інгредієнти є вдома'})).not.toBeChecked();
    await page.getByRole('checkbox',{name:'Усі інгредієнти є вдома'}).check();
    await expect(page.getByText(/Вимкніть фільтр наявності/)).toBeVisible();
    await button(page,'Скинути фільтри').click();
    await expect(page.getByText(`Показано ${pageSize} із ${recipeCount} рецептів`)).toBeVisible();
    for (let count = pageSize; count < recipeCount;) {
      count = Math.min(count + pageSize, recipeCount);
      await button(page,'Показати більше рецептів').click();
      await expect(page.getByText(`Показано ${count} із ${recipeCount} рецептів`)).toBeVisible();
    }
    const titles = await page.getByRole('article').getByRole('heading').allTextContents();
    assert.equal(new Set(titles).size, recipeCount);
    await page.getByRole('searchbox',{name:'Пошук рецептів'}).fill('Apfelstrudel');
    await expect(page.getByText('Показано 1 із 1 рецептів')).toBeVisible();
    await button(page,'Скинути фільтри').click();
    await expect(page.getByText(`Показано ${pageSize} із ${recipeCount} рецептів`)).toBeVisible();
    const collection = page.getByRole('combobox',{name:'Добірка',exact:true});
    await collection.selectOption('traditional');
    await expect(page.getByText('Показано 24 із 51 рецептів')).toBeVisible();
    await page.getByRole('searchbox',{name:'Пошук рецептів'}).fill('Український домашній борщ');
    await expect(card(page,'Український домашній борщ')).toBeVisible();
    await collection.selectOption('occasion');
    await page.getByRole('searchbox',{name:'Пошук рецептів'}).fill('waffles');
    await expect(card(page,'Льєжські вафлі')).toBeVisible();
    await button(page,'Скинути фільтри').click();
    await expect(collection).toHaveValue('any');
    await expect(page.getByText(`Показано ${pageSize} із ${recipeCount} рецептів`)).toBeVisible();
    await go('/shopping-list');
    assert.equal(Object.keys((await stored(page,'cart'))?.data.entries ?? {}).length,0);
  }
  {
    const {page,go} = await setup({width: 320});
    await go('/recipes');
    const themes = page.getByRole('navigation', {name: 'Тематичні добірки'});
    await expect(themes.getByRole('button')).toHaveCount(12);
    await expect(page.getByRole('spinbutton', {name: 'Загальний час до, хв'})).toHaveCount(0);
    await button(themes, 'З того, що є вдома').click();
    await expect(page.getByText('Запаси порожні. Спочатку показуємо прості домашні страви.')).toBeVisible();
    await expect(page.getByText(`Показано ${pageSize} із ${recipeCount} рецептів`)).toBeVisible();
    await button(themes, 'До 30 хвилин').click();
    await expect(button(themes, 'До 30 хвилин')).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('searchbox', {name: 'Пошук рецептів'}).fill('базилік, помідори');
    await expect(card(page, 'Паста з томатами, часником та зеленню')).toBeVisible();
    await button(page, 'Скинути фільтри').click();
    await expect(button(themes, 'Усі рецепти')).toHaveAttribute('aria-pressed', 'true');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    await page.getByRole('searchbox', {name: 'Пошук рецептів'}).fill('український borsch');
    const borscht = card(page, 'Український домашній борщ');
    const image = borscht.getByRole('img');
    await expect(image).toHaveAttribute('src', /\/assets\/recipes\/previews\/ukrainian-borscht-384\.webp$/);
    await expect.poll(() => image.evaluate((element) => element.naturalWidth)).toBeGreaterThan(0);
    const favorite = borscht.getByRole('button', {name: 'Обране · Український домашній борщ'});
    await favorite.click();
    await expect(favorite).toHaveAttribute('aria-pressed', 'true');
    await go('/cookbook');
    await expect(heading(page, 'Український домашній борщ')).toBeVisible();
  }
  {
    const {page,go} = await setup({width: 1280, language: 'en'});
    await go('/recipes');
    const title = 'Baked paprika potato wedges';
    await page.getByRole('searchbox', {name: 'Search recipes'}).fill(title);
    const recipeCard = card(page, title);
    const photo = recipeCard.getByRole('img', {name: title});
    await expect.poll(() => photo.evaluate((image) => image.naturalWidth)).toBe(320);
    await photo.click();
    const details = page.getByRole('dialog', {name: title, exact: true});
    await expect(details.getByRole('group', {name: 'Number of servings'})).toContainText('4 servings');
    const calories = details.getByRole('row', {name: /^Calories/});
    await expect(calories.getByRole('cell').first()).toHaveText('226 kcal');
    await expect(calories.getByRole('cell').last()).toHaveText('904 kcal');
    await button(details, 'Increase servings').click();
    await expect(details.getByRole('group', {name: 'Number of servings'})).toContainText('5 servings');
    await expect(calories.getByRole('cell').last()).toHaveText('1130 kcal');
  }
  {
    const {page,go} = await setup({width: 390, language: 'en'});
    const requested = [];
    page.on('request', (request) => {
      const url = request.url();
      if (/\/assets\/\d+-[^/]+\.js$/.test(url)) requested.push(url);
    });
    await go('/recipes');
    const title = 'Savory Oats with Spinach and Poached Egg';
    await page.getByRole('searchbox', {name: 'Search recipes'}).fill(title);
    const recipeCard = card(page, title);
    const photo = recipeCard.getByRole('img', {name: title});
    await expect.poll(() => photo.evaluate((image) => image.naturalWidth)).toBe(336);
    assert.deepEqual(requested, [], 'Catalog cards do not fetch recipe instructions');
    await photo.click();
    const details = page.getByRole('dialog', {name: title, exact: true});
    await expect(button(details, 'Start cooking')).toBeVisible();
    await expect(details.getByText('Prep 8 min · Cook 14 min')).toBeVisible();
    await expect(details.getByText(/Cook the oats in 330 ml/)).toBeVisible();
    await button(details, 'Increase servings').click();
    await button(details, 'Increase servings').click();
    await expect(details.getByText(/Cook the oats in 660 mL/)).toBeVisible();
    assert.equal(requested.length, 1, 'Opening one recipe loads only its instruction batch');
  }
  for (const [hasStock,hasList] of [[false,true],[true,false],[true,true]]) {
    const entries = hasList ? {chicken_fillet:{quantity:2,amount:{value:2000,unit:'g'}}} : {};
    const pantryStock = hasStock ? {chicken_fillet:stock(200)} : {};
    const {page,go} = await setup({
      cart:cartSnapshot({pantryStock,entries}), planner:plannerSnapshot({activeStep:'summary',selectedDiet:'keto'}),
    });
    await go('/pantry');
    await button(page,'Що можна приготувати?').click();
    if (!hasStock) await button(page,'Переглянути всі рецепти').click();
    await expect(page.getByText(`Показано ${pageSize} із ${recipeCount} рецептів`)).toBeVisible();
    const found = await findDish(page);
    const matchStatus = hasStock ? /[1-9][0-9]?% за запасами/ : 'Потрібно придбати інгредієнти';
    await expect(found.getByText(matchStatus)).toBeVisible();
    await go('/shopping-list');
    assert.deepEqual((await stored(page,'cart')).data.pantryStock,pantryStock);
    assert.equal((await stored(page,'cart')).data.entries.chicken_fillet?.quantity,hasList?2:undefined);
  }
  {
    const {page,go,context} = await setup({
      cart:cartSnapshot({pantryStock:{chicken_fillet:stock(null,null)},customItems:[{id:'tea',name:'Чай вручну',quantity:1,category:'Інше',checked:false}]}),
      planner:plannerSnapshot({activeStep:'pantry',hasInitializedPlan:true,menuEntries:[dish]}),
      cookbook:snapshot(1,{favoriteIds:[dishId]}),
    });
    await go('/recipes');
    const found = await findDish(page);
    await expect(found.getByText('Уточніть кількість запасів')).toBeVisible();
    await go('/pantry');
    await button(page,'Видалити · Куряче філе').click();
    await expect(heading(page,'У холодильнику поки порожньо')).toBeVisible();
    await button(page,'Додати продукти').first().click();
    const picker = page.getByRole('dialog',{name:'Додати продукти'});
    await picker.getByRole('checkbox',{name:'Картопля',exact:true}).check();
    await button(picker,'Додати вибране').click();
    await button(page,'Редагувати · Картопля').click();
    const editor = page.getByRole('dialog',{name:'Картопля'});
    await editor.getByRole('textbox',{name:'Кількість'}).fill('325');
    await button(editor,'Готово').click();
    await page.reload();
    await expect(page.getByText('325 г',{exact:true})).toBeVisible();
    const persisted = await context.storageState();
    await context.close();
    const reopened = await setup({reuse:persisted});
    await reopened.go('/pantry');
    await expect(reopened.page.getByText('325 г',{exact:true})).toBeVisible();
    await reopened.go('/shopping-list');
    await expect(reopened.page.getByText('Чай вручну',{exact:true})).toBeVisible();
    await button(reopened.page,'Очистити').click();
    await expect(reopened.page.getByText('Чай вручну',{exact:true})).toHaveCount(0);
    assert.deepEqual((await stored(reopened.page,'cart')).data.pantryStock,{potato:stock(325)});
    await reopened.go('/pantry');
    await button(reopened.page,'Очистити все').click();
    await button(reopened.page,'Скасувати').click();
    await expect(reopened.page.getByText('325 г',{exact:true})).toBeVisible();
    await button(reopened.page,'Очистити все').click();
    await button(reopened.page,'Очистити запаси').click();
    await expect(heading(reopened.page,'У холодильнику поки порожньо')).toBeVisible();
    assert.deepEqual((await stored(reopened.page,'planner')).data.menuEntries,[{...dish,substitutions:{}}]);
    assert.deepEqual((await stored(reopened.page,'cookbook')).data.favoriteIds,[dishId]);
    await button(reopened.page,'Переглянути всі рецепти').click();
    await expect(reopened.page.getByText(`Показано ${pageSize} із ${recipeCount} рецептів`)).toBeVisible();
  }
  {
    const {page,go} = await setup({
      cart:cartSnapshot({pantryStock:{milk:stock(500,'ml')},entries:{chicken_fillet:{quantity:1},potato:{quantity:2}}},4),
      planner:plannerSnapshot({activeStep:'summary',hasInitializedPlan:true,menuEntries:[dish]}),
      cookbook:snapshot(1,{favoriteIds:[dishId]}),
    });
    await go('/pantry');
    await button(page,'Очистити все').click();
    const clearDialog = page.getByRole('dialog', { name: 'Очистити домашні запаси?' });
    await page.evaluate(() => new Promise((acquired) => {
      void navigator.locks.request('smakota-cart', () => new Promise((release) => {
        window.releaseTestCartLock = release;
        acquired();
      }));
    }));
    const confirmClear = button(clearDialog,'Очистити запаси');
    await confirmClear.click();
    await expect(confirmClear).toBeDisabled();
    assert.equal((await stored(page,'cart')).data.pantryStock.milk.quantity, 500);
    await page.evaluate(() => window.releaseTestCartLock());
    await expect(clearDialog).toBeHidden();
    await page.reload();
    await expect(heading(page,'У холодильнику поки порожньо')).toBeVisible();
    assert.equal((await stored(page,'cart')).data.entries.potato.quantity,2);
    assert.equal((await stored(page,'cart')).data.entries.chicken_fillet.quantity,1);
    assert.equal((await stored(page,'planner')).data.menuEntries.length,1);
    assert.equal((await stored(page,'cookbook')).data.favoriteIds.length,1);
  }
  {
    const {page,go} = await setup({
      cart:cartSnapshot({pantryIds:['milk'], items:{chicken_fillet:{quantity:1,checked:true}}},1),
      planner:plannerSnapshot({activeStep:'summary',plannedRecipeIds:[dishId]},1),
    });
    await go('/cook');
    await expect(heading(page,'Бюджет і вартість списку покупок')).toBeVisible();
    await expect.poll(async ()=>(await stored(page,'cart')).version).toBe(6);
    assert.equal((await stored(page,'cart')).data.entries.chicken_fillet.quantity,1);
    await go('/menu');
    await expect(button(page,dishTitle)).toBeVisible();
    await go('/pantry');
    await expect(page.getByText('Кількість не вказано',{exact:true})).toBeVisible();
    await page.reload();
    assert.equal((await stored(page,'cart')).data.entries.chicken_fillet.quantity,1);
  }
  {
    const {page,go} = await setup({cart:cartSnapshot({pantryStock:{}}),planner:plannerSnapshot({activeStep:'pantry'})});
    await go('/cook');
    await button(page,'Усе актуально — продовжити').click();
    await button(page,'Підібрати рецепти і бюджет').click();
    await expect(page.getByText('Заповнено 1 із 1 прийомів їжі')).toBeVisible();
    await expect(button(page,'З моїх продуктів удома')).toBeDisabled();
    assert.equal((await stored(page,'planner')).data.menuEntries.length,1);
    assert.deepEqual((await stored(page,'cart')).data.pantryStock,{});
    await go('/shopping-list');
    await expect(heading(page,'Порівняння кошиків')).toBeVisible();
    await expect(page.getByRole('main').getByText('Потрібно',{exact:true}).first()).toBeVisible();
  }
  {
    const title = 'Макаронна запіканка з яловичиною й томатами';
    const source = {...dish, id:'batch-source', recipeId:'tomato-beef-macaroni-bake', servings:2};
    const {page,go} = await setup({width:390, cart:cartSnapshot({pantryStock:{}}),
      planner:plannerSnapshot({menuEntries:[source], selectedDays:['mon','tue'], weeklyBudget:3000})});
    await go('/menu');
    await button(page,`Зафіксувати страву · ${title}`).click();
    await expect(button(page,`Зафіксувати страву · ${title}`)).toHaveAttribute('aria-pressed','true');
    await button(page,`Запланувати готові порції · ${title}`).click();
    const form = page.getByRole('dialog',{name:'Додати страву до меню'});
    await expect(form.getByRole('checkbox',{name:'Використати готові порції з тієї самої партії'})).toBeChecked();
    const incomplete = form.getByRole('checkbox',{name:'Погоджуюся з неповною оцінкою вартості'});
    if (await incomplete.isVisible()) await incomplete.check();
    await button(form,'Додати до меню').click();
    await expect(page.getByText('З готової партії')).toBeVisible();
    const planned = (await stored(page,'planner')).data.menuEntries;
    assert.equal(planned[1].leftoverOf,'batch-source');
    await go('/shopping-list');
    await expect(page.getByText('Потрібно',{exact:true}).first()).toBeVisible();
    await expect(page.getByText('Порівняння часткове до уточнення меню.')).toHaveCount(0);
    await go('/menu');
    await expect(page.getByText('Приготувати · 4 порції')).toBeVisible();
    await button(page,'Вівторок').click();
    await button(page,'Перегенерувати день · Вівторок').click();
    // Regenerating replaces a planned dish, so the change is confirmed first.
    await button(page.getByRole('dialog',{name:'Оновити вівторок?'}),'Оновити день').click();
    await expect(page.getByText('День оновлено.')).toBeVisible();
    const regenerated = (await stored(page,'planner')).data.menuEntries;
    assert.deepEqual(regenerated.find(({day})=>day==='mon'),planned[0]);
    assert.ok(regenerated.some(({day, recipeId})=>day==='tue' && recipeId!==source.recipeId));
  }
  for (const concurrentMenuEdit of [false, true]) {
    const {page,go} = await setup({cart:cartSnapshot({pantryStock:{}}),
      planner:plannerSnapshot({menuWeek:'2026-12-07', menuEntries:[], hasInitializedPlan:true})});
    await go('/menu');
    await page.getByText('Налаштування автопідбору',{exact:true}).click();
    await page.evaluate(() => new Promise((resolve) => {
      void navigator.locks.request('smakota-planner', () => new Promise((release) => {
        window.releasePlannerRegression = release;
        resolve();
      }));
    }));
    try {
      await button(page,'Оновити автоматичні страви').click();
      await page.evaluate((entry) => {
        const state = JSON.parse(localStorage.getItem('smakota-planner'));
        if (entry) state.data.menuEntries = [entry];
        else state.data.weeklyBudget = 4000;
        localStorage.setItem('smakota-planner',JSON.stringify(state));
      }, concurrentMenuEdit ? dish : null);
    } finally {
      await page.evaluate(() => window.releasePlannerRegression());
    }
    if (concurrentMenuEdit) {
      await expect(page.getByText('Не вдалося зберегти оновлення меню.', { exact: false })).toBeVisible();
      assert.deepEqual((await stored(page,'planner')).data.menuEntries,[dish]);
    } else {
      await expect(page.getByText('Автоматичні страви оновлено.')).toBeVisible();
      const { menuEntries, weeklyBudget } = (await stored(page,'planner')).data;
      assert.equal(menuEntries.length,1);
      assert.equal(weeklyBudget,4000);
    }
  }
  {
    const {page,go} = await setup({width:1720, cart:cartSnapshot({pantryStock:{}}),
      planner:plannerSnapshot({menuWeek:'2026-12-07', menuEntries:[], hasInitializedPlan:true})});
    await go('/menu');
    await button(page,'Додати страву · Понеділок · Обід').click();
    const add = page.getByRole('dialog',{name:'Додати страву до меню'});
    await add.getByRole('combobox',{name:'Рецепт',exact:true}).selectOption('roasted-chicken-potatoes');
    const confirmation = add.getByRole('checkbox',{name:/Погоджуюся/});
    if (await confirmation.isVisible()) await confirmation.check();
    await button(add,'Додати до меню').click();
    await expect(button(page,dishTitle)).toBeVisible();
    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === 'smakota-planner') throw new DOMException('Quota exceeded', 'QuotaExceededError');
        return original.call(this, key, value);
      };
    });
    await button(page,`Видалити страву · ${dishTitle}`).click();
    await expect(page.getByText('Не вдалося зберегти видалення в цьому меню.')).toBeVisible();
    await expect(page.getByText('Страву видалено.')).toHaveCount(0);
    await expect(button(page,dishTitle)).toBeVisible();
    await page.reload();
    await button(page,`Видалити страву · ${dishTitle}`).click();
    await expect(page.getByText('Страву видалено.')).toBeVisible();
    await page.reload();
    await expect(button(page,dishTitle)).toHaveCount(0);
    assert.equal((await stored(page,'planner')).data.menuEntries.length,0);
  }
  {
    const menuWeek = '2026-12-07';
    const {page,go} = await setup({width:1720, cart:cartSnapshot({pantryStock:{}}),
      planner:plannerSnapshot({menuWeek, menuEntries:[dish], diners:{adults:2,children:1}})});
    await go('/menu');
    await expect(button(page,'Тиждень')).toHaveAttribute('aria-pressed','true');
    await expect(page.getByRole('region',{name:'Неділя',exact:true})).toBeVisible();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),1720);
    await button(page,'Список').click();
    await expect(page.getByRole('region',{name:'Неділя',exact:true})).toHaveCount(0);
    await expect(button(page,dishTitle)).toBeVisible();
    await expect(page.getByText('За день на одну людину',{exact:true})).toBeVisible();
    await button(page,`Змінити або перенести · ${dishTitle}`).click();
    const edit = page.getByRole('dialog',{name:'Змінити страву в меню'});
    await edit.getByRole('combobox',{name:'День'}).selectOption('tue');
    await edit.getByRole('spinbutton',{name:'Кількість порцій'}).fill('3');
    const confirm = edit.getByRole('checkbox',{name:/Погоджуюся/});
    if (await confirm.isVisible()) await confirm.check();
    await button(edit,'Зберегти зміни').click();
    await expect(button(page.getByRole('region',{name:'Вівторок',exact:true}),dishTitle)).toBeVisible();
    await button(page,`Видалити страву · ${dishTitle}`).click();
    await expect(button(page,dishTitle)).toHaveCount(0);
    await button(page,'Скасувати видалення').click();
    await expect(button(page,dishTitle)).toBeVisible();
    await button(page,'Наступний тиждень').click();
    await expect(button(page,dishTitle)).toHaveCount(0);
    await button(page,'Копіювати попередній тиждень').click();
    await expect(button(page,dishTitle)).toBeVisible();
    const saved = (await stored(page,'planner')).data;
    assert.equal(saved.menuWeek,'2026-12-14');
    assert.notEqual(saved.menuEntries[0].id,dish.id);
    assert.equal(saved.menuEntries[0].servings,3);
    assert.equal(saved.savedMenuWeeks[menuWeek].entries[0].id,dish.id);
    await page.reload();
    await expect(button(page,dishTitle)).toBeVisible();
    await button(page,'Попередній тиждень').click();
    await expect.poll(async () => (await stored(page,'planner')).data.menuEntries[0].id).toBe(dish.id);
  }
  {
    const title = 'Макаронна запіканка з яловичиною й томатами';
    const week = '2026-12-07';
    const source = {...dish,id:'cooked-batch',recipeId:'tomato-beef-macaroni-bake',servings:2};
    const {page,go,context} = await setup({width:320,theme:'dark',cart:cartSnapshot({pantryStock:{pasta:stock(1000)}}),
      planner:plannerSnapshot({menuWeek:week,menuEntries:[source],selectedDays:['mon','tue']})});
    await go('/menu');
    await expect(button(page,'День')).toHaveAttribute('aria-pressed','true');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    await go('/shopping-list');
    await expect(page.getByText('Потрібно',{exact:true}).first()).toBeVisible();
    await go('/menu');
    const another = await context.newPage();
    await another.goto(origin + '/menu');
    const records = await Promise.all([page,another].map(async (tab) => {
      await button(tab,`Позначити приготованим · ${title}`).click();
      const record = tab.getByRole('dialog',{name:'Позначити приготованим'});
      await record.getByRole('spinbutton',{name:'Фактична кількість порцій'}).fill('4');
      return record;
    }));
    await Promise.all(records.map((record) => button(record,'Підтвердити приготування').click()));
    await Promise.all(records.map((record) => expect(record).toBeHidden()));
    await another.close();
    await expect(page.getByText('Приготовано · 4 порції')).toBeVisible();
    const cart = (await stored(page,'cart')).data;
    assert.equal(cart.cookingHistory[0].menuEntryId,source.id);
    assert.equal(cart.cookingHistory[0].menuWeek,week);
    assert.equal(cart.cookingHistory.length,1);
    const reservedPasta = cart.cookingHistory[0].deductions.find(({pantryId})=>pantryId==='pasta');
    assert.ok(reservedPasta?.value > 0);
    assert.ok(Math.abs(cart.pantryStock.pasta.quantity - (1000-reservedPasta.value)) < 1e-8);
    await button(page,`Запланувати готові порції · ${title}`).click();
    const schedule = page.getByRole('dialog',{name:'Додати страву до меню'});
    await button(schedule,'Додати до меню').click();
    await expect(page.getByText('Готові порції',{exact:true})).toBeVisible();
    await go('/shopping-list');
    await expect(heading(page,'Список покупок порожній')).toBeVisible();
    await go('/menu');
    await button(page,title).click();
    await expect(page.getByText('Приготовано',{exact:true})).toBeVisible();
    await expect(button(page,'Позначити приготованим')).toHaveCount(0);
    await button(page,'Закрити вікно').click();
    await button(page,'Наступний тиждень').click();
    await button(page,'Копіювати попередній тиждень').click();
    await expect(button(page,`Позначити приготованим · ${title}`)).toBeVisible();
    await go('/shopping-list');
    await expect(page.getByText('Потрібно',{exact:true}).first()).toBeVisible();
    assert.deepEqual((await stored(page,'cart')).data.pantryStock,cart.pantryStock);
    assert.equal((await stored(page,'cart')).data.cookingHistory.length,1);
  }
  {
    const {page,go} = await setup({width:320, planner:plannerSnapshot({activeStep:'dislikes', selectedDislikes:['onion']})});
    await go('/cook');
    await expect(heading(page,'Чи є харчові алергії?')).toBeVisible();
    await page.getByText('Небажані продукти (1)',{exact:true}).click();
    await expect(heading(page,'Продукти, які не подобаються')).toBeVisible();
    await expect(page.getByRole('button',{name:'Цибуля',exact:true})).toHaveAttribute('aria-pressed','true');
    await button(page,'Далі: Що вже є вдома').click();
    await button(page,'Усе актуально — продовжити').click();
    await page.getByRole('combobox',{name:'Режим меню'}).selectOption('economy');
    await page.getByText('Готувати на декілька днів',{exact:true}).tap();
    await expect(page.getByRole('checkbox',{name:/Готувати на декілька днів/})).toBeChecked();
    await page.getByRole('spinbutton',{name:'Точна сума, грн'}).fill('200');
    await expect.poll(async () => (await stored(page,'planner')).data.weeklyBudget).toBe(200);
    await page.reload();
    await expect(page.getByRole('combobox',{name:'Режим меню'})).toHaveValue('economy');
    await expect(page.getByRole('checkbox',{name:/Готувати на декілька днів/})).toBeChecked();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  }
  {
    const {page,go} = await setup({width:320,language:'en',theme:'dark',
      planner:plannerSnapshot({selectedAllergens:['dairy'],selectedDiet:'keto',selectedAppliances:[]}),
      cart:cartSnapshot({pantryStock:{}}),
    });
    await go('/recipes');
    await expect(heading(page,'Recipe Catalog')).toBeVisible();
    await expect(page.getByText('Your saved allergen exclusions are active.')).toBeVisible();
    const search = page.getByRole('searchbox',{name:'Search recipes'});
    await search.fill('Souvlaki');
    await expect(page.getByText('No recipes match your settings')).toBeVisible();
    await button(page,'Reset filters').click();
    await expect(page.getByText('Your saved allergen exclusions are active.')).toBeVisible();
    await search.fill('Souvlaki');
    await expect(page.getByText('No recipes match your settings')).toBeVisible();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    await button(page,'Edit allergen exclusions').click();
    assert.equal(new URL(page.url()).pathname,'/cook');
    await expect.poll(async ()=>(await stored(page,'planner')).data.selectedAllergens).toEqual(['dairy']);
  }
  {
    const {page,go} = await setup({cart: cartSnapshot({entries: {
      whipping_cream: {quantity: 1, amount: {value: 250, unit: 'ml'}},
      pork_loin: {quantity: 1, amount: {value: 1000, unit: 'g'}},
      vanilla_extract: {quantity: 1, amount: {value: 25, unit: 'ml'}},
    }})});
    await go('/shopping-list');
    const cream = page.getByRole('listitem').filter({hasText: 'Laciata 30'});
    const loin = page.getByRole('listitem').filter({hasText: 'Свиняча корейка'});
    // Price sources sit in the line details since shopping experience 2.1.
    await cream.getByRole('button', {name: /^Деталі · /}).click();
    await expect(cream.getByRole('link', {name: /Łaciata.*перевірено/})).toBeVisible();
    await expect(loin.getByText('Довідкова оцінка')).toBeVisible();
    await page.getByText('Позиції без ціни або сумісної упаковки', {exact:true}).click();
    await expect(page.getByText('Екстракт ванілі', {exact:true})).toBeVisible();
    await loin.getByRole('button', {name: /^Свиняча корейка/}).click();
    await button(page, 'Перенести в запаси').click();
    const transfer = page.getByRole('dialog', {name: 'Перенести покупки в запаси'});
    const quantity = transfer.getByRole('spinbutton', {name: 'Придбано · Свиняча корейка'});
    await expect(button(transfer, 'Підтвердити перенесення (0)')).toBeDisabled();
    await quantity.fill('720');
    await transfer.getByRole('combobox', {name: 'Одиниця · Свиняча корейка'}).selectOption('g');
    await button(transfer, 'Підтвердити перенесення (1)').click();
    await expect.poll(async () => (await stored(page, 'cart')).data.pantryStock.pork_loin).toEqual(stock(720));
  }
  {
    const {page,go} = await setup({width:320, theme:'dark', cart:cartSnapshot({}), planner:plannerSnapshot({
      menuEntries:[{...dish, recipeId:'lamingtons'}], weeklyBudget:600, usePantryForPlan:false,
    })});
    await go('/shopping-list');
    await expect(heading(page,'Вартість і бюджет')).toBeVisible();
    await expect(page.getByText('Вартість інгредієнтів у рецептах',{exact:true})).toBeVisible();
    await expect(page.getByText('У середньому за порцію страви',{exact:true})).toBeVisible();
    await expect(page.getByText('Вартість додаткових продуктів',{exact:true})).toBeVisible();
    await expect(page.getByText('Цілі упаковки у списку',{exact:true})).toBeVisible();
    await expect(page.getByText('Найнижча оцінка повного кошика',{exact:true})).toHaveCount(0);
    await button(page,'У магазині').click();
    await expect(heading(page,'Порівняння кошиків')).toHaveCount(0);
    await page.getByText('Додати власний товар',{exact:true}).click();
    await page.getByRole('textbox',{name:'Назва товару'}).fill('Горошок для салату');
    await page.getByRole('combobox',{name:'Категорія'}).selectOption('Заморожені продукти');
    await button(page,'Додати власну позицію').click();
    await expect(heading(page,'Заморожені продукти')).toBeVisible();
    await button(page,'Збільшити кількість · Горошок для салату').tap();
    await expect.poll(async () => (await stored(page, 'cart')).data.customItems[0].quantity).toBe(2);
    const unknown = page.getByRole('checkbox',{name:'Екстракт ванілі',exact:true});
    await expect(unknown).toBeVisible();
    assert.ok((await unknown.boundingBox()).height >= 32);
    await unknown.tap();
    await expect(unknown).toBeChecked();
    await page.reload();
    await expect(button(page,'У магазині')).toHaveAttribute('aria-pressed','true');
    await expect(unknown).toBeChecked();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    await button(page,'Перенести в запаси (1)').click();
    const transfer = page.getByRole('dialog',{name:'Перенести покупки в запаси'});
    await expect(transfer.getByText('Горошок для салату',{exact:true})).toHaveCount(0);
    await expect(button(transfer,'Підтвердити перенесення (0)')).toBeDisabled();
    await transfer.getByRole('spinbutton',{name:'Придбано · Екстракт ванілі'}).fill('10');
    await transfer.getByRole('combobox',{name:'Одиниця · Екстракт ванілі'}).selectOption('ml');
    await button(transfer,'Підтвердити перенесення (1)').click();
    await expect(transfer).toBeHidden();
    await expect(unknown).toHaveCount(0);
    await expect(button(page,'Перенести в запаси (1)')).toHaveCount(0);
    const saved = (await stored(page,'cart')).data;
    assert.deepEqual(saved.pantryStock.vanilla_extract,stock(10,'ml'));
    assert.equal(saved.pantryStock.green_peas,undefined);
    assert.equal(saved.customItems[0].checked,false);
    assert.equal(saved.entries.vanilla_extract.fulfilled,true);
    assert.equal(Object.keys(saved.unpricedPurchaseChecks).length,0);
  }
  {
    const {page,go} = await setup({
      cart:cartSnapshot({pantryStock:{}, entries:{chicken_fillet:{quantity:1,amount:{value:1000,unit:'g'}}}}),
    });
    await go('/shopping-list');
    const chicken = page.getByRole('listitem').filter({hasText:/Філе курчат/});
    await chicken.getByRole('button',{name:/^Філе курчат/}).click();
    assert.deepEqual((await stored(page,'cart')).data.pantryStock,{});
    await button(page,'Перенести в запаси').click();
    await button(page.getByRole('dialog',{name:'Перенести покупки в запаси'}),'Підтвердити перенесення (1)').click();
    await expect.poll(async ()=>(await stored(page,'cart')).data.pantryStock).toEqual({chicken_fillet:stock(1000)});
    await expect(chicken).toHaveCount(0);
  }
  {
    const cart = cartSnapshot({pantryStock:{potato:stock(3,'kg')},entries:{milk:{quantity:3}}},99);
    const planner = plannerSnapshot({menuEntries:[dish]},99);
    const {page,go} = await setup({cart,planner});
    await go('/pantry');
    await expect(heading(page,'У холодильнику поки порожньо')).toBeVisible();
    await go('/cook');
    await expect(heading(page,'Що приготувати?')).toBeVisible();
    assert.equal(await page.evaluate(()=>localStorage.getItem('smakota-cart')),cart);
    assert.equal(await page.evaluate(()=>localStorage.getItem('smakota-planner')),planner);
  }
  {
    const {page,go} = await setup({
      cart:cartSnapshot({
        pantryStock:{beef:stock(0.9,'kg'), potato:stock(600), carrot:stock(450), onion:stock(null,null)},
        pantryDetails:{carrot:{ingredientId:'carrot',name:null,expiresOn:'2000-01-01',openedOn:null,stock:stock(null,null)}},
      }),
    });
    await go('/');
    await button(page,/Відкрити покроковий рецепт.*Український домашній борщ/).click();
    const details = page.getByRole('dialog',{name:'Український домашній борщ',exact:true});
    const calorieRow = details.getByRole('row',{name:/^Калорії/});
    const calories = async (cell) => Number.parseFloat((await cell.innerText()).replace(/\s/g, '').replace(',', '.'));
    const perServing = await calories(calorieRow.getByRole('cell').first());
    const before = await calories(calorieRow.getByRole('cell').last());
    await button(details,'Збільшити кількість порцій').click();
    assert.equal(await calories(calorieRow.getByRole('cell').last()), before + perServing);

    await button(details,'Позначити приготованим').click();
    const cooking = page.getByRole('dialog',{name:'Позначити приготованим',exact:true});
    const beef = cooking.getByRole('spinbutton',{name:'Використано · Яловичина на кістці'});
    await beef.fill('500');
    await cooking.getByRole('combobox',{name:'Одиниця · Яловичина на кістці'}).selectOption('kg');
    await expect(beef).toHaveValue('0.5');
    await expect(cooking.getByText('Із запасів −500 г',{exact:true})).toBeVisible();
    await expect(cooking.getByText('Термін придатності минув. Списання немає.',{exact:true})).toBeVisible();
    const potato = cooking.getByRole('spinbutton',{name:'Використано · Картопля'});
    await cooking.getByRole('combobox',{name:'Одиниця · Картопля'}).selectOption('ml');
    await expect(potato).toHaveValue('');
    await button(cooking,'Підтвердити приготування').click();
    await expect.poll(async () => (await stored(page,'cart')).data.pantryStock).toEqual({
      beef:stock(0.4,'kg'), potato:stock(600), carrot:stock(450), onion:stock(null,null),
    });
  }
  {
    const {page,go} = await setup({theme:'dark',
      cart:cartSnapshot({
        pantryStock:{carrot:stock(1500),potato:stock(300)},
        pantryDetails:{
          carrot:{ingredientId:'carrot',name:null,expiresOn:'2026-12-15',openedOn:null,stock:stock(null,null)},
          potato:{ingredientId:'potato',name:null,expiresOn:'2026-12-13',openedOn:null,stock:stock(null,null)},
        },
      }),
      planner:plannerSnapshot({menuWeek:'2026-12-14',legacyMenuWeek:'2026-12-14',usePantryForPlan:true,
        menuEntries:[{...dish,recipeId:'vegetable-ragout',day:'fri'}]},4),
    });
    await page.clock.setFixedTime(new Date('2026-12-14T10:00:00Z'));
    await go('/pantry');
    await expect(page.getByText('Термін минув · 2026-12-13',{exact:true})).toBeVisible();
    await go('/menu');
    await page.getByText('Необхідні продукти на тиждень',{exact:true}).click();
    const carrot = page.getByRole('listitem').filter({hasText:'Морква'}).filter({hasText:'Потрібно'});
    await expect(carrot).toBeVisible();
    const amounts = carrot.locator('dd');
    const needed = await amounts.first().textContent();
    assert.match(needed,/^[1-9].*г$/);
    await expect(amounts.nth(1)).toHaveText(needed);
  }
  {
    const invalid = '{invalid';
    const {page,go} = await setup({cart:invalid,width:320,language:'en',theme:'dark'});
    await go('/pantry');
    await expect(page.getByText(/original data is still in your browser/)).toBeVisible();
    const download = page.waitForEvent('download');
    await button(page,'Download recovery data').click();
    assert.equal((await download).suggestedFilename(),'smakota-recovery.json');
    assert.equal(await page.evaluate(()=>localStorage.getItem('smakota-cart')),invalid);
  }
  {
    const {page,go} = await setup({cart:cartSnapshot({pantryStock:{potato:stock(325)}}),width:320,language:'en'});
    await page.addInitScript(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key,value) {
        if (key === 'smakota-cart') throw new DOMException('Quota exceeded','QuotaExceededError');
        return original.call(this,key,value);
      };
    });
    await go('/pantry');
    await button(page,'Clear all').click();
    const dialog = page.getByRole('dialog',{name:'Clear your pantry?'});
    await button(dialog,'Clear pantry').click();
    await expect(dialog.getByRole('alert')).toContainText('Could not save the changes');
    await button(dialog,'Cancel').click();
    await expect(page.getByText('325 g',{exact:true})).toBeVisible();
    await expect(page.getByText(/Browser storage is full/)).toBeVisible();
    assert.equal((await stored(page,'cart')).data.pantryStock.potato.quantity,325);
  }
  {
    const {page,go} = await setup({width:1440});
    await page.addInitScript(() => Object.defineProperty(window,'localStorage',{get() {
      throw new DOMException('Access denied','SecurityError');
    }}));
    await go('/recipes');
    await expect(page.getByText(/Збереження даних у браузері недоступне/)).toBeVisible();
    await expect(page.getByText(`Показано ${pageSize} із ${recipeCount} рецептів`)).toBeVisible();
    await go('/');
    await button(page,/Відкрити покроковий рецепт.*Український домашній борщ/).click();
    await button(page,'Почати готувати').click();
    await expect(page.getByRole('navigation',{name:'Кроки готування'})).toBeVisible();
  }
  {
    const ragoutId = 'vegetable-ragout';
    const entries = [
      {...dish,id:'ragout-monday',recipeId:ragoutId},
      {...dish,id:'ragout-tuesday',recipeId:ragoutId,day:'tue'},
      {...dish,id:'missing-wednesday',recipeId:'missing-recipe',day:'wed'},
    ];
    const choices = {5:'canned-tomatoes'};
    const raw = plannerSnapshot({menuEntries:entries,recipeSubstitutions:{[ragoutId]:choices},hasInitializedPlan:true});
    const {page,go} = await setup({width:1440,cart:cartSnapshot({}),planner:raw});
    await go('/menu');
    await expect(page.getByText(/Підсумки неповні/)).toBeVisible();
    await expect(page.getByText('Рецепт відсутній у каталозі. Замініть або видаліть страву.')).toBeVisible();
    await expect.poll(async ()=>(await stored(page,'planner')).version).toBe(4);
    assert.equal(await page.evaluate(()=>localStorage.getItem('smakota-planner:backup:v2')),raw);
    const monday = button(page,ragoutTitle).first();
    await monday.click();
    const recipe = page.getByRole('dialog',{name:ragoutTitle,exact:true});
    await button(recipe,/^Чим замінити\?/).first().click();
    let swap = page.getByRole('dialog',{name:'Чим замінити?'});
    await button(swap,'Повернути початковий продукт').click();
    await expect.poll(async ()=>(await stored(page,'planner')).data.menuEntries
      .slice(0,2).map(({substitutions})=>substitutions)).toEqual([{},choices]);
    assert.deepEqual((await stored(page,'planner')).data.recipeSubstitutions[ragoutId],choices);
    await button(recipe,'Почати готувати').click();
    await button(page,'Інгредієнти').click();
    await button(page,'Чим замінити?').first().click();
    swap = page.getByRole('dialog',{name:'Чим замінити?'});
    await button(swap,'Підтвердити заміну').click();
    await expect.poll(()=>page.evaluate(()=>{
      const key = Object.keys(localStorage).find((key)=>key.startsWith('smakota-cooking:vegetable-ragout') && key.endsWith('ragout-monday'));
      return key ? JSON.parse(localStorage.getItem(key)).data.substitutions : null;
    })).toEqual(choices);
    assert.deepEqual((await stored(page,'planner')).data.menuEntries.slice(0,2).map(({substitutions})=>substitutions),[{},choices]);
    await page.reload();
    await monday.click();
    await button(page,'Продовжити готувати').click();
    await button(page,'Інгредієнти').click();
    await expect(page.getByText(/Консервовані томати/i).first()).toBeVisible();
    await go('/shopping-list');
    await expect(page.getByText(/Сума неповна/)).toBeVisible();
    await expect(page.getByText('Порівняння часткове до уточнення меню.')).toBeVisible();
    await button(page,'Переглянути меню').click();
    await expect(heading(page,'Моє меню')).toBeVisible();
    const missingCard = page.getByRole('article').filter({hasText:'Рецепт відсутній у каталозі'});
    await expect(missingCard).toBeVisible();
    await button(page,'Видалити страву · Рецепт недоступний').click();
    await expect(page.getByText(/Підсумки неповні/)).toHaveCount(0);
    assert.deepEqual((await stored(page,'planner')).data.menuEntries.map(({substitutions})=>substitutions),[{},choices]);
  }
  {
    const {page,go} = await setup({width:320,theme:'dark',cart:cartSnapshot({
      customItems:[{id:'expense',name:'Чай вручну',quantity:1,category:'Інше',checked:false}],
    }),planner:plannerSnapshot({activeStep:'summary',hasInitializedPlan:true})});
    await go('/cook');
    await expect(button(page,'Автопідбір під бюджет')).toBeDisabled();
    await button(page,'Чернетка з неповними цінами').click();
    await expect(page.getByText('Заповнено 1 із 1 прийомів їжі')).toBeVisible();
    await expect(page.getByText(/Повну суму ще потрібно уточнити/)).toBeVisible();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  }
  {
    const {page,go} = await setup({cart:cartSnapshot({pantryStock:{potato:stock(325)}})});
    await page.addInitScript(() => {
      Object.defineProperty(navigator,'locks',{value:undefined});
      Object.defineProperty(window,'indexedDB',{value:undefined});
    });
    await go('/pantry');
    await button(page,'Очистити все').click();
    await button(page,'Очистити запаси').click();
    await expect(page.getByRole('alert')).toContainText('Не вдалося зберегти зміни');
    assert.equal((await stored(page,'cart')).data.pantryStock.potato.quantity,325);
  }
  {
    const validMilk = stock(1,'l');
    const raw = cartSnapshot({pantryStock:{potato:stock(1e12),milk:validMilk},customItems:[]});
    const {page,go} = await setup({cart:raw});
    await go('/pantry');
    const recoveryNotice = page.getByText(/Деякі поля збережених даних потребують відновлення/);
    await expect(page.getByRole('button',{name:'Партії · Картопля'})).toContainText('Кількість не вказано');
    await expect(recoveryNotice).toBeVisible();
    await page.reload();
    await expect(recoveryNotice).toBeVisible();
    assert.equal(await page.evaluate(()=>localStorage.getItem('smakota-cart')),raw);
    await button(page,'Редагувати · Картопля').click();
    await page.getByRole('textbox',{name:'Кількість'}).fill('250');
    await button(page,'Готово').click();
    await expect.poll(async()=>(await stored(page,'cart')).data.pantryStock.potato.quantity).toBe(250);
    assert.equal(await page.evaluate(()=>localStorage.getItem('smakota-cart:backup:v5')),raw);
    await page.reload();
    await expect(page.getByRole('button',{name:'Партії · Картопля'})).toContainText('250 г');
    await expect(recoveryNotice).toHaveCount(0);
    assert.deepEqual((await stored(page,'cart')).data.pantryStock.milk,validMilk);
  }
  for (const mode of ['locks','fallback','mixed']) {
    const {page,go,context} = await setup({width:1440,cart:cartSnapshot({
      pantryStock:{beef:stock(900)},entries:{chicken_fillet:{quantity:1,amount:{value:1000,unit:'g'}}},
    })});
    const other = await context.newPage();
    if (mode !== 'locks') await other.addInitScript(() => Object.defineProperty(navigator,'locks',{value:undefined}));
    if (mode === 'fallback') await page.addInitScript(() => Object.defineProperty(navigator,'locks',{value:undefined}));
    await Promise.all([go('/pantry'),other.goto(origin+'/pantry')]);
    await Promise.all([page,other].map(async (tab,index)=>{
      await button(tab,'Додати продукти').first().click();
      const picker = tab.getByRole('dialog',{name:'Додати продукти'});
      await picker.getByRole('checkbox',{name:index===0?'Картопля':'Молоко',exact:true}).check();
    }));
    await Promise.all([page,other].map((tab)=>button(tab,'Додати вибране').click()));
    await expect.poll(async()=>Object.keys((await stored(page,'cart')).data.pantryStock).sort(),{message:`Concurrent pantry additions with ${mode}`}).toEqual(['beef','milk','potato']);
    await Promise.all([go('/shopping-list'),other.goto(origin+'/shopping-list')]);
    await page.getByRole('listitem').filter({hasText:/Філе курчат/}).getByRole('button',{name:/^Філе курчат/}).click();
    const transfer = (tab)=>button(tab.getByRole('dialog',{name:'Перенести покупки в запаси'}),'Підтвердити перенесення (1)');
    await Promise.all([page,other].map((tab)=>button(tab,'Перенести в запаси').click()));
    await Promise.all([transfer(page).press('Enter'),transfer(other).press('Enter')]);
    await expect.poll(async()=> (await stored(page,'cart')).data.pantryStock.chicken_fillet?.quantity).toBe(1000);
    await Promise.all([go('/'),other.goto(origin+'/')]);
    const cook = (tab)=>tab.getByRole('dialog',{name:'Позначити приготованим',exact:true});
    await Promise.all([page,other].map(async (tab)=>{
      await button(tab,/Відкрити покроковий рецепт.*Український домашній борщ/).click();
      await button(tab,'Позначити приготованим').click();
      await cook(tab).getByRole('spinbutton',{name:'Використано · Яловичина на кістці'}).fill('100');
    }));
    await Promise.all([page,other].map((tab)=>cook(tab).getByRole('button',{name:'Підтвердити приготування'}).press('Enter')));
    await expect.poll(async()=> (await stored(page,'cart')).data.cookingHistory?.length).toBe(1);
    const saved = (await stored(page,'cart')).data;
    assert.equal(saved.pantryStock.beef.quantity,800,mode);
    assert.equal(saved.pantryStock.chicken_fillet.quantity,1000,mode);
    if (mode === 'mixed') {
      await Promise.all([go('/'),other.goto(origin+'/')]);
      await Promise.all([page,other].map(async (tab)=>{
        await button(tab,/Відкрити покроковий рецепт.*Український домашній борщ/).click();
        await button(tab,'Записати нове приготування').click();
        await cook(tab).getByRole('spinbutton',{name:'Використано · Яловичина на кістці'}).fill('100');
      }));
      await Promise.all([page,other].map((tab)=>button(cook(tab),'Підтвердити приготування').press('Enter')));
      await expect.poll(async()=> (await stored(page,'cart')).data.cookingHistory.length).toBe(2);
      assert.equal((await stored(page,'cart')).data.pantryStock.beef.quantity,700);
    }
    await context.close();
  }
  {
    const {page,go} = await setup({
      width:390, theme:'dark', cart:cartSnapshot({pantryStock:{chicken_fillet:stock(300)}}),
      planner:plannerSnapshot({hasInitializedPlan:true,menuEntries:[dish]},3),
    });
    await go('/menu');
    await button(page,`Змінити або перенести · ${dishTitle}`).click();
    const editor = page.getByRole('dialog',{name:'Змінити страву в меню'});
    await editor.getByRole('spinbutton',{name:'Кількість порцій'}).fill('12');
    await button(editor,'Зберегти зміни').click();
    await expect.poll(async()=>(await stored(page,'planner')).data.menuEntries[0].servings).toBe(12);
    await expect(page.getByText(/^≈ 2[\s\u00a0]?070 ккал$/)).toBeVisible();
    await expect(page.getByText(/401,47 ₴/).first()).toBeVisible();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await go('/shopping-list');
    const chicken = page.getByRole('listitem').filter({has:page.getByRole('button',{name:/^Філе курчат/})});
    await expect(chicken).toContainText('1,65 кг');
    await expect(chicken).toContainText('1,35 кг');
    await expect(chicken).toContainText('415,78');
    await go('/pantry');
    await button(page,'Редагувати · Куряче філе').click();
    await page.getByRole('textbox',{name:'Кількість'}).fill('700');
    await button(page,'Готово').click();
    await expect.poll(async()=>(await stored(page,'cart')).data.pantryStock.chicken_fillet.quantity).toBe(700);
    await go('/shopping-list');
    await expect(chicken).toContainText('950 г');
    await expect(chicken).not.toContainText('415,78');
    await page.reload();
    await expect(chicken).toContainText('950 г');
    await expect(chicken).toContainText('207,89');
  }
  {
    const {page,go} = await setup({width:390,cart:cartSnapshot({
      cookingHistory:[{id:ragoutCookingKey,recipeId:'vegetable-ragout',cookedAt:'2026-12-03T12:00:00Z',servings:4,deductions:[]}],
    })});
    await go('/');
    await openRagout(page);
    const details = page.getByRole('dialog',{name:ragoutTitle,exact:true});
    await button(details,/^Чим замінити\?/).first().click();
    const replacement = page.getByRole('dialog',{name:'Чим замінити?'});
    await button(replacement,'Підтвердити заміну').click();
    await expect(details.getByRole('listitem').filter({hasText:'Консервовані томати у власному соку'})).toBeVisible();
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),ragoutCookingKey),null);
    await button(page,'Готувати знову').click();
    await button(page,'Інгредієнти').click();
    await expect(page.getByRole('listitem').filter({hasText:'Консервовані томати у власному соку'})).toBeVisible();
    await expect.poll(()=>readRagoutSession(page)).toMatchObject({substitutions:{5:'canned-tomatoes'}});
    assert.equal((await stored(page,'cart')).data.cookingHistory[0].id,ragoutCookingKey);
  }
  {
    const {page,go,context} = await setup({width:1440});
    const stale = await context.newPage();
    await Promise.all([go('/'),stale.goto(origin+'/',{waitUntil:'domcontentloaded'})]);
    await Promise.all([page,stale].map(openRagout));
    await button(page,'Почати готувати').click();
    await button(page,'Далі').click();
    await expect.poll(()=>readRagoutSession(page)).toMatchObject({index:1,completed:['01'],servings:4});
    // A checklist edit and a resume from the older tab must retain the first tab's progress.
    await stale.getByRole('dialog',{name:ragoutTitle,exact:true}).locator('ol button[aria-pressed]').nth(2).click();
    await expect.poll(()=>readRagoutSession(stale)).toMatchObject({index:1,completed:['01','03'],servings:4});
    await button(stale,'Почати готувати').click();
    await expect(stale.getByText(/^Крок 2 із /)).toBeVisible();
    await expect.poll(()=>readRagoutSession(stale)).toMatchObject({index:1,completed:['01','03'],servings:4});
  }
  {
    const {page,go} = await setup({width:320,language:'en',theme:'dark',cart:cartSnapshot({entries:{
      potato:{quantity:1,amount:{value:1000,unit:'g'}}, cabbage:{quantity:1,amount:{value:1000,unit:'g'}},
    }})});
    await page.clock.setFixedTime(new Date('2026-12-09T10:00:00+02:00'));
    await go('/shopping-list');
    await button(page,'Multiple stores').click();
    await expect(page.getByText('Savings versus one store', {exact:false})).toBeVisible();
    await page.getByRole('textbox', {name:'Travel or delivery per store, UAH'}).fill('100');
    await expect(page.getByText('Savings versus one store', {exact:false})).toHaveCount(0);
    await page.getByRole('combobox', {name:'Maximum stores'}).selectOption('1');
    await expect(page.getByText(/Groceries 28\.44\s+UAH · Travel or delivery 100\.00\s+UAH/)).toBeVisible();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    await button(page,'One store').click();
    await expect(page.getByRole('heading',{name:'Basket comparison'})).toBeVisible();
    await go('/');
    await page.getByRole('button',{name:/Open.*Ukrainian.*borsch/i}).first().click();
    const details = page.getByRole('dialog');
    await details.getByText(/Recipe and shopping costs/).click();
    await expect(details.getByText('Ingredients used',{exact:true})).toBeVisible();
    await expect(details.getByText('Whole packs to buy',{exact:true})).toBeVisible();
  }
  assert.deepEqual(errors,[]);
  console.log('Browser passed: mobile and desktop menu layouts, week switching, copying, moves, portions, removal and undo, cooked batches and shopping updates, empty pantry and all 508 recipes, theme navigation with empty stock, compact mobile filters, responsive photo, cookbook integration, English details and serving controls, pagination, inventory/basket combinations, unknown quantities, edit and clear, reload/reopen, legacy v1 and v4, pinned local regeneration, saved auto-plan settings, menu generation, safe filter reset, 320px English dark mode, preservation of newer snapshots, nutrition scaling, storage recovery, quota and deny failures, scoped substitutions, visible menu conflicts, partial-price drafts, concurrent edits, transfers and cooking deductions, cooking progress, menu-to-basket arithmetic, price statuses, checked split-basket savings and trip cost, recipe price breakdown, measured transfer, and browser console diagnostics.');
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.httpServer.close(resolve));
}
