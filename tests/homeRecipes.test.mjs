import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import homeRecipes from '../src/data/homeRecipes.json' with { type: 'json' };
import composition from '../scripts/home-recipe-nutrition.json' with { type: 'json' };
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { createMenuBudgetEvaluator } from '../src/lib/menuBudget.ts';
import { getCompatibleRecipe } from '../src/lib/recipeMatching.ts';
import { normalizeRecipeSearch } from '../src/lib/recipeSearch.ts';
import { getBasketNeeds, priceShoppingBasket, sumShoppingPrices } from '../src/lib/shoppingBasket.ts';

const readRecipeImage = ({ imageSrc }) => readFileSync(new URL(`../public${imageSrc}`, import.meta.url));

test('adds 150 distinct bilingual recipes and local WebP photos to the original 150', () => {
  assert.equal(homeRecipes.length, 150);
  const ids = PLANNER_RECIPES.map(({ id }) => id);
  assert.equal(ids.length, 300);
  assert.equal(new Set(ids).size, ids.length);
  for (const getTitle of [(recipe) => recipe.title, (recipe) => recipe.english.title]) {
    const titles = PLANNER_RECIPES.map((recipe) => normalizeRecipeSearch(getTitle(recipe)));
    assert.equal(new Set(titles).size, 300);
  }

  const photos = new Set();
  for (const recipe of homeRecipes) {
    assert.equal(recipe.credits.generatedImage, true, recipe.id);
    assert.ok(recipe.steps.length >= 3, recipe.id);
    assert.equal(recipe.steps.length, recipe.english.steps.length, recipe.id);
    assert.ok(recipe.ingredients.every(({ amount }) =>
      amount.value > 0 && ['g', 'ml', 'piece'].includes(amount.unit)), recipe.id);
    assert.equal(new Set(recipe.ingredients.map(({ ingredientId }) => ingredientId)).size, recipe.ingredients.length);
    const photo = readRecipeImage(recipe);
    assert.equal(photo.toString('ascii', 0, 4), 'RIFF', recipe.id);
    assert.equal(photo.toString('ascii', 8, 12), 'WEBP', recipe.id);
    photos.add(createHash('sha256').update(photo).digest('hex'));
  }
  assert.equal(photos.size, 150);
});

test('recalculates published per-serving nutrition for all new recipes from the composition table', () => {
  const fields = ['kcal', 'proteinG', 'fatG', 'carbsG'];
  for (const recipe of homeRecipes) {
    const estimates = Object.fromEntries(fields.map((key) => [key, 0]));
    for (const { ingredientId, amount: { unit, value } } of recipe.ingredients) {
      const source = composition[ingredientId];
      assert.ok(source?.food && (source.fdcId || source.foodCode), ingredientId);
      const gramsPerUnit = { g: 1, ml: source.gramsPerMl, piece: source.gramsPerPiece }[unit];
      assert.ok(Number.isFinite(gramsPerUnit), `${ingredientId} has no nutrition factor for ${unit}`);
      const edibleGrams = value * gramsPerUnit * (source.edibleFraction ?? 1);
      for (const key of fields) estimates[key] += edibleGrams * source.per100g[key] / 100 / recipe.baseServings;
    }
    assert.ok(estimates.kcal > 0, recipe.id);
    assert.ok(Math.abs(recipe.nutrition.kcal - estimates.kcal) < 0.500001, recipe.id);
    for (const key of fields.slice(1)) {
      assert.ok(Math.abs(recipe.nutrition[key] - estimates[key]) < 0.050001, `${recipe.id} ${key}`);
    }
  }
});

test('checks new recipe restrictions and uses the shared menu and shopping arithmetic', () => {
  const wedges = PLANNER_RECIPES.find(({ id }) => id === 'paprika-potato-wedges');
  const patties = PLANNER_RECIPES.find(({ id }) => id === 'mushroom-filled-deruny');
  const preferences = { selectedDiet: 'no_limits', selectedAllergens: [], selectedDislikes: [] };
  assert.ok(getCompatibleRecipe(wedges, { ...preferences, selectedDiet: 'vegan', selectedAppliances: ['oven'] }));
  assert.equal(getCompatibleRecipe(wedges, { ...preferences, selectedAppliances: ['stove'] }), null);
  assert.equal(getCompatibleRecipe(patties, { ...preferences, selectedAllergens: ['eggs'] }), null);
  assert.equal(getCompatibleRecipe(patties, { ...preferences, selectedDiet: 'gluten_free' }), null);

  const stock = {
    potato: { quantity: 0.4, unit: 'kg' },
    oil: { quantity: 0.25, unit: 'l' },
    paprika: { quantity: 60, unit: 'g' },
    garlic: { quantity: 100, unit: 'g' },
    salt: { quantity: 130, unit: 'g' },
  };
  const store = {
    products: [{ id: 'potato-pack', pantryMatchId: 'potato', unit: '1 кг', priceUah: 32 }],
  };
  const selections = [{ recipe: wedges, servings: 6 }, { recipe: wedges, servings: 2 }];
  const groceries = calculateGroceries(selections, stock, store);
  assert.equal(groceries.needs.find(({ pantryId }) => pantryId === 'potato').shortage.value, 1200);
  assert.equal(groceries.purchases.length, 1);
  assert.equal(groceries.purchases[0].quantity, 2);
  const basket = priceShoppingBasket(store, getBasketNeeds(groceries.needs, {}, stock), {});
  assert.equal(sumShoppingPrices(basket.priced.values()), 64);
  assert.equal(createMenuBudgetEvaluator(stock, store)(selections).amountUah, 64);
});
