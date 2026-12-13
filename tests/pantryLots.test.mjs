import assert from 'node:assert/strict';
import test from 'node:test';
import { readCart } from '../src/lib/cartStorage.ts';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { assessMenuCoverage, fillEmptyMenuSlots, getMenuSlots, getResolvedMenuSelections, resolveMenuEntries } from '../src/lib/mealPlan.ts';
import { createMenuBudgetEvaluator } from '../src/lib/menuBudget.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { previewConsumption } from '../src/lib/inventoryTransactions.ts';
import { pantryDate } from '../src/lib/pantryDetails.ts';
import { allocatePantryLots, projectLegacyPantryLots, readPantryLot, summarizePantryLots } from '../src/lib/pantryLots.ts';
import { getBasketNeeds } from '../src/lib/shoppingBasket.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';

const day = '2026-12-13';
const tomorrow = '2026-12-14';
const later = '2026-12-30';
const lot = (id, quantity, unit, expiresOn, overrides = {}) => ({
  id, ingredientId: 'milk', name: null, stock: { quantity, unit }, acquiredOn: null, expiresOn,
  openedOn: null, createdAt: null, updatedAt: null, note: null, ...overrides,
});
const oldMilk = lot('old', 500, 'ml', day);
const newMilk = lot('new', 1, 'l', later);
const demand = (value, on = day, unit = 'ml') => ({ ingredientId: 'milk', value, unit, on });
const measuredRecipe = (value, unit = 'ml') => ({
  baseServings: 1, ingredients: [{ pantryId: 'milk', name: 'Молоко', amount: value === null ? null : { value, unit } }],
  english: { ingredients: [{ name: 'Milk' }] },
});

test('only the old milk expires, including at the Kyiv midnight boundary', () => {
  assert.equal(pantryDate(new Date('2026-12-13T21:59:59Z')), day);
  assert.equal(pantryDate(new Date('2026-12-13T22:00:00Z')), tomorrow);
  const lots = [oldMilk, newMilk];
  assert.deepEqual(summarizePantryLots(lots, day).amounts.ml, { physical: 1500, usable: 1500, expiring: 500, expired: 0, unknownExpiry: 0 });
  assert.deepEqual(summarizePantryLots(lots, tomorrow).amounts.ml, { physical: 1500, usable: 1000, expiring: 0, expired: 500, unknownExpiry: 0 });
  assert.equal(summarizePantryLots(lots, tomorrow).nextExpiry, later);
});

test('allocates compatible stock in FEFO order and uses undated lots last', () => {
  const unknown = lot('unmeasured', null, null, day);
  const undated = lot('undated', 1.25, 'l', null);
  const byWeight = lot('weight', 0.5, 'kg', day);
  const lots = [unknown, undated, newMilk, byWeight, oldMilk];
  const lines = allocatePantryLots(lots, [demand(600), demand(1000), demand(600, day, 'g'), demand(2, day, 'piece')]);
  assert.deepEqual(lines.map(({ shortage, deductions }) => [shortage, deductions.map(({ lot, quantity }) => [lot.id, quantity])]), [
    [0, [['old', 500], ['new', 100]]], [0, [['new', 900], ['undated', 100]]], [100, [['weight', 500]]], [2, []],
  ]);
  const summary = summarizePantryLots(lots, day);
  assert.equal(summary.unknownQuantity, 1);
  assert.equal(summary.unknownExpiry, 1);
  assert.equal(summary.amounts.ml.unknownExpiry, 1250);
  assert.equal(summary.amounts.g.physical, 500);
});

test('reserves the same physical quantity once, skips expired or not yet acquired lots, and preserves receipt metadata', () => {
  const obtainedTomorrow = { ...newMilk, acquiredOn: tomorrow, openedOn: tomorrow, note: 'Second carton' };
  const lots = [obtainedTomorrow, oldMilk];
  const lines = allocatePantryLots(lots, [demand(1200, tomorrow), demand(600), demand(50, tomorrow)]);
  assert.deepEqual(lines.map(({ shortage }) => shortage), [200, 100, 50]);
  assert.deepEqual(lines[0].deductions[0], { lot: obtainedTomorrow, quantity: 1000, unit: 'ml' });
  assert.deepEqual(lines[1].deductions.map(({ lot }) => lot), [oldMilk]);
  assert.equal(obtainedTomorrow.stock.quantity, 1);
  assert.throws(() => allocatePantryLots([oldMilk, oldMilk], []), /Duplicate/);
});

test('converts legacy guest/account snapshots without invented dates, collisions or duplicate lots', () => {
  const cart = readCart(JSON.stringify({ version: 5, data: {
    pantryStock: { milk: { quantity: 0.5, unit: 'l' }, potato: { quantity: null, unit: null } },
    pantryDetails: {
      milk: { ...oldMilk, ingredientId: 'milk' },
      potato: { ingredientId: null, name: 'Домашнє варення', stock: { quantity: 1, unit: 'kg' }, openedOn: day, expiresOn: later },
    },
  } }));
  const first = projectLegacyPantryLots(cart.pantryStock, cart.pantryDetails);
  const second = projectLegacyPantryLots(cart.pantryStock, cart.pantryDetails);
  assert.deepEqual(first, second);
  assert.equal(new Set(first.map(({ id }) => id)).size, 3);
  assert.deepEqual(first.map((item) => readPantryLot(item)), first);
  const byId = Object.fromEntries(first.map((item) => [item.id, item]));
  assert.equal(byId['legacy-ingredient-milk'].expiresOn, day);
  assert.equal(byId['legacy-ingredient-milk'].acquiredOn, null);
  assert.equal(byId['legacy-ingredient-potato'].stock.quantity, null);
  assert.equal(byId['legacy-custom-potato'].name, 'Домашнє варення');
  assert.equal(byId['legacy-custom-potato'].openedOn, day);
});

test('validates lot boundaries and preserves distinct packages opened on different dates', () => {
  const valid = [
    { ...oldMilk, openedOn: '2026-12-12' },
    lot('opened-today', 250, 'ml', day, { openedOn: day, createdAt: '2026-12-13T10:30:00.000Z' }),
  ];
  assert.deepEqual(valid.map(readPantryLot), valid);
  assert.equal(summarizePantryLots(valid, day).opened, 2);
  for (const quantity of [0, -1, NaN, Infinity, 10_000_001]) {
    assert.equal(readPantryLot(lot('bad', quantity, 'ml', day)), null);
    assert.throws(() => allocatePantryLots(valid, [demand(quantity)]), /Invalid/);
  }
  assert.equal(readPantryLot({ ...oldMilk, expiresOn: '2026-02-30' }), null);
  assert.equal(readPantryLot({ ...oldMilk, acquiredOn: '2026-04-31' }), null);
  assert.equal(readPantryLot({ ...oldMilk, createdAt: '2026-02-30T01:00:00.000Z' }), null);
  assert.equal(readPantryLot({ ...oldMilk, stock: { quantity: null, unit: 'ml' } }), null);
});

test('an already expired lot is not deducted from legacy stock or deleted during cooking', () => {
  const stock = { milk: oldMilk.stock, flour: { quantity: 100, unit: 'g' } };
  const use = [{ pantryId: 'milk', amount: { value: 100, unit: 'ml' } }, { pantryId: 'flour', amount: { value: 100, unit: 'g' } }];
  const settings = { today: tomorrow, details: { milk: oldMilk } };
  const result = previewConsumption(stock, use, settings);
  assert.equal(result.lines[0].expired, true);
  assert.deepEqual(result.deductions.map(({ pantryId }) => pantryId), ['flour']);
  assert.deepEqual(result.pantryStock, { milk: oldMilk.stock });
  assert.equal(previewConsumption(stock, use, { ...settings, today: day }).lines[0].deducted, 100);
});

test('a late meal cannot use earlier-expiring stock and the basket uses the independent shortage', () => {
  const pantry = { milk: { quantity: 1500, unit: 'ml' } };
  const dated = { today: day, week: '2026-12-14', lots: [{ ...oldMilk, expiresOn: '2026-12-15' }, newMilk] };
  const items = [{ recipe: measuredRecipe(1200), servings: 1, day: 'fri' }, { recipe: measuredRecipe(600), servings: 1, day: 'mon' }];
  const groceries = calculateGroceries(items, pantry, SUPERMARKETS[0], dated);
  assert.deepEqual(groceries.needs[0].required, { value: 1800, unit: 'ml' });
  assert.deepEqual(groceries.needs[0].shortage, { value: 300, unit: 'ml' });
  assert.deepEqual(getBasketNeeds(groceries.needs, {}, pantry)[0].amount, { value: 300, unit: 'ml' });
  const onlyLate = calculateGroceries(items.slice(0, 1), pantry, null, dated);
  assert.equal(onlyLate.needs[0].shortage.value, 200);
  assert.equal(calculateGroceries(items, {}, null).needs[0].shortage.value, 1800);
});

test('unmeasured ingredients require review when all available stock expires before that meal', () => {
  const pantry = { milk: oldMilk.stock };
  const dated = { today: day, week: '2026-12-14', lots: [oldMilk] };
  const groceries = calculateGroceries([{ recipe: measuredRecipe(null), servings: 1, day: 'mon' }], pantry, null, dated);
  assert.equal(groceries.covered, 0);
  assert.equal(groceries.review[0].reviewReason, 'quantity');
  assert.equal(getBasketNeeds(groceries.needs, {}, pantry).length, 1);
});

test('auto-planning and budget coverage use the specific day; leftovers are allocated on cooking day', () => {
  const base = PLANNER_RECIPES.find(({ id }) => id === 'tomato-beef-macaroni-bake');
  const recipe = { ...base, ...measuredRecipe(100), nutrition: { ...base.nutrition, kcal: 450 } };
  const dated = { today: day, week: '2026-12-14', lots: [{ ...oldMilk, expiresOn: '2026-12-15' }] };
  const store = { products: [{ pantryMatchId: 'milk', unit: '1 l', priceUah: 50, price: { status: 'verified' } }] };
  const evaluate = createMenuBudgetEvaluator({ milk: oldMilk.stock }, store, undefined, dated);
  const options = { slots: getMenuSlots(['mon', 'fri'], ['dinner']), recipes: [recipe], servings: 2, weeklyBudget: 0,
    evaluate, datedStock: true };
  const plan = fillEmptyMenuSlots([], options);
  assert.deepEqual(plan.map(({ day }) => day), ['mon']);
  assert.equal(assessMenuCoverage(plan, options).counts.budget, 1);

  const linked = [...plan, { ...plan[0], id: 'leftover', day: 'wed', leftoverOf: plan[0].id }];
  const rows = resolveMenuEntries(linked, new Map([[recipe.id, recipe]]), { selectedDiet: 'no_limits', selectedDislikes: [], selectedAllergens: [] });
  const selections = getResolvedMenuSelections(rows);
  assert.deepEqual(selections.map(({ servings, day }) => ({ servings, day })), [{ servings: 4, day: 'mon' }]);
  assert.equal(evaluate(selections).basketUah, 0);
});
