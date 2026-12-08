import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { accountRecipeRestrictions, applyAccountMenuDefaults, orderPreferredStores, personalRecipeScore } from '../src/lib/accountPlanning.ts';
import { restorePlanner } from '../src/lib/plannerStorage.ts';
import { getCompatibleRecipe } from '../src/lib/recipeMatching.ts';
import { buildRecipeCatalog, DEFAULT_RECIPE_FILTERS, filterRecipeCatalog } from '../src/lib/recipeCatalog.ts';

const food = { favorites: ['potato'], cuisines: ['UA'], allergens: ['dairy'], disliked: [],
  avoidedIngredients: ['potato'], diet: null, appliances: null, maxMinutes: null, maxDifficulty: null };
const household = { adults: 3, children: 1, servings: 5, mealsPerDay: 2, meals: ['breakfast'], cookDays: 3, useLeftovers: true };
const shopping = { store: 'silpo', priorities: ['varus', 'atb'], budget: 1500, mode: null };

test('account defaults seed planner options without mutating its entries or exclusions', () => {
  const plan = restorePlanner({ selectedAllergens: ['eggs'] });
  const next = applyAccountMenuDefaults(plan, food, household, shopping, 'budget');
  assert.deepEqual(next.diners, { adults: 3, children: 1 });
  assert.deepEqual(next.selectedMeals, ['breakfast', 'lunch']);
  assert.deepEqual(next.selectedDays, ['mon', 'wed', 'fri']);
  assert.equal(next.weeklyBudget, 1500);
  assert.equal(next.menuPreferences.mode, 'economy');
  assert.equal(next.menuPreferences.useLeftovers, true);
  assert.equal(next.menuEntries, plan.menuEntries);
  assert.deepEqual(next.selectedAllergens, ['eggs']);
  assert.deepEqual(orderPreferredStores(SUPERMARKETS, shopping).map(({ id }) => id).slice(0, 3), ['silpo', 'varus', 'atb']);
});

test('applies account allergies and ingredient exclusions to the shared catalog with an empty pantry', () => {
  const restrictions = accountRecipeRestrictions({ selectedAllergens: ['eggs'], selectedDislikes: [], selectedDiet: 'no_limits' }, food, true);
  assert.deepEqual(restrictions.selectedAllergens, ['eggs', 'dairy']);
  const blocked = PLANNER_RECIPES.find((recipe) => recipe.allergens.includes('dairy'));
  assert.equal(getCompatibleRecipe(blocked, restrictions), null);
  const catalog = buildRecipeCatalog(PLANNER_RECIPES, {}, SUPERMARKETS[0]);
  const results = filterRecipeCatalog(catalog, DEFAULT_RECIPE_FILTERS, '', 'pantry', restrictions, food).entries;
  assert.ok(results.length > 0 && results.length < catalog.length);
  assert.ok(results.every(({ recipe }) => !recipe.allergens.some((id) => restrictions.selectedAllergens.includes(id)) &&
    !recipe.ingredients.some(({ ingredientId }) => ingredientId === 'potato')));
  const quick = PLANNER_RECIPES.find((recipe) => recipe.cookingTimeMinutes < 40 && !recipe.waitingTimeMinutes);
  assert.ok(personalRecipeScore(quick, food, 'quick') > personalRecipeScore(quick, food));
});
