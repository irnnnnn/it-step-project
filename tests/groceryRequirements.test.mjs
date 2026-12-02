import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';

function selection(ingredients, servings = 4) {
  return {
    recipe: { baseServings: 4, ingredients, english: { ingredients: [] } },
    servings,
  };
}

function ingredient(pantryId, value, unit) {
  return { name: pantryId, pantryId, amount: { value, unit } };
}

function storePack(pantryMatchId, unit, priceUah = 64.5) {
  return { products: [{ id: pantryMatchId, pantryMatchId, unit, priceUah }] };
}

test('uses the measured stock to calculate the shortage and the packs to buy', () => {
  const result = calculateGroceries(
    [selection([ingredient('chicken_fillet', 500, 'g')])],
    { chicken_fillet: { quantity: 0.2, unit: 'kg' } },
    storePack('chicken_fillet', '250 г'),
  );
  const [purchase] = result.purchases;
  assert.deepEqual(purchase.need.required, { value: 500, unit: 'g' });
  assert.deepEqual(purchase.need.shortage, { value: 300, unit: 'g' });
  assert.equal(purchase.quantity, 2);
  assert.equal(result.covered, 0);
  assert.equal(result.estimatedBuyUah, 129);
});

test('combines needs before subtracting a shared stock and rounding to packs', () => {
  const result = calculateGroceries(
    [selection([ingredient('rice', 300, 'g')]), selection([ingredient('rice', 600, 'g')], 2)],
    { rice: { quantity: 100, unit: 'g' } },
    storePack('rice', '0,5 кг'),
  );
  assert.equal(result.purchases.length, 1);
  const [purchase] = result.purchases;
  assert.equal(purchase.need.required.value, 600);
  assert.equal(purchase.need.shortage.value, 500);
  assert.equal(purchase.quantity, 1);
});

test('merges metric spoon measures with milliliters and matches liter stocks', () => {
  const result = calculateGroceries(
    [selection([ingredient('oil', 2, 'tbsp'), ingredient('oil', 4, 'tsp'), ingredient('oil', 75, 'ml')])],
    { oil: { quantity: 0.1, unit: 'l' } },
    storePack('oil', '500 мл'),
  );
  assert.deepEqual(result.needs.map(({ required, shortage }) => [required.value, shortage.value]), [[125, 25]]);
  assert.equal(result.purchases[0].quantity, 1);
});

test('leaves incompatible dimensions for review and treats unknown stock as unmeasured', () => {
  const recipes = [selection([ingredient('milk', 250, 'ml'), ingredient('eggs', 2, 'piece')])];
  const result = calculateGroceries(recipes, {
    milk: { quantity: 2, unit: 'kg' },
    eggs: { quantity: null, unit: null },
  }, { products: [
    ...storePack('milk', '900 г').products,
    ...storePack('eggs', '10 шт.').products,
  ] });
  assert.equal(result.covered, 0);
  assert.deepEqual(result.review.map(({ pantryId, shortage }) => [pantryId, shortage.value]), [['milk', 250]]);
  assert.deepEqual(result.purchases.map(({ need, quantity }) => [need.pantryId, need.shortage.value, quantity]),
    [['eggs', 2, 1]]);
});

test('keeps distinct count units and to-taste entries out of invented packs', () => {
  const result = calculateGroceries(
    [selection([ingredient('garlic', 3, 'clove'), { name: 'Salt', pantryId: 'salt', amount: null }])],
    { garlic: { quantity: 2, unit: 'pcs' } },
    storePack('garlic', '3 шт.'),
  );
  assert.equal(result.covered, 0);
  assert.equal(result.purchases.length, 0);
  assert.deepEqual(result.review.map(({ pantryId, shortage }) => [pantryId, shortage]),
    [['garlic', { value: 3, unit: 'clove' }], ['salt', null]]);
});

test('covers an exact fractional stock without a floating-point phantom purchase', () => {
  const result = calculateGroceries(
    [selection([ingredient('onion', 0.1, 'piece'), ingredient('onion', 0.2, 'piece')])],
    { onion: { quantity: 0.3, unit: 'pcs' } },
    storePack('onion', '1 шт.'),
  );
  assert.equal(result.covered, 1);
  assert.equal(result.purchases.length, 0);
});
