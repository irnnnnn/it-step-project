import assert from 'node:assert/strict';
import { chromium, expect } from 'playwright/test';
import { preview } from 'vite';

const server = process.env.SMAKOTA_URL ? undefined : await preview({ preview: { host: '127.0.0.1', port: 0 } });
const origin = process.env.SMAKOTA_URL ?? `http://127.0.0.1:${server.httpServer.address().port}`;
let browser;
const errors = [];
const stored = (page, key) => page.evaluate((key) => JSON.parse(localStorage.getItem('smakota-' + key)),key);
const snapshot = (version, data) => JSON.stringify({version, data});
const button = (page,name) => page.getByRole('button',{name,exact:typeof name === 'string'});
const heading = (page,name) => page.getByRole('heading',{name,exact:true});
const dishTitle = 'Запечена картопля з курячим філе та часником';
const dishId = 'roasted-chicken-potatoes';
const dish = { id:'manual-1', recipeId:dishId, day:'mon', meal:'dinner', servings:4, source:'manual' };
const stock = (quantity,unit='g') => ({quantity,unit});
const cartSnapshot = (data,version=5) => snapshot(version,{selectedStoreId:'atb',...data});
const plannerSnapshot = (data,version=2) => snapshot(version,{
  selectedDays:['mon'], selectedMeals:['dinner'], selectedAppliances:['oven','stove'],
  hasSelectedAppliances:true,...data,
});
const card = (page,title) => page.getByRole('article').filter({has:heading(page,title)});

async function setup({ cart, planner, cookbook, width=390, language='uk', theme='light', reuse } = {}) {
  const localStorage = [{name:'smakota-lang',value:language},{name:'smakota-theme',value:theme}];
  for (const [key,value] of Object.entries({cart, planner, cookbook})) if (value) localStorage.push({name:'smakota-'+key,value});
  const context = await browser.newContext({
    viewport:{width,height:823}, isMobile:width<700, hasTouch:width<700, reducedMotion:'reduce',
    storageState:reuse ?? {cookies:[],origins:[{origin,localStorage}]},
  });
  await context.route('https://fonts.googleapis.com/**',route => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror',error=>errors.push(error.message));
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
    await expect(page.getByText('Показано 24 із 150 рецептів')).toBeVisible();
    await expect(page.getByRole('article').first()).toContainText('Потрібно придбати інгредієнти');
    await expect(page.getByRole('article').first()).toContainText('Легкий');
    await expect(page.getByText(/0% за запасами/)).toHaveCount(0);
    await page.getByText('Додаткові фільтри',{exact:true}).click();
    await expect(page.getByRole('checkbox',{name:'Усі інгредієнти є вдома'})).not.toBeChecked();
    await page.getByRole('checkbox',{name:'Усі інгредієнти є вдома'}).check();
    await expect(page.getByText(/Вимкніть фільтр наявності/)).toBeVisible();
    await button(page,'Скинути фільтри').click();
    await expect(page.getByText('Показано 24 із 150 рецептів')).toBeVisible();
    for (const count of [48,72,96,120,144,150]) {
      await button(page,'Показати більше рецептів').click();
      await expect(page.getByText(`Показано ${count} із 150 рецептів`)).toBeVisible();
    }
    const titles = await page.getByRole('article').getByRole('heading').allTextContents();
    assert.equal(new Set(titles).size,150);
    await page.getByRole('searchbox',{name:'Пошук рецептів'}).fill('Apfelstrudel');
    await expect(page.getByText('Показано 1 із 1 рецептів')).toBeVisible();
    await button(page,'Скинути фільтри').click();
    await expect(page.getByText('Показано 24 із 150 рецептів')).toBeVisible();
    await go('/shopping-list');
    assert.equal(Object.keys((await stored(page,'cart'))?.data.entries ?? {}).length,0);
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
    await expect(page.getByText('Показано 24 із 150 рецептів')).toBeVisible();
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
    assert.deepEqual((await stored(reopened.page,'planner')).data.menuEntries,[dish]);
    assert.deepEqual((await stored(reopened.page,'cookbook')).data.favoriteIds,[dishId]);
    await button(reopened.page,'Переглянути всі рецепти').click();
    await expect(reopened.page.getByText('Показано 24 із 150 рецептів')).toBeVisible();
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
    await expect.poll(async ()=>(await stored(page,'cart')).version).toBe(5);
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
      cart:cartSnapshot({pantryStock:{beef:stock(0.9,'kg'), potato:stock(600), onion:stock(null,null)}}),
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
    const potato = cooking.getByRole('spinbutton',{name:'Використано · Картопля'});
    await cooking.getByRole('combobox',{name:'Одиниця · Картопля'}).selectOption('ml');
    await expect(potato).toHaveValue('');
    await button(cooking,'Підтвердити приготування').click();
    await expect.poll(async () => (await stored(page,'cart')).data.pantryStock).toEqual({
      beef:stock(0.4,'kg'), potato:stock(600), onion:stock(null,null),
    });
  }
  assert.deepEqual(errors,[]);
  console.log('Browser passed: empty pantry and all 150 recipes, pagination, three other inventory/basket combinations, unknown quantities, edit and clear, reload/reopen, legacy v1 and v4, menu generation, safe filter reset, 320px English dark mode, preservation of newer snapshots, nutrition scaling, and compatible cooking deductions.');
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.httpServer.close(resolve));
}
