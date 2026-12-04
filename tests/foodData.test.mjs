import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { normalizeRecipeAmount, readGroceryPackage } from '../src/lib/measurementUnits.ts';
import { restorePantryData } from '../src/lib/pantryMigration.ts';
import { getBasketNeeds, priceShoppingBasket } from '../src/lib/shoppingBasket.ts';

const recipes = new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe]));

test('folds exact synonyms with compatible quantities and preserves ambiguous and incompatible stock through reload', () => {
  const pantry = restorePantryData({ pantryStock: {
    chilli: { quantity: 1, unit: 'kg' },
    chili: { quantity: 200, unit: 'g' },
    spring_onion: { quantity: 100, unit: 'g' },
    scallion: { quantity: 2, unit: 'pcs' },
    fish: { quantity: 5, unit: 'pcs' },
    old_ingredient: { quantity: 3, unit: 'ml' },
  } });
  assert.deepEqual(pantry.pantryStock, {
    chilli: { quantity: 1.2, unit: 'kg' }, spring_onion: { quantity: 100, unit: 'g' }, fish: { quantity: 5, unit: 'pcs' },
  });
  assert.deepEqual(pantry.unmatchedPantryStock, [
    { previousId: 'old_ingredient', stock: { quantity: 3, unit: 'ml' } },
    { previousId: 'scallion', stock: { quantity: 2, unit: 'pcs' } },
  ]);
  assert.deepEqual(restorePantryData(JSON.parse(JSON.stringify(pantry))), pantry);
  assert.deepEqual(restorePantryData({ pantryIds: ['courgette', 'zucchini'] }).pantryStock, { zucchini: { quantity: null, unit: null } });
});

test('shares metric units while preserving distinct dimensions and culinary counting units', () => {
  assert.deepEqual(readGroceryPackage('0,85 л'), { value: 850, unit: 'ml' });
  assert.deepEqual(readGroceryPackage('0.75 KG'), { value: 750, unit: 'g' });
  assert.deepEqual(readGroceryPackage('6 pcs'), { value: 6, unit: 'piece' });
  assert.deepEqual(normalizeRecipeAmount({ value: 2, unit: 'tbsp' }), { value: 30, unit: 'ml' });
  assert.deepEqual(normalizeRecipeAmount({ value: 2, unit: 'clove' }), { value: 2, unit: 'clove' });
  assert.equal(readGroceryPackage('1.5 шт.'), null);
});

test('uses true recipe links and keeps cooked weights out of raw inventory and dry packs', () => {
  const recipe = recipes.get('baleadas');
  const groceries = calculateGroceries([{ recipe, servings: recipe.baseServings }], {
    black_beans: { quantity: 1, unit: 'kg' },
    kidney_beans: { quantity: 1, unit: 'kg' },
  }, SUPERMARKETS[0]);
  const beans = groceries.review.find(({ pantryId }) => pantryId === 'kidney_beans');
  assert.ok(beans.manualReview);
  assert.ok(beans.required.value > 0);
  assert.equal(beans.shortage, null);
  assert.ok(!groceries.needs.some(({ pantryId }) => pantryId === 'water' || pantryId === 'black_beans'));
  const basket = priceShoppingBasket(SUPERMARKETS.find(({ id }) => id === 'metro'),
    getBasketNeeds(groceries.needs, {}, {}), {});
  assert.ok(basket.missing.some(({ need }) => need === beans));
  assert.ok(recipes.get('bibimbap').allergens.includes('soy'));
});

test('keeps a published pack with prepared weight from becoming a dry recipe purchase', () => {
  const recipe = recipes.get('hummus');
  const metro = SUPERMARKETS.find(({ id }) => id === 'metro');
  const groceries = calculateGroceries([{ recipe, servings: recipe.baseServings }], {}, metro);
  assert.ok(groceries.review.some(({ pantryId }) => pantryId === 'chickpeas'));
  assert.ok(!groceries.purchases.some(({ need }) => need.pantryId === 'chickpeas'));
  assert.equal(metro.products.find(({ pantryMatchId }) => pantryMatchId === 'chickpeas').package.basis, 'prepared');
});
