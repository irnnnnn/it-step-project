import assert from 'node:assert/strict';
import test from 'node:test';
import { restoreCart } from '../src/lib/cartStorage.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { createGroceryQuote } from '../src/lib/menuBudget.ts';
import { getPurchasedItems, getUnpricedPurchaseRows, transferPurchases } from '../src/lib/purchaseTransfers.ts';
import { estimateMenuIngredientCost, getRecipePriceIndex } from '../src/lib/recipeServingCost.ts';
import { getBasketNeeds, priceShoppingBasket } from '../src/lib/shoppingBasket.ts';
import { estimateIngredientShortage } from '../src/lib/shoppingBudget.ts';
import { shoppingGroup } from '../src/lib/shoppingCategories.ts';

const offer = (id, unit, priceUah) => ({ id, pantryMatchId: id, unit, priceUah });
const store = { id: 'atb', products: [offer('rice', '500 г', 50)] };
const selection = { recipe: { baseServings: 2, ingredients: [{ pantryId: 'rice', name: 'Рис', amount: { value: 600, unit: 'g' } }],
  english: { ingredients: [{ name: 'Rice' }] } }, servings: 2 };
const week = '2026-12-07';

test('separates recipe usage, per-serving cost, shortage value and the cost of whole packs', () => {
  const pantry = { rice: { quantity: 200, unit: 'g' } };
  const groceries = calculateGroceries([selection], pantry, store);
  assert.deepEqual(estimateMenuIngredientCost([selection], getRecipePriceIndex(store)),
    { amountUah: 60, servings: 2, perServingUah: 30, unpriced: 0, usesReference: true });
  assert.deepEqual(estimateIngredientShortage(groceries.needs, store, pantry, {}), { amountUah: 40, unpriced: 0 });
  assert.equal(createGroceryQuote(pantry, store)(groceries).basketUah, 50);
  const empty = calculateGroceries([selection], {}, store);
  assert.equal(estimateIngredientShortage(empty.needs, store, {}, {}).amountUah, 60);
  assert.equal(createGroceryQuote({}, store)(empty).basketUah, 100);
});

test('keeps missing prices and incompatible units out of exact-quantity cost', () => {
  const groceries = calculateGroceries([selection], {}, store);
  const incomplete = { id: 'atb', products: [offer('rice', '500 мл', 50)] };
  assert.deepEqual(estimateIngredientShortage(groceries.needs, incomplete, {}, {}), { amountUah: 0, unpriced: 1 });
  assert.equal(createGroceryQuote({}, incomplete)(groceries).status, 'unavailable');
  assert.deepEqual(estimateIngredientShortage(groceries.needs, store, {}, { rice: { quantity: 0, basis: '600/g', fulfilled: true } }),
    { amountUah: 0, unpriced: 0 });
});

test('groups existing categories in store order and retains a saved frozen custom item', () => {
  assert.equal(shoppingGroup('Фрукти та ягоди'), 'Овочі та зелень');
  assert.equal(shoppingGroup('Олії, соуси та спеції'), 'Інше');
  assert.equal(shoppingGroup('Фрукти та ягоди', 'Вишня швидкозаморожена'), 'Заморожені продукти');
  const stored = restoreCart({ customItems: [{ id: 'custom-peas', name: 'Горошок', category: 'Заморожені продукти', quantity: 1 }] });
  assert.equal(stored.customItems[0].category, 'Заморожені продукти');
});

test('transfers only the checked unpriced line using the measured amount and rejects stale or repeated attempts', () => {
  const groceries = calculateGroceries([selection], {}, store);
  const missing = priceShoppingBasket({ id: 'atb', products: [] }, getBasketNeeds(groceries.needs, {}, {}), {}).missing;
  const [unchecked] = getUnpricedPurchaseRows(missing, {}, week, 'atb');
  assert.equal(getPurchasedItems([], {}, [], [unchecked]).length, 0);
  const checks = { [unchecked.id]: 'checked-1' };
  const restored = restoreCart({ unpricedPurchaseChecks: checks });
  const checked = getUnpricedPurchaseRows(missing, restored.unpricedPurchaseChecks, week, 'atb');
  assert.equal(getPurchasedItems([], {}, [], getUnpricedPurchaseRows(missing, checks, week, 'metro')).length, 0);
  const candidates = getPurchasedItems([], {}, [], checked);
  const transfer = { source: 'unpriced', id: unchecked.id, token: 'checked-1', pantryId: 'rice', amount: { value: 650, unit: 'g' } };
  const result = transferPurchases({}, {}, [], candidates, [transfer]);
  assert.deepEqual(result.pantryStock.rice, { quantity: 650, unit: 'g' });
  assert.equal(transferPurchases({}, {}, [], candidates, [transfer, transfer]), null);
  assert.equal(transferPurchases(result.pantryStock, {}, [], [], [transfer]), null);
});
