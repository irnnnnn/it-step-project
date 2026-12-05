import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { assessMenuCoverage, fillEmptyMenuSlots, getCompatibleMenuSelections, getMenuRecipeSelections, getMenuSlots, migrateFlatMenu, restoreMenuEntries } from '../src/lib/mealPlan.ts';
import { createMenuBudgetEvaluator } from '../src/lib/menuBudget.ts';

const unrestricted = { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' };
const ingredients = [{ pantryId: 'rice', name: 'Рис', amount: { value: 300, unit: 'g' } }];
const riceRecipe = { id: 'rice', baseServings: 2, ingredients, english: { ingredients: [] }, meals: ['lunch'],
  diets: [], allergens: [], dislikableIngredients: [], appliances: ['stove'] };
const catalog = new Map([[riceRecipe.id, riceRecipe]]);
const pantry = { rice: { quantity: 100, unit: 'g' } };
const store = { products: [{ pantryMatchId: 'rice', unit: '250 г', priceUah: 50 }] };
const entry = (id, day, servings) => ({ id, day, servings, meal: 'lunch', recipeId: 'rice' });
const dish = (id, meals, pantryId, value = 100, unit = 'g', origin = 'UA') => ({
  ...riceRecipe, id, meals, origin, ingredients: [{ pantryId, name: pantryId, amount: { value, unit } }],
});
const product = (pantryMatchId, priceUah, unit = '400 г') => ({ pantryMatchId, priceUah, unit });

test('migrates a legacy plan into the selected days and meals with the existing serving count', () => {
  const entries = migrateFlatMenu(['rice', 'salad', 'rice', 'soup', ''], ['fri', 'tue'], ['dinner', 'breakfast'], 3);
  assert.deepEqual(entries.map(({ recipeId, day, meal, servings }) => [recipeId, day, meal, servings]), [
    ['rice', 'tue', 'breakfast', 3], ['salad', 'tue', 'dinner', 3], ['soup', 'fri', 'breakfast', 3],
  ]);
  assert.deepEqual(migrateFlatMenu(['rice'], [], [], 1)[0], { id: 'legacy-0', recipeId: 'rice', day: 'mon', meal: 'lunch', servings: 1 });
});

test('restores repeats as distinct entries while discarding malformed entries and duplicate IDs', () => {
  const monday = entry('a', 'mon', 2);
  const wednesday = entry('b', 'wed', 4);
  assert.deepEqual(restoreMenuEntries([monday, wednesday, { ...monday, day: 'fri' }, entry('c', 'bad', 1), entry('d', 'fri', 1.5), null]),
    [monday, wednesday]);
});

test('aggregates separate servings of one recipe before subtracting pantry stock and rounding packs', () => {
  const entries = [entry('a', 'mon', 2), entry('b', 'wed', 4)];
  const result = calculateGroceries(getMenuRecipeSelections(entries, catalog, unrestricted), pantry, store);
  assert.equal(result.needs[0].required.value, 900);
  assert.equal(result.needs[0].shortage.value, 800);
  assert.equal(result.purchases[0].quantity, 4);
  assert.equal(result.estimatedBuyUah, 200);
  const moved = [entries[0], { ...entries[1], day: 'sun', meal: 'dinner' }];
  assert.deepEqual(calculateGroceries(getMenuRecipeSelections(moved, catalog, unrestricted), pantry, store), result);
});

test('fills open selected slots within the combined budget and preserves existing entries', () => {
  const manual = entry('auto-0', 'mon', 2);
  const slots = getMenuSlots(['wed', 'mon', 'tue'], ['dinner', 'lunch']);
  const options = { slots, recipes: [riceRecipe], servings: 2, evaluate: createMenuBudgetEvaluator(pantry, store), weeklyBudget: 100 };
  const filled = fillEmptyMenuSlots([manual], options);
  assert.deepEqual(filled, [manual, { ...entry('auto-1', 'wed', 2), source: 'automatic' }]);
  assert.equal(fillEmptyMenuSlots(filled, options), filled);
});

test('leaves unavailable dishes out of needs without deleting scheduled entries', () => {
  const soup = PLANNER_RECIPES.find(({ id }) => id === 'pumpkin-cream-soup');
  const existing = { ...entry('soup', 'thu', 4), recipeId: soup.id };
  const byId = new Map([[soup.id, soup]]);
  const restrictions = { ...unrestricted, selectedAllergens: ['dairy'], selectedAppliances: ['stove', 'blender'] };
  assert.deepEqual(getMenuRecipeSelections([existing, entry('missing', 'wed', 1)], byId, restrictions), []);
  assert.equal(getMenuRecipeSelections([existing], byId, unrestricted).length, 1);
});

test('looks beyond a cheap first dish to fill more slots by sharing the same grocery pack', () => {
  const standalone = dish('standalone', ['breakfast'], 'potato');
  const sharedBreakfast = dish('shared-breakfast', ['breakfast'], 'rice');
  const lunch = dish('lunch', ['lunch'], 'rice', 100, 'g', 'JP');
  const dinner = dish('dinner', ['dinner'], 'rice', 100, 'g', 'IT');
  const evaluate = createMenuBudgetEvaluator({}, { products: [product('potato', 70), product('rice', 90)] });
  const recipes = [standalone, sharedBreakfast, lunch, dinner];
  const options = { slots: getMenuSlots(['mon'], ['breakfast', 'lunch', 'dinner']), recipes, evaluate, servings: 2, weeklyBudget: 95 };
  const plan = fillEmptyMenuSlots([], options);
  assert.deepEqual(plan.map(({ recipeId }) => recipeId), ['shared-breakfast', 'lunch', 'dinner']);
  assert.equal(assessMenuCoverage(plan, options).quote.amountUah, 90);
});

test('prefers different dishes that can share the same pack without buying more', () => {
  const first = dish('first', ['lunch'], 'rice');
  const second = dish('second', ['lunch'], 'rice', 100, 'g', 'IT');
  const evaluate = createMenuBudgetEvaluator({}, { products: [product('rice', 50)] });
  const options = { slots: getMenuSlots(['mon', 'tue'], ['lunch']), recipes: [first, second], evaluate, servings: 2, weeklyBudget: 50 };
  const plan = fillEmptyMenuSlots([], options);
  assert.equal(new Set(plan.map(({ recipeId }) => recipeId)).size, 2);
  assert.equal(assessMenuCoverage(plan, options).quote.amountUah, 50);
});

test('accounts for measured stock, mixed unit estimates and existing extra cart packs', () => {
  const weighed = dish('weighed', ['lunch'], 'milk', 400);
  const measured = dish('measured', ['lunch'], 'milk', 200, 'ml');
  const availableStore = { products: [product('milk', 80, '500 г'), product('rice', 50)] };
  const evaluate = createMenuBudgetEvaluator({ milk: { unit: 'g', quantity: 100 } }, availableStore, { entries: { rice: { quantity: 2 } }, customCount: 0 });
  const quote = evaluate([{ recipe: weighed, servings: 2 }, { recipe: measured, servings: 2 }]);
  assert.equal(quote.amountUah, 260);
  assert.equal(quote.reserveUah, 80);
  assert.equal(quote.estimatedIngredients, 1);
  assert.equal(quote.unresolved, 0);
});

test('reports pricing gaps and cheapest next cost while leaving uncertain or unaffordable slots open', () => {
  const recipes = [dish('unknown', ['breakfast'], 'unpriced'), dish('lunch', ['lunch'], 'rice'), dish('too-costly', ['dinner'], 'potato')];
  const evaluate = createMenuBudgetEvaluator({}, { products: [product('rice', 40), product('potato', 70)] });
  const options = { slots: getMenuSlots(['mon'], ['breakfast', 'lunch', 'dinner', 'snack']), recipes, evaluate, servings: 2, weeklyBudget: 100 };
  const plan = fillEmptyMenuSlots([], options);
  const coverage = assessMenuCoverage(plan, options);
  assert.equal(coverage.filled, 1);
  assert.equal(plan[0].recipeId, 'lunch');
  assert.deepEqual(coverage.counts, { restrictions: 1, pricing: 1, budget: 1, replace: 0, available: 0 });
  assert.equal(coverage.closestOverBudgetUah, 10);
  const suggestion = assessMenuCoverage([], options).suggestion;
  assert.equal(suggestion.recipe.id, 'lunch');
  assert.equal(suggestion.quote.amountUah, 40);
});

test('quotes an individual replacement against exactly the other scheduled dishes and their portions', () => {
  const swapped = dish('swapped', ['lunch'], 'rice', 100);
  const recipes = new Map([['rice', riceRecipe], ['swapped', swapped]]);
  const original = [entry('a', 'mon', 2), entry('b', 'tue', 4)];
  const evaluate = createMenuBudgetEvaluator(pantry, store);
  const others = getCompatibleMenuSelections(original, recipes, 'b');
  assert.deepEqual(others.map(({ recipe, servings }) => [recipe.id, servings]), [['rice', 2]]);
  assert.equal(evaluate([...others, { recipe: swapped, servings: 4 }]).amountUah, 100);
});
