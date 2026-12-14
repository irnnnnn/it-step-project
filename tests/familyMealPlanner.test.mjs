import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { fillEmptyMenuSlots, getMenuRecipeSelections, getMenuSlots, getResolvedMenuSelections, regenerateMenu, replaceMenuDish, resolveMenuEntries } from '../src/lib/mealPlan.ts';
import { createMenuBudgetEvaluator } from '../src/lib/menuBudget.ts';
import { buildMenuBudgetBreakdown, shortageIngredientCost } from '../src/lib/menuBudgetBreakdown.ts';
import { clearMenuDay, copyMenuDish, dominantMenuServings, isCookedEntry, pantryPlanningPriority, removeMenuBatch, rescaleMenuServings,
  servingsRecalculationCandidates, summarizeMenuChange } from '../src/lib/menuFamilyPlanner.ts';
import { DEFAULT_MENU_PREFERENCES, MENU_MODES, MENU_RUN_MODES } from '../src/lib/menuPreferences.ts';
import { getRecipePriceIndex } from '../src/lib/recipeServingCost.ts';
import { restorePlanner } from '../src/lib/plannerStorage.ts';

const unrestricted = { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' };
const recipe = (id, pantryId, { value = 200, minutes = 30, meals = ['lunch', 'dinner'], difficulty = 'easy' } = {}) => ({
  id, title: id, baseServings: 2, ingredients: [{ pantryId, name: pantryId, amount: { value, unit: 'g' } }],
  english: { title: id, ingredients: [] }, meals, diets: [], allergens: [], dislikableIngredients: [], appliances: ['stove'],
  difficulty, cookingTimeMinutes: minutes,
});
const borscht = recipe('borscht', 'beetroot', { value: 400 });
const rice = recipe('rice', 'rice', { value: 300 });
const pasta = recipe('pasta', 'pasta', { value: 250, minutes: 15 });
const buckwheat = recipe('buckwheat', 'buckwheat', { value: 200, minutes: 90, difficulty: 'medium' });
const catalog = new Map([borscht, rice, pasta, buckwheat].map((item) => [item.id, item]));
const store = { products: [
  { pantryMatchId: 'beetroot', unit: '1000 г', priceUah: 40 },
  { pantryMatchId: 'rice', unit: '1000 г', priceUah: 60 },
  { pantryMatchId: 'pasta', unit: '500 г', priceUah: 50 },
  { pantryMatchId: 'buckwheat', unit: '1000 г', priceUah: 70 },
] };
const entry = (id, day, recipeId, servings, extra = {}) => ({ id, day, meal: 'dinner', recipeId, servings, ...extra });
const groceries = (entries, pantry = {}) => calculateGroceries(getMenuRecipeSelections(entries, catalog, unrestricted), pantry, store);
const need = (result, id) => result.needs.find(({ pantryId }) => pantryId === id);

test('scales ingredients for menus of 1, 2 and 4 people', () => {
  const menu = [entry('a', 'mon', 'rice', 2), entry('b', 'tue', 'pasta', 2)];
  const amounts = [1, 2, 4].map((people) => {
    const scaled = rescaleMenuServings(menu, new Set(['a', 'b']), people);
    return [need(groceries(scaled), 'rice').required.value, need(groceries(scaled), 'pasta').required.value];
  });
  assert.deepEqual(amounts, [[150, 125], [300, 250], [600, 500]]);
});

test('changes servings only for the chosen dishes and leaves cooked batches unchanged', () => {
  const menu = [entry('a', 'mon', 'rice', 2), entry('b', 'tue', 'pasta', 2), entry('c', 'wed', 'borscht', 2)];
  const prepared = new Map([['c', { recipeId: 'borscht', servings: 2 }]]);
  const next = rescaleMenuServings(menu, new Set(['b', 'c']), 5, prepared);
  assert.deepEqual(next.map(({ servings }) => servings), [2, 5, 2]);
  assert.equal(next[0], menu[0]);
  assert.equal(rescaleMenuServings(menu, new Set(['a']), 0), menu);
  assert.equal(rescaleMenuServings(menu, new Set(['a']), 2), menu);
});

test('different days keep different serving counts and a people change proposes only the common ones', () => {
  const menu = [entry('a', 'mon', 'rice', 2), entry('b', 'tue', 'pasta', 2), entry('c', 'sat', 'borscht', 6),
    entry('d', 'sun', 'rice', 2)];
  assert.equal(dominantMenuServings(menu), 2);
  assert.deepEqual(servingsRecalculationCandidates(menu, 3), ['a', 'b', 'd']);
  assert.deepEqual(servingsRecalculationCandidates(menu, 2), []);
  const prepared = new Map([['a', { recipeId: 'rice', servings: 2 }]]);
  assert.deepEqual(servingsRecalculationCandidates(menu, 3, prepared), ['b', 'd']);
  assert.deepEqual(servingsRecalculationCandidates([], 3), []);
});

test('four borscht servings cooked on Monday for two days are bought once', () => {
  const menu = [entry('cook', 'mon', 'borscht', 2), entry('eat', 'tue', 'borscht', 2, { leftoverOf: 'cook' })];
  const selections = getMenuRecipeSelections(menu, catalog, unrestricted);
  assert.equal(selections.length, 1);
  assert.equal(selections[0].servings, 4);
  assert.equal(need(groceries(menu), 'beetroot').required.value, 800);
  // Changing the portions changes the batch, not a second purchase.
  const more = rescaleMenuServings(menu, new Set(['eat']), 3);
  assert.equal(need(groceries(more), 'beetroot').required.value, 1000);
});

test('pantry stock is subtracted once for a linked batch and a cooked batch is not bought again', () => {
  const menu = [entry('cook', 'mon', 'borscht', 2), entry('eat', 'tue', 'borscht', 2, { leftoverOf: 'cook' })];
  const result = groceries(menu, { beetroot: { quantity: 300, unit: 'g' } });
  assert.equal(need(result, 'beetroot').shortage.value, 500);
  const prepared = new Map([['cook', { recipeId: 'borscht', servings: 4 }]]);
  const rows = resolveMenuEntries(menu, catalog, unrestricted, undefined, prepared);
  assert.deepEqual(getResolvedMenuSelections(rows, undefined, prepared), []);
  assert.ok(isCookedEntry(menu[1], prepared));
});

test('removing a cooking dish with linked portions offers both outcomes without double counting', () => {
  const menu = [entry('cook', 'mon', 'borscht', 2), entry('eat', 'tue', 'borscht', 2, { leftoverOf: 'cook' }),
    entry('more', 'wed', 'borscht', 1, { leftoverOf: 'cook' }), entry('x', 'mon', 'rice', 2, { meal: 'lunch' })];
  const all = removeMenuBatch(menu, 'cook', 'with-portions');
  assert.deepEqual(all.map(({ id }) => id), ['x']);
  const kept = removeMenuBatch(menu, 'cook', 'keep-portions');
  assert.deepEqual(kept.map(({ id, leftoverOf, source }) => [id, leftoverOf, source]), [
    ['eat', undefined, 'manual'], ['more', 'eat', undefined], ['x', undefined, undefined]]);
  assert.equal(need(groceries(kept), 'beetroot').required.value, 600);
  // A cooked batch is never removed by these tools.
  const prepared = new Map([['cook', { recipeId: 'borscht', servings: 5 }]]);
  assert.equal(removeMenuBatch(menu, 'cook', 'with-portions', prepared), menu);
  // A far portion cannot be relinked and becomes its own cooking.
  const far = [entry('cook', 'mon', 'borscht', 2), entry('eat', 'tue', 'borscht', 2, { leftoverOf: 'cook' }),
    entry('late', 'wed', 'borscht', 2, { leftoverOf: 'cook' })];
  const relinked = removeMenuBatch([...far.slice(0, 2), { ...far[2], day: 'thu' }], 'cook', 'keep-portions');
  assert.equal(relinked[1].leftoverOf, 'eat');
  const independent = removeMenuBatch([...far.slice(0, 2), { ...far[2], day: 'fri' }], 'cook', 'keep-portions');
  assert.deepEqual(independent.map(({ id, leftoverOf, source }) => [id, leftoverOf, source]), [['eat', undefined, 'manual'], ['late', undefined, 'manual']]);
  assert.equal(need(groceries(independent), 'beetroot').required.value, 800);
});

test('clearing a day keeps cooked dishes and lists portions linked on other days', () => {
  const menu = [entry('cook', 'mon', 'borscht', 2), entry('eat', 'tue', 'borscht', 2, { leftoverOf: 'cook' }),
    entry('done', 'mon', 'rice', 2, { meal: 'lunch' }), entry('tue', 'tue', 'pasta', 2, { meal: 'lunch' })];
  const prepared = new Map([['done', { recipeId: 'rice', servings: 2 }]]);
  const result = clearMenuDay(menu, 'mon', prepared);
  assert.deepEqual(result.entries.map(({ id }) => id), ['done', 'tue']);
  assert.deepEqual(result.removed.map(({ id }) => id), ['cook', 'eat']);
  assert.deepEqual(result.linkedElsewhere.map(({ id }) => id), ['eat']);
  assert.deepEqual(result.keptCooked.map(({ id }) => id), ['done']);
});

test('copying a portion meal creates an independent manual dish', () => {
  const menu = [entry('cook', 'mon', 'borscht', 2), entry('eat', 'tue', 'borscht', 2, { leftoverOf: 'cook', pinned: true })];
  const copied = copyMenuDish(menu, 'eat', { day: 'fri', meal: 'lunch' }, 'copy');
  assert.deepEqual(copied[2], { id: 'copy', day: 'fri', meal: 'lunch', recipeId: 'borscht', servings: 2, source: 'manual', substitutions: {} });
  assert.equal(copyMenuDish(menu, 'eat', { day: 'fri', meal: 'lunch' }, 'cook'), menu);
  assert.equal(need(groceries(copied), 'beetroot').required.value, 1200);
});

test('replaces one dinner and keeps every other planned dish', () => {
  const manual = entry('m', 'mon', 'rice', 2, { meal: 'lunch', source: 'manual' });
  const target = entry('t', 'tue', 'pasta', 3, { source: 'automatic' });
  const other = entry('o', 'wed', 'buckwheat', 2, { source: 'automatic' });
  const options = { slots: getMenuSlots(['mon', 'tue', 'wed'], ['lunch', 'dinner']), recipes: [...catalog.values()], servings: 2,
    evaluate: createMenuBudgetEvaluator({}, store), weeklyBudget: 1000 };
  const result = replaceMenuDish([manual, target, other], 't', options);
  assert.equal(result.status, 'replaced');
  assert.equal(result.entries[0], manual);
  assert.equal(result.entries[2], other);
  assert.notEqual(result.entry.recipeId, 'pasta');
  assert.deepEqual([result.entry.id, result.entry.day, result.entry.meal, result.entry.servings], ['t', 'tue', 'dinner', 3]);
  const linked = [entry('cook', 'mon', 'borscht', 2), entry('eat', 'tue', 'borscht', 2, { leftoverOf: 'cook' })];
  assert.equal(replaceMenuDish(linked, 'cook', options).status, 'linked');
  assert.equal(replaceMenuDish(linked, 'eat', options).status, 'linked');
  const prepared = new Map([['t', { recipeId: 'pasta', servings: 3 }]]);
  assert.equal(replaceMenuDish([target], 't', { ...options, preparedBatches: prepared }).status, 'cooked');
  assert.equal(replaceMenuDish([target], 't', { ...options, excludedRecipeIds: ['rice', 'buckwheat', 'borscht'] }).status, 'none');
  // Over the weekly limit a swap may still lower the cost, but never raise it.
  const tight = replaceMenuDish([target], 't', { ...options, weeklyBudget: 1 });
  const cost = (recipeId) => options.evaluate([{ recipe: catalog.get(recipeId), servings: 3, day: 'tue' }]).amountUah;
  if (tight.status === 'replaced') assert.ok(cost(tight.entry.recipeId) <= cost('pasta'));
});

test('auto-planning fills only open slots of a partly planned week and quick mode prefers short recipes', () => {
  const manual = entry('m', 'mon', 'borscht', 2, { source: 'manual' });
  const base = { slots: getMenuSlots(['mon', 'tue'], ['dinner']), recipes: [buckwheat, pasta, borscht], servings: 2, excludedRecipeIds: ['borscht'],
    evaluate: createMenuBudgetEvaluator({}, { products: [...store.products.filter(({ pantryMatchId }) => pantryMatchId !== 'pasta'),
      { pantryMatchId: 'pasta', unit: '500 г', priceUah: 150 }] }), weeklyBudget: 1000 };
  const economy = fillEmptyMenuSlots([manual], { ...base, preferences: { ...DEFAULT_MENU_PREFERENCES, mode: 'economy' } });
  assert.equal(economy[0], manual);
  assert.equal(economy.length, 2);
  assert.equal(economy[1].day, 'tue');
  assert.equal(economy[1].recipeId, 'buckwheat');
  const quick = fillEmptyMenuSlots([manual], { ...base, runMode: 'quick' });
  assert.equal(quick[1].recipeId, 'pasta');
});

test('pantry mode prefers dishes that use stock expiring this week and ignores expired lots', () => {
  const lot = (ingredientId, expiresOn) => ({ id: ingredientId, ingredientId, name: null, stock: { quantity: 500, unit: 'g' },
    acquiredOn: null, expiresOn, openedOn: null, createdAt: null, updatedAt: null, note: null });
  const dated = { today: '2026-12-14', week: '2026-12-14', lots: [lot('buckwheat', '2026-12-16'), lot('rice', '2026-12-10')] };
  const priority = pantryPlanningPriority({ pasta: { quantity: 0, unit: 'g' }, rice: { quantity: 200, unit: 'g' } }, dated);
  assert.deepEqual([...priority].sort(), [['buckwheat', 2], ['rice', 1]]);
  const options = { slots: getMenuSlots(['mon'], ['dinner']), recipes: [pasta, buckwheat], servings: 2,
    evaluate: createMenuBudgetEvaluator({ buckwheat: { quantity: 500, unit: 'g' } }, store), weeklyBudget: 1000 };
  assert.equal(fillEmptyMenuSlots([], { ...options, runMode: 'quick' })[0].recipeId, 'pasta');
  assert.equal(fillEmptyMenuSlots([], { ...options, runMode: 'pantry', pantryPriority: priority })[0].recipeId, 'buckwheat');
});

test('regenerating keeps manual, pinned and cooked dishes', () => {
  const manual = entry('m', 'mon', 'rice', 2, { source: 'manual' });
  const pinned = entry('p', 'tue', 'pasta', 2, { source: 'automatic', pinned: true });
  const auto = entry('a', 'wed', 'pasta', 2, { source: 'automatic' });
  const options = { slots: getMenuSlots(['mon', 'tue', 'wed'], ['dinner']), recipes: [...catalog.values()], servings: 2,
    evaluate: createMenuBudgetEvaluator({}, store), weeklyBudget: 1000 };
  const next = regenerateMenu([manual, pinned, auto], options);
  assert.equal(next[0], manual);
  assert.equal(next[1], pinned);
  const summary = summarizeMenuChange([manual, pinned, auto], next);
  assert.deepEqual(summary, { added: 1, removed: 1, changed: 0, kept: 2 });
});

test('weekly budget separates all ingredients, missing quantities, whole packs and the remaining limit', () => {
  const menu = [entry('cook', 'mon', 'borscht', 2), entry('eat', 'tue', 'borscht', 2, { leftoverOf: 'cook' }), entry('r', 'wed', 'rice', 2)];
  const pantry = { beetroot: { quantity: 300, unit: 'g' } };
  const prices = getRecipePriceIndex(store);
  const quote = createMenuBudgetEvaluator(pantry, store)(getMenuRecipeSelections(menu, catalog, unrestricted));
  const breakdown = buildMenuBudgetBreakdown({ ingredientsUah: 0.8 * 40 + 0.3 * 60, ingredientsIncomplete: false,
    needs: groceries(menu, pantry).needs, prices, quote, weeklyBudget: 200 });
  assert.deepEqual(breakdown.ingredients, { amountUah: 50, incomplete: false });
  // 500 g beetroot and 300 g rice are missing after pantry stock.
  assert.deepEqual(breakdown.toBuy, { amountUah: 38, incomplete: false, items: 2 });
  // Test offers carry no verification date, so they are reference prices and never presented as current store prices.
  assert.deepEqual(breakdown.packages, { amountUah: 100, incomplete: false, status: 'reference' });
  assert.ok(breakdown.referencePriced > 0);
  assert.equal(breakdown.remainingUah, 100);
  assert.equal(breakdown.unpriced, 0);
});

test('unknown prices stay visible instead of being counted as zero', () => {
  const mystery = recipe('mystery', 'saffron', { value: 2 });
  const rows = calculateGroceries([{ recipe: mystery, servings: 2 }], {}, store);
  const cost = shortageIngredientCost(rows.needs, getRecipePriceIndex(store));
  assert.deepEqual(cost, { amountUah: 0, unpriced: 1, items: 1 });
  const quote = createMenuBudgetEvaluator({}, store)([{ recipe: mystery, servings: 2 }]);
  const breakdown = buildMenuBudgetBreakdown({ ingredientsUah: 0, ingredientsIncomplete: true, needs: rows.needs,
    prices: getRecipePriceIndex(store), quote, weeklyBudget: 100 });
  assert.equal(breakdown.unpriced, 1);
  assert.equal(breakdown.toBuy.incomplete, true);
  assert.notEqual(breakdown.packages.status, 'verified');
});

test('one-off planning strategies are never persisted outside the synced menu modes', () => {
  assert.deepEqual([...MENU_MODES].sort(), ['balanced', 'economy', 'variety']);
  assert.ok(MENU_RUN_MODES.includes('quick') && MENU_RUN_MODES.includes('pantry'));
  assert.equal(restorePlanner({ menuPreferences: { mode: 'quick' } }).menuPreferences.mode, 'balanced');
  assert.equal(restorePlanner({ menuPreferences: { mode: 'pantry' } }).menuPreferences.mode, 'balanced');
});

test('cloud sync round trips rescaled, relinked and copied meals within the existing menu entry schema', async () => {
  const { encodeRecords, projectSnapshots, rawSnapshot } = await import('../src/lib/firebase/syncRecords.ts');
  const week = '2026-12-07';
  const menu = [entry('cook', 'mon', 'ukrainian-borscht', 2, { source: 'manual' }),
    entry('eat', 'tue', 'ukrainian-borscht', 2, { leftoverOf: 'cook', source: 'automatic' }),
    entry('late', 'wed', 'ukrainian-borscht', 2, { leftoverOf: 'cook', source: 'automatic' })];
  const changed = copyMenuDish(rescaleMenuServings(removeMenuBatch(menu, 'cook', 'keep-portions'), new Set(['eat', 'late']), 4),
    'late', { day: 'fri', meal: 'lunch' }, 'copy-1');
  const snapshot = { 'smakota-planner': rawSnapshot({ menuWeek: week, legacyMenuWeek: week, hasInitializedPlan: true, menuEntries: changed }, 4) };
  const { records, issues } = await encodeRecords(snapshot, week);
  assert.deepEqual(issues, []);
  const allowed = ['week', 'entryId', 'recipeId', 'day', 'meal', 'servings', 'source', 'pinned', 'leftoverOf', 'position'];
  const entries = records.filter(({ collection }) => collection === 'menuEntries');
  assert.equal(entries.length, 3);
  for (const { data } of entries) assert.deepEqual(Object.keys(data).sort(), [...allowed].sort());
  const restored = JSON.parse(projectSnapshots(records, {})['smakota-planner']).data.menuEntries;
  assert.deepEqual(restored.map(({ id, servings, leftoverOf }) => [id, servings, leftoverOf]),
    [['eat', 4, undefined], ['late', 4, 'eat'], ['copy-1', 4, undefined]]);
});
