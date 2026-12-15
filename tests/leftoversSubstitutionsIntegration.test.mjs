import assert from 'node:assert/strict';
import test from 'node:test';
import { loadRecipeDetails } from '../src/data/loadRecipeDetails.ts';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { restoreCart } from '../src/lib/cartStorage.ts';
import { previewConsumption } from '../src/lib/inventoryTransactions.ts';
import { getResolvedMenuSelections, resolveMenuEntries } from '../src/lib/mealPlan.ts';
import { recordCookingState, undoCookingState } from '../src/lib/preparedCooking.ts';
import { createPreparedDish, plannedPreparedMeals, preparedDishRef, preparedMenuSources, remainingServings } from '../src/lib/preparedDishes.ts';
import { scaleIngredientAmount } from '../src/lib/recipePortions.ts';
import { applyRecipeSubstitutions, getSubstitutionRules, restoreSubstitutionChoices } from '../src/lib/recipeSubstitutions.ts';
import { plannedDemands } from '../src/lib/substitutionAvailability.ts';

// Stage 28 (prepared leftovers) and stage 30 (ingredient substitutions) merged into main together:
// these checks cover the paths where both features meet.
const now = new Date('2026-12-14T10:00:00.000Z');
const today = '2026-12-14';
const week = '2026-12-14';
const allowed = { selectedDiet: 'no_limits', selectedDislikes: [], selectedAllergens: [] };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const source = await loadRecipeDetails(PLANNER_RECIPES.find(({ id: recipeId }) => recipeId === 'herb-chicken-veggies'));
const catalog = new Map([[source.id, source]]);
const ruleId = 'turkey-breast-for-chicken';
const index = source.ingredients.findIndex((_, item) => getSubstitutionRules(source, item).some(({ id: rule }) => rule === ruleId));
const variant = applyRecipeSubstitutions(source, { [index]: ruleId }, allowed);
const uses = (recipe, servings) => recipe.ingredients.map(({ pantryId, amount }) => ({
  pantryId, amount: scaleIngredientAmount(amount, recipe.baseServings, servings),
}));

test('cooking an adapted recipe and keeping leftovers deducts the substitute once and never the original', () => {
  assert.ok(index >= 0, 'the catalog recipe has a chicken line with the turkey rule');
  assert.equal(variant.ingredients[index].pantryId, 'turkey');
  const state = restoreCart({ pantryStock: { turkey: { quantity: 2, unit: 'kg' }, chicken_fillet: { quantity: 2, unit: 'kg' } } });
  const servings = source.baseServings * 2;
  const ingredients = uses(variant, servings);
  const expected = previewConsumption(state.pantryStock, ingredients, { details: state.pantryDetails, today, lots: state.pantryLots }).deductions;
  const draft = { id: 'cook-turkey', recipeId: source.id, cookedAt: now.toISOString(), servings, rating: null, note: '',
    menuEntryId: 'tue-dinner', menuWeek: week, menuSubstitutions: { [index]: ruleId } };
  const kept = createPreparedDish({ id: id(1), recipeId: source.id, name: null, servings: 2, cookedOn: today, expiresOn: null, storage: 'fridge',
    cookingId: draft.id }, now);
  const next = recordCookingState(state, draft, ingredients, expected, kept, today);
  assert.deepEqual(next.pantryStock.chicken_fillet, state.pantryStock.chicken_fillet, 'the replaced product is untouched');
  assert.ok(next.pantryStock.turkey.quantity < state.pantryStock.turkey.quantity, 'the substitute is deducted');
  assert.deepEqual(next.cookingHistory[0].menuSubstitutions, { [index]: ruleId }, 'the cooked record keeps the confirmed substitution');
  assert.equal(remainingServings(next.preparedDishes[0], next.preparedUses), 2);
  assert.equal(recordCookingState(next, draft, ingredients, expected, kept, today), next, 'a repeated record never deducts twice');
  const undone = undoCookingState(next, draft.id);
  assert.deepEqual(undone.pantryStock, state.pantryStock, 'undo restores the substitute exactly');
  assert.equal(undone.preparedDishes.length, 0, 'undo removes untouched leftovers');
});

test('a fridge meal in the menu adds no ingredient demand and never reserves stock a substitution could use', () => {
  const dish = createPreparedDish({ id: id(2), recipeId: source.id, name: null, servings: 2, cookedOn: today, expiresOn: null, storage: 'fridge' }, now);
  const ref = preparedDishRef(dish.id);
  const entries = [
    { id: 'wed-dinner', day: 'wed', meal: 'dinner', recipeId: source.id, servings: 2, substitutions: { [index]: ruleId } },
    { id: 'tue-lunch', day: 'tue', meal: 'lunch', recipeId: ref, servings: 2, leftoverOf: ref,
      substitutions: restoreSubstitutionChoices(ref, { [index]: ruleId }) },
  ];
  assert.deepEqual(entries[1].substitutions, {}, 'a prepared dish cannot carry ingredient substitutions');
  const sources = preparedMenuSources([dish], [], plannedPreparedMeals({ [week]: entries }), week, catalog);
  for (const fridge of [sources, undefined]) {
    // With and without fridge sources (the substitution dialog resolves without them), only the cooked dish needs turkey.
    const rows = resolveMenuEntries(entries, catalog, allowed, undefined, undefined, fridge);
    const selections = getResolvedMenuSelections(rows);
    assert.deepEqual(selections.map(({ recipe, servings, day }) => [recipe.id, servings, day]), [[source.id, 2, 'wed']]);
    const turkey = plannedDemands('turkey', selections, week, today);
    const chicken = plannedDemands('chicken_fillet', selections, week, today);
    assert.equal(turkey.length, 1);
    assert.equal(chicken.length, 0, 'the substituted line no longer reserves chicken');
  }
});
