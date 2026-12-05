import assert from 'node:assert/strict';
import test from 'node:test';
import { CART_READ_VERSIONS, CART_STORAGE_VERSION, readCart } from '../src/lib/cartStorage.ts';
import { isCompatibleStoredState } from '../src/lib/localStorage.ts';
import { getBasketNeeds } from '../src/lib/shoppingBasket.ts';
import { getRecipeMatch } from '../src/lib/recipeMatching.ts';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';

const serialize = (version, data) => JSON.stringify({ version, data });

test('legacy selected products and one-pack purchases survive migration as different records', () => {
  const old = serialize(1, {
    selectedStoreId: 'atb', pantryIds: ['milk'],
    items: { potato: { quantity: 1, checked: true }, chicken_fillet: { quantity: 1, checked: false } },
  });
  const restored = readCart(old);
  assert.deepEqual(restored.pantryStock, { milk: { quantity: null, unit: null } });
  assert.equal(restored.entries.potato.quantity, 1);
  assert.equal(restored.entries.potato.checkedQuantity, 1);
  assert.equal(restored.entries.chicken_fillet.quantity, 1);
  assert.deepEqual(readCart(serialize(CART_STORAGE_VERSION, restored)), restored);
});

test('restores measured pantry, explicit purchases, history of additions and custom list items from versions 4 and 5', () => {
  const data = {
    selectedStoreId: 'atb', pantryStock: { potato: { quantity: 0.5, unit: 'kg' } },
    recentPantryIds: ['potato'], pantryAddCounts: { potato: 4 },
    entries: { potato: { quantity: 2, amount: { value: 2000, unit: 'g' }, basis: '200/g' } },
    customItems: [{ id: 'custom-1', name: 'Tea', category: 'Інше', checked: false, quantity: 1 }],
  };
  for (const version of [4, 5]) {
    const restored = readCart(serialize(version, data));
    assert.deepEqual(restored.pantryStock, data.pantryStock);
    assert.equal(restored.entries.potato.amount.value, 2000);
    assert.equal(restored.pantryAddCounts.potato, 4);
    assert.equal(restored.customItems[0].name, 'Tea');
  }
});

test('a shopping item never counts as pantry stock in any inventory/list combination', () => {
  const recipe = PLANNER_RECIPES.find(({ id }) => id === 'roasted-chicken-potatoes');
  for (const hasStock of [false, true]) {
    for (const hasPurchases of [false, true]) {
      const pantryStock = hasStock ? { chicken_fillet: { quantity: 200, unit: 'g' } } : {};
      const entries = hasPurchases ? { chicken_fillet: { quantity: 2, checkedQuantity: 2, checkedUnit: '1 кг' } } : {};
      const state = readCart(serialize(5, { selectedStoreId: 'atb', pantryStock, entries }));
      const match = getRecipeMatch(recipe, recipe.baseServings, state.pantryStock, SUPERMARKETS[0]);
      assert.equal(match.pantryStatus, hasStock ? 'partial' : 'empty');
      assert.equal(getBasketNeeds([], state.entries, state.pantryStock).length, Number(hasPurchases));
    }
  }
});

test('unsupported versions and malformed storage are protected from writes', () => {
  assert.equal(isCompatibleStoredState(null, CART_READ_VERSIONS), true);
  assert.equal(isCompatibleStoredState(serialize(5, {}), CART_READ_VERSIONS), true);
  for (const raw of [serialize(99, { pantryStock: { potato: { quantity: 3, unit: 'kg' } } }), serialize(5, []), '{invalid']) {
    assert.equal(isCompatibleStoredState(raw, CART_READ_VERSIONS), false);
  }
  assert.equal(readCart(serialize(2, { pantryStock: null, pantryIds: ['milk'] })).pantryStock.milk.quantity, null);
  const aliases = readCart(serialize(4, { entries: { chilli: { quantity: 2 }, chili: { quantity: 1 } } }));
  assert.equal(aliases.entries.chilli.quantity, 2);
  assert.equal(aliases.entries.chili.quantity, 1);
});

test('keeps a retired store offer under its culinary ingredient without moving it into stock', () => {
  const state = readCart(serialize(1, {
    selectedStoreId: 'atb', items: { 'atb-dashi': { quantity: 2 } },
  }));
  assert.equal(state.entries.dashi.quantity, 2);
  assert.equal(state.entries.dashi.amount, undefined);
  assert.deepEqual(state.pantryStock, {});
});
