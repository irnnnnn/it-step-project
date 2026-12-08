import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { RAW_RECIPES } from '../src/data/recipeSources.ts';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { getLoadedRecipe, loadRecipeDetails } from '../src/data/loadRecipeDetails.ts';
import expansionRecipes from '../src/data/expansionRecipes.json' with { type: 'json' };
import composition from '../scripts/home-recipe-nutrition.json' with { type: 'json' };
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { getIngredient } from '../src/data/ingredients.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { estimateRecipeServingCost, getRecipePriceIndex } from '../src/lib/recipeServingCost.ts';
import { getCompatibleRecipe } from '../src/lib/recipeMatching.ts';

test('hydrates 500 recipes on demand and preserves instruction IDs, labels and quantities', async () => {
  assert.equal(PLANNER_RECIPES.length, 500);
  assert.equal(expansionRecipes.length, 200);
  const raw = new Map(RAW_RECIPES.map((recipe) => [recipe.id, recipe]));
  for (const summary of PLANNER_RECIPES) {
    assert.equal(getLoadedRecipe(summary), undefined);
    const detail = await loadRecipeDetails(summary);
    const editor = raw.get(detail.id);
    assert.deepEqual(detail.steps, editor.steps, detail.id);
    assert.deepEqual(detail.english, editor.english, detail.id);
    assert.deepEqual(detail.ingredients.map(({ pantryId, ...ingredient }) => ingredient), editor.ingredients, detail.id);
  }
});

test('audits new photos, nutrition, allergies and grocery prices for every new recipe', () => {
  const digests = new Set();
  for (const recipe of expansionRecipes) {
    assert.ok(recipe.preparationTimeMinutes > 0 && recipe.cookingTimeMinutes >= recipe.preparationTimeMinutes, recipe.id);
    const photo = readFileSync(new URL(`../public${recipe.imageSrc}`, import.meta.url));
    assert.equal(photo.toString('ascii', 8, 12), 'WEBP');
    digests.add(createHash('sha256').update(photo).digest('hex'));
    const sums = { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 };
    for (const { ingredientId, amount, measurementBasis } of recipe.ingredients) {
      assert.ok(amount.value > 0 && ['g', 'ml', 'piece'].includes(amount.unit), ingredientId);
      const suffix = measurementBasis === 'cooked' ? ':c' : measurementBasis === 'drained' ? ':d' : '';
      const profile = composition[ingredientId + suffix] ?? composition[ingredientId];
      const factor = { g: 1, ml: profile.gramsPerMl, piece: profile.gramsPerPiece }[amount.unit];
      assert.ok(Number.isFinite(factor), ingredientId);
      for (const key of Object.keys(sums)) sums[key] += (amount.value * factor * (profile.edibleFraction ?? 1)) * profile.per100g[key] / 100;
      for (const allergen of getIngredient(ingredientId).allergens ?? []) {
        assert.ok(recipe.allergens.includes(allergen), `${recipe.id}/${allergen}`);
        assert.equal(getCompatibleRecipe(recipe, { selectedDiet: 'no_limits', selectedAllergens: [allergen], selectedDislikes: [] }), null);
      }
    }
    assert.ok(sums.kcal > 0, recipe.id);
    for (const [key, sum] of Object.entries(sums)) {
      assert.ok(Math.abs(recipe.nutrition[key] - sum / recipe.baseServings) < (key === 'kcal' ? 0.500001 : 0.050001), `${recipe.id}/${key}`);
    }
    const indexed = PLANNER_RECIPES.find(({ id }) => id === recipe.id);
    for (const store of SUPERMARKETS) {
      const basket = calculateGroceries([{ recipe: indexed, servings: recipe.baseServings * 2 }], {}, store);
      assert.ok(basket.needs.length + basket.review.length > 0, recipe.id);
      assert.ok(Number.isFinite(basket.estimatedBuyUah), recipe.id);
      const serving = estimateRecipeServingCost(indexed, getRecipePriceIndex(store));
      assert.ok(serving.amountUah === null || Number.isFinite(serving.amountUah), recipe.id);
    }
  }
  assert.equal(digests.size, expansionRecipes.length, 'Each dish must have a separate photo');
});
