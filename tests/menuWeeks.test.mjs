import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { getWeekCartEntries, restoreCart, setWeekCartEntry } from '../src/lib/cartStorage.ts';
import { getCookedMenuBatches, restoreCookingHistory } from '../src/lib/inventoryTransactions.ts';
import { getResolvedMenuSelections, resolveMenuEntries } from '../src/lib/mealPlan.ts';
import { summarizeMenuNutrition } from '../src/lib/menuNutrition.ts';
import { copyPreviousMenu, currentMenuWeek, isMenuWeek, menuDate, shiftMenuWeek } from '../src/lib/menuWeeks.ts';
import { getBasketNeeds } from '../src/lib/shoppingBasket.ts';

const week = '2026-12-07';
const recipe = PLANNER_RECIPES.find(({ id }) => id === 'tomato-beef-macaroni-bake');
const entry = { id: 'auto-0', recipeId: recipe.id, day: 'mon', meal: 'dinner', servings: 2, source: 'automatic' };
const leftover = { ...entry, id: 'auto-1', day: 'tue', leftoverOf: entry.id };
const restrictions = { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' };
const catalog = new Map([[recipe.id, recipe]]);

test('uses Mondays in Kyiv across UTC rollover, DST and calendar years', () => {
  assert.equal(currentMenuWeek(new Date('2026-12-06T21:59:00Z')), '2026-11-30');
  assert.equal(currentMenuWeek(new Date('2026-12-06T22:00:00Z')), week);
  assert.equal(currentMenuWeek(new Date('2026-03-29T21:05:00Z')), '2026-03-30');
  assert.equal(shiftMenuWeek('2026-12-28', 1), '2027-01-04');
  assert.equal(menuDate('2026-12-28', 'sun').toISOString().slice(0, 10), '2027-01-03');
  assert.equal(isMenuWeek('2026-03-01'), false);
  assert.equal(isMenuWeek('2026-02-30'), false);
  assert.equal(isMenuWeek('2026-12-07'), true);
});

test('copies a batch and its links to new entries, keeping occupied slots and making repeated copies idempotent', () => {
  let counter = 0;
  const nextId = () => 'copy-' + ++counter;
  const source = { ...entry, substitutions: { 0: 'test-choice' } };
  const plan = copyPreviousMenu([source, leftover], [], nextId);
  assert.equal(plan[0].id, 'copy-1');
  assert.notEqual(plan[0].substitutions, source.substitutions);
  assert.deepEqual(plan[0].substitutions, source.substitutions);
  assert.equal(plan[1].leftoverOf, plan[0].id);
  assert.equal(copyPreviousMenu([source, leftover], plan, nextId), plan);
  const alreadyPlanned = [{ ...entry, id: 'existing' }];
  assert.equal(copyPreviousMenu([source, leftover], alreadyPlanned, nextId), alreadyPlanned);
});

test('deducted batches contribute no second grocery demand and leftovers use the actual yield', () => {
  const later = { ...leftover, day: 'wed', id: 'auto-2' };
  const record = { id: 'record-1', recipeId: recipe.id, menuWeek: week, menuEntryId: entry.id,
    cookedAt: '2026-12-07T10:00:00Z', servings: 4, reversed: true, deductions: [] };
  const history = restoreCookingHistory([record]);
  const plan = [entry, leftover, later];
  const prepared = getCookedMenuBatches(history, week, week);
  const rows = resolveMenuEntries(plan, catalog, restrictions, undefined, prepared);
  assert.deepEqual(rows.map(({ conflict }) => conflict), [null, null, 'leftover']);
  assert.deepEqual(resolveMenuEntries([entry, later, leftover], catalog, restrictions, undefined, prepared)
    .map(({ conflict }) => conflict), [null, 'leftover', null]);
  assert.deepEqual(getResolvedMenuSelections(rows, undefined, prepared), []);
  const nextWeek = getCookedMenuBatches(history, shiftMenuWeek(week, 1), week);
  const futureRows = resolveMenuEntries(plan, catalog, restrictions, undefined, nextWeek);
  assert.equal(getResolvedMenuSelections(futureRows, undefined, nextWeek)[0].servings, 6);
  const legacy = restoreCookingHistory([{ ...record, menuWeek: undefined, menuEntryId: undefined,
    id: 'smakota-cooking:tomato-beef-macaroni-bake:entry:auto-0' }]);
  assert.equal(getCookedMenuBatches(legacy, week, week).get(entry.id)?.servings, 4);
  assert.equal(getCookedMenuBatches(legacy, shiftMenuWeek(week, 1), week).size, 0);
});

test('uses actual diners and planned days as denominators and flags incomplete nutrition', () => {
  const rows = [{ entry, recipe }, { entry: { ...leftover, servings: 4 }, recipe }];
  const summary = summarizeMenuNutrition(rows, 3);
  assert.equal(summary.servings, 6);
  assert.equal(summary.plannedDays, 2);
  assert.equal(summary.dailyPerPerson.kcal, recipe.nutrition.kcal);
  assert.ok(Math.abs(summary.dailyPerPerson.proteinG - recipe.nutrition.proteinG) < 1e-9);
  const partial = summarizeMenuNutrition([rows[0], { ...rows[1], recipe: null }], 3);
  assert.equal(partial.complete, false);
  assert.equal(partial.dailyPerPerson.kcal, recipe.nutrition.kcal / 3);
  assert.equal(summarizeMenuNutrition([], 3).dailyPerPerson, undefined);
});

test('preserves separate weekly cart overrides without migrating global manual items or stale recipe quantities', () => {
  const later = shiftMenuWeek(week, 1);
  const initial = restoreCart({ entries: { rice: { quantity: 0, basis: '300/g', fulfilled: true }, salt: { quantity: 1 } } });
  assert.equal(getWeekCartEntries(initial, later, week).rice, undefined);
  assert.equal(getWeekCartEntries(initial, later, week).salt.quantity, 1);
  const updated = setWeekCartEntry(initial, later, week, 'rice', { quantity: 2, basis: '300/g' }, true);
  const restored = restoreCart(JSON.parse(JSON.stringify(updated)));
  assert.equal(getWeekCartEntries(restored, week, week).rice.fulfilled, true);
  assert.equal(getWeekCartEntries(restored, later, week).rice.quantity, 2);
  const remaining = getBasketNeeds([], getWeekCartEntries(restored, later, week), {});
  assert.deepEqual(remaining.map(({ pantryId }) => pantryId), ['salt']);
});
