import { loadRecipeDetails } from '../src/data/loadRecipeDetails.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { ingredientSubstitutionRules } from '../src/data/ingredientSubstitutionRules.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { getMenuRecipeSelections } from '../src/lib/mealPlan.ts';
import { pantryItemIds } from '../src/lib/inventoryTransactions.ts';
import { estimateRecipeServingCost, getRecipePriceIndex } from '../src/lib/recipeServingCost.ts';
import { applyRecipeSubstitutions, getSubstitutionRules, getSubstituteStock, isSubstitutionCompatible,
  restoreRecipeSubstitutions } from '../src/lib/recipeSubstitutions.ts';

const detailedRecipes = await Promise.all(PLANNER_RECIPES.map(loadRecipeDetails));
const catalog = new Map(detailedRecipes.map((recipe) => [recipe.id, recipe]));
const allowed = { selectedDiet: 'no_limits', selectedDislikes: [], selectedAllergens: [] };

test('every curated replacement resolves to an existing recipe, measured ingredient, and pantry product', () => {
  for (const rule of ingredientSubstitutionRules) {
    assert.ok(pantryItemIds.has(rule.to));
    assert.ok(rule.source.startsWith('https://'));
    for (const id of rule.recipeIds) {
      const source = catalog.get(id);
      assert.ok(source, id);
      const indices = source.ingredients.flatMap((_, index) => getSubstitutionRules(source, index).includes(rule) ? [index] : []);
      assert.equal(indices.length, 1, id);
      const [index] = indices;
      const adjusted = applyRecipeSubstitutions(source, { [index]: rule.id }, allowed);
      assert.equal(adjusted.ingredients[index].pantryId, rule.to);
      assert.equal(adjusted.ingredients[index].name, rule.name.uk);
      assert.equal(adjusted.english.ingredients[index].name, rule.name.en);
      assert.equal(adjusted.ingredients[index].amount.value, source.ingredients[index].amount.value * rule.ratio);
      assert.equal(adjusted.steps.length, source.steps.length);
      assert.equal(adjusted.ingredientVariant.source, source);
      assert.equal(applyRecipeSubstitutions(adjusted, {}, allowed), source);
    }
  }
  const salad = catalog.get('greek-fresh-salad');
  assert.ok(salad.ingredients.some(({ pantryId }) => pantryId === 'olive_oil'));
  assert.equal(applyRecipeSubstitutions(salad, { [salad.ingredients.findIndex(({ pantryId }) => pantryId === 'olive_oil')]: 'refined-sunflower-oil' }, allowed), salad);
});

test('suspends a saved choice if either the substitute or whole dish conflicts with user restrictions', () => {
  const recipe = catalog.get('ukrainian-borscht');
  const [yogurt] = getSubstitutionRules(recipe, 15);
  const [parsley] = getSubstitutionRules(recipe, 9);
  for (const restrictions of [
    { ...allowed, selectedAllergens: ['dairy'] }, { ...allowed, selectedDiet: 'vegan' },
    { ...allowed, selectedDislikes: ['beetroot'] },
  ]) {
    assert.equal(isSubstitutionCompatible(recipe, yogurt, restrictions), false);
    assert.equal(isSubstitutionCompatible(recipe, parsley, restrictions), false);
    assert.equal(applyRecipeSubstitutions(recipe, { 15: yogurt.id }, restrictions), recipe);
  }
  const corrupted = { unknown: { 0: yogurt.id }, 'ukrainian-borscht': { 15: yogurt.id, '1.4': yogurt.id, 7: 'arbitrary' } };
  assert.deepEqual(restoreRecipeSubstitutions(corrupted), { 'ukrainian-borscht': { 15: yogurt.id } });
  assert.equal(applyRecipeSubstitutions(recipe, { 7: yogurt.id }, allowed), recipe);
});

test('uses edited instructions and recalculates recipe nutrition, price and repeated menu purchases', () => {
  const source = catalog.get('vegetable-ragout');
  const choices = { 5: 'canned-tomatoes' };
  const revised = applyRecipeSubstitutions(source, choices, allowed);
  assert.notEqual(revised.nutrition.kcal, source.nutrition.kcal);
  assert.ok(revised.steps.some(({ instruction }) => instruction.includes('розім’яті томати із соком')));
  assert.ok(revised.english.steps.some(({ instruction }) => instruction.includes('canned tomatoes with their juice')));
  assert.ok(source.steps.some(({ instruction }) => instruction.includes('Додайте кабачок і помідори.')));
  const prices = getRecipePriceIndex(SUPERMARKETS[0]);
  assert.notEqual(estimateRecipeServingCost(revised, prices).amountUah, estimateRecipeServingCost(source, prices).amountUah);
  const entries = [1, 2].map((count) => ({ id: String(count), recipeId: source.id, servings: source.baseServings, day: 'mon', meal: 'dinner' }));
  const selections = getMenuRecipeSelections(entries, catalog, allowed, (item) => applyRecipeSubstitutions(item, choices, allowed));
  const groceries = calculateGroceries(selections, { tinned_tomatoes: { quantity: 0.1, unit: 'kg' } }, SUPERMARKETS[0]);
  assert.equal(groceries.needs.some(({ pantryId }) => pantryId === 'tomato'), false);
  const tomatoes = groceries.purchases.find(({ need }) => need.pantryId === 'tinned_tomatoes');
  assert.equal(tomatoes.need.required.value, 500);
  assert.equal(tomatoes.need.shortage.value, 400);
  assert.equal(tomatoes.quantity, 1);
});

test('reports partial and unknown stock without mixing weight and volume', () => {
  const amount = { value: 2, unit: 'tbsp' };
  assert.equal(getSubstituteStock(amount, { quantity: 0.05, unit: 'l' }).kind, 'enough');
  assert.equal(getSubstituteStock(amount, { quantity: 25, unit: 'ml' }).kind, 'partial');
  assert.equal(getSubstituteStock(amount, { quantity: 25, unit: 'g' }).kind, 'incompatible');
  assert.equal(getSubstituteStock(amount, { quantity: null, unit: null }).kind, 'unknown');
  assert.equal(getSubstituteStock(amount).kind, 'missing');
});
