import { loadRecipeDetails } from '../src/data/loadRecipeDetails.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { createUserStorage, getStorageFailures, reportStorageFailure } from '../src/lib/localStorage.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { assessMenuCoverage, fillEmptyMenuSlots, getMenuSlots, getResolvedMenuSelections, menuScheduleKey, resolveMenuEntries, restoreMenuEntries } from '../src/lib/mealPlan.ts';
import { createMenuBudgetEvaluator } from '../src/lib/menuBudget.ts';
import { restoreCookingSession } from '../src/lib/cookingSession.ts';
import { restoreCart } from '../src/lib/cartStorage.ts';
import { restoreSubstitutionChoices } from '../src/lib/recipeSubstitutions.ts';
import { readGroceryPackage, requiredPackCount } from '../src/lib/measurementUnits.ts';
import { isStorePrice, MAX_SERVINGS } from '../src/lib/domainValidation.ts';

const ragout = await loadRecipeDetails(PLANNER_RECIPES.find(({ id }) => id === 'vegetable-ragout'));
const catalog = new Map([[ragout.id, ragout]]);
const restrictions = { selectedDiet: 'no_limits', selectedDislikes: [], selectedAllergens: [] };
const choices = { 5: 'canned-tomatoes' };
const entry = { id: 'first', recipeId: ragout.id, day: 'mon', meal: 'dinner', servings: ragout.baseServings };

test('reports inaccessible, quota-limited and unconfirmed writes', () => {
  const key = 'test-user-storage';
  const values = new Map([[key, 'original']]);
  let mode = 'read';
  const storage = createUserStorage(() => {
    if (mode === 'read') throw new DOMException('Storage blocked', 'SecurityError');
    return {
      getItem: (key) => values.get(key) ?? null,
      setItem(key, value) {
        if (mode === 'quota') throw new DOMException('Storage full', 'QuotaExceededError');
        if (mode === 'healthy') values.set(key, value);
      },
    };
  });
  try {
    assert.deepEqual(storage.read(key), { ok: false });
    assert.equal(getStorageFailures().get(key), 'read');
    mode = 'quota';
    assert.equal(storage.write(key, 'new'), false);
    assert.equal(getStorageFailures().get(key), 'quota');
    assert.deepEqual(storage.read(key), { ok: true, value: 'original' });
    mode = 'ignored';
    assert.equal(storage.write(key, 'new'), false);
    assert.equal(getStorageFailures().get(key), 'write');
    mode = 'healthy';
    assert.equal(storage.write(key, 'new'), true);
    assert.deepEqual(storage.read(key), { ok: true, value: 'new' });
    assert.equal(getStorageFailures().has(key), false);
  } finally {
    reportStorageFailure(key);
  }
});

test('isolates substitutions across servings, scheduled meals and restored cooking attempts', () => {
  const second = { ...entry, id: 'next', day: 'tue', servings: ragout.baseServings * 2, substitutions: choices };
  const rows = resolveMenuEntries([entry, second], catalog, restrictions);
  assert.equal(rows[0].recipe, ragout);
  assert.equal(rows[0].recipe.ingredients[5].pantryId, 'tomato');
  assert.equal(rows[1].recipe.ingredients[5].pantryId, 'tinned_tomatoes');
  assert.notEqual(rows[0].recipe.nutrition.kcal, rows[1].recipe.nutrition.kcal);
  const needs = calculateGroceries(getResolvedMenuSelections(rows), {}, SUPERMARKETS[0]).needs;
  assert.equal(needs.find(({ pantryId }) => pantryId === 'tomato').required.value, 250);
  assert.equal(needs.find(({ pantryId }) => pantryId === 'tinned_tomatoes').required.value, 500);
  const attempt = restoreCookingSession({ servings: 2, substitutions: choices }, ragout.steps, ragout.id);
  assert.deepEqual(attempt.substitutions, choices);
  assert.equal(entry.substitutions, undefined);
});

test('keeps missing recipes and rejected substitutions visible as conflicts', () => {
  const entries = restoreMenuEntries([
    entry, { ...entry, id: 'missing', day: 'tue', recipeId: '../../bad' },
    { ...entry, id: 'rejected', day: 'wed', substitutions: { 9: 'canned-tomatoes' } },
  ]);
  const resolvedEntries = resolveMenuEntries(entries, catalog, restrictions);
  assert.deepEqual(resolvedEntries.map(({ conflict }) => conflict), [null, 'missing', 'restrictions']);
  assert.equal(getResolvedMenuSelections(resolvedEntries).length, 1);
  const options = { slots: getMenuSlots(['mon', 'tue', 'wed', 'thu'], ['dinner']), recipes: [ragout],
    resolvedEntries, evaluate: createMenuBudgetEvaluator({}, SUPERMARKETS[0]), servings: 2, weeklyBudget: 5000, allowIncompletePrices: true };
  const coverage = assessMenuCoverage(entries, options);
  assert.equal(coverage.quote.conflicts, 2);
  assert.equal(coverage.quote.status, 'incomplete');
  assert.equal(fillEmptyMenuSlots(entries, options), entries);
});

test('distinguishes price provenance and only accepts incomplete prices for an explicit draft', () => {
  const recipe = { ...ragout, nutrition: { ...ragout.nutrition, kcal: 320 }, ingredients: [{ pantryId: 'rice', name: 'Рис', amount: { value: 100, unit: 'g' } }] };
  const verified = { pantryMatchId: 'rice', unit: '250 g', priceUah: 50, price: { status: 'verified' } };
  const options = { slots: getMenuSlots(['mon'], ['dinner']), recipes: [recipe], servings: 2, weeklyBudget: 100 };
  const selection = [{ recipe, servings: 2 }];
  const evaluateWith = (...products) => createMenuBudgetEvaluator({}, { products });
  assert.equal(evaluateWith(verified)(selection).status, 'verified');
  assert.equal(evaluateWith({ ...verified, price: { status: 'estimate' } })(selection).status, 'reference');
  assert.equal(evaluateWith()(selection).status, 'unavailable');
  const draftRecipe = { ...recipe, ingredients: [...recipe.ingredients, { pantryId: 'potato', name: 'Картопля', amount: { value: 20, unit: 'g' } }] };
  const base = { ...options, recipes: [draftRecipe], evaluate: evaluateWith(verified) };
  assert.equal(base.evaluate([{ recipe: draftRecipe, servings: 2 }]).status, 'incomplete');
  assert.equal(fillEmptyMenuSlots([], base).length, 0);
  assert.equal(fillEmptyMenuSlots([], { ...base, allowIncompletePrices: true }).length, 1);
  assert.equal(fillEmptyMenuSlots([], { ...base, allowIncompletePrices: true, weeklyBudget: 49 }).length, 0);
});

test('uses day, meal, servings and substitutions as schedule identity', () => {
  const other = { ...entry, id: 'two', day: 'tue', recipeId: 'soup' };
  const original = menuScheduleKey([entry, other]);
  assert.equal(menuScheduleKey([other, entry]), original);
  assert.notEqual(menuScheduleKey([{ ...entry, day: 'tue' }, { ...other, day: 'mon' }]), original);
  for (const change of [{ meal: 'lunch' }, { servings: 3 }, { substitutions: choices }]) {
    assert.notEqual(menuScheduleKey([{ ...entry, ...change }, other]), original);
  }
});

test('rejects nonfinite, negative or unreasonably large quantities at restoration and calculation boundaries', () => {
  for (const value of [-1, Infinity, NaN, 10 ** 12]) assert.equal(isStorePrice(value), false);
  assert.equal(readGroceryPackage('1000000 kg'), null);
  assert.equal(requiredPackCount({ unit: 'g', value: 10_001 }, { unit: 'g', value: 1 }), null);
  assert.equal(requiredPackCount({ unit: 'g', value: 0 }, { unit: 'g', value: 1 }), 0);
  assert.deepEqual(restoreSubstitutionChoices(ragout.id, { 100: 'canned-tomatoes', '-1': 'canned-tomatoes' }), {});
  assert.deepEqual(restoreMenuEntries([{ ...entry, servings: MAX_SERVINGS + 1 }]), []);
  const cart = restoreCart({
    pantryStock: { potato: { unit: 'kg', quantity: 1_000_000 } },
    entries: { rice: { quantity: 1_000_000, amount: { value: 10 ** 15, unit: 'g' } } },
    customItems: [{ id: 'custom', name: 'Custom', quantity: Infinity }],
  });
  assert.deepEqual(cart.pantryStock.potato, { quantity: null, unit: null });
  assert.deepEqual(cart.entries, {});
  assert.deepEqual(cart.customItems, []);
});
