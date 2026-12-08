import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { assessMenuCoverage, fillEmptyMenuSlots, getCompatibleMenuSelections, getMenuRecipeSelections, getMenuSlots, migrateFlatMenu, regenerateMenu, resolveMenuEntries, restoreMenuEntries } from '../src/lib/mealPlan.ts';
import { DEFAULT_MENU_PREFERENCES } from '../src/lib/menuPreferences.ts';
import { createMenuBudgetEvaluator } from '../src/lib/menuBudget.ts';
import { getCompatibleRecipe } from '../src/lib/recipeMatching.ts';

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
  assert.equal(filled[0], manual);
  const [added] = filled.slice(1);
  assert.match(added.id, /^auto-/);
  assert.deepEqual(filled.slice(1), [{ ...entry(added.id, 'wed', 2), source: 'automatic' }]);
  assert.notEqual(fillEmptyMenuSlots([manual], options)[1].id, added.id);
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

test('builds a main and a suitable side as one meal and leaves a light salad alone out of auto-plans', () => {
  const lightSalad = { ...dish('light-salad', ['lunch'], 'cucumber'), dishType: 'salad',
    nutrition: { kcal: 95, proteinG: 2, carbsG: 12 } };
  const chicken = { ...dish('chicken', ['lunch'], 'chicken_fillet'), dishType: 'main',
    nutrition: { kcal: 215, proteinG: 28, carbsG: 4 } };
  const potatoes = { ...dish('potatoes', ['lunch'], 'potato'), dishType: 'side',
    nutrition: { kcal: 150, proteinG: 4, carbsG: 24 } };
  const stew = { ...dish('stew', ['lunch'], 'potato', 350), dishType: 'main',
    nutrition: { kcal: 390, proteinG: 18, carbsG: 36 } };
  const options = { slots: getMenuSlots(['mon'], ['lunch']), servings: 2, weeklyBudget: 600, evaluate:
    createMenuBudgetEvaluator({}, { products: [product('cucumber', 25), product('chicken_fillet', 130), product('potato', 25)] }) };
  assert.deepEqual(fillEmptyMenuSlots([], { ...options, recipes: [lightSalad] }), []);
  const optionsWithSides = { ...options, recipes: [lightSalad, chicken, potatoes] };
  const plan = fillEmptyMenuSlots([], optionsWithSides);
  assert.equal(plan.length, 2);
  assert.equal(plan[0].recipeId, 'chicken');
  assert.ok(['potatoes', 'light-salad'].includes(plan[1].recipeId));
  assert.equal(assessMenuCoverage(plan, optionsWithSides).filled, 1);
  assert.deepEqual(fillEmptyMenuSlots([], { ...options, recipes: [potatoes, stew] }).map(({ recipeId }) => recipeId), ['stew']);
});

test('reuses cooked servings from one batch and resolves their shopping selection only once', () => {
  const main = { ...dish('beef-carrot-gravy-stew', ['lunch'], 'rice'), dishType: 'main',
    difficulty: 'easy', cookingTimeMinutes: 35, nutrition: { kcal: 390, proteinG: 20, carbsG: 40 } };
  const options = { slots: getMenuSlots(['mon', 'tue', 'wed'], ['lunch']), servings: 2, weeklyBudget: 70,
    recipes: [main], evaluate: createMenuBudgetEvaluator(pantry, store), preferences: { ...DEFAULT_MENU_PREFERENCES, useLeftovers: true } };
  const plan = fillEmptyMenuSlots([], options);
  assert.equal(plan.length, 3);
  assert.equal(plan[1].leftoverOf, plan[0].id);
  assert.equal(plan[2].leftoverOf, plan[0].id);
  const byId = new Map([[main.id, main]]);
  const restored = restoreMenuEntries(JSON.parse(JSON.stringify(plan)));
  const selections = getMenuRecipeSelections(restored, byId, unrestricted);
  assert.deepEqual(selections.map(({ servings }) => servings), [6]);
  assert.equal(calculateGroceries(selections, pantry, store).needs[0].required.value, 300);
  assert.equal(calculateGroceries(selections, pantry, store).purchases[0].quantity, 1);
  assert.equal(assessMenuCoverage(restored, options).filled, 3);
  const invalid = resolveMenuEntries(restored.slice(1), byId, unrestricted);
  assert.ok(invalid.every(({ conflict }) => conflict === 'leftover'));
  assert.deepEqual(getMenuRecipeSelections(restored.slice(1), byId, unrestricted), []);
  const broken = restoreMenuEntries([{ ...plan[1], leftoverOf: { corrupt: true } }]);
  assert.equal(resolveMenuEntries(broken, byId, unrestricted)[0].conflict, 'leftover');
  assert.deepEqual(getMenuRecipeSelections(broken, byId, unrestricted), []);

  const changed = restored.map((item, index) => index === 1 ? { ...item, servings: 4 } : item);
  assert.deepEqual(getMenuRecipeSelections(changed, byId, unrestricted).map(({ servings }) => servings), [8]);
  assert.equal(regenerateMenu(restored, options, 'mon'), restored);
});

test('regenerates only a selected day, keeping its pinned dishes and other days', () => {
  const main = dish('main', ['lunch', 'dinner'], 'rice');
  const alternate = dish('alternate', ['dinner'], 'rice');
  const excluded = dish('excluded', ['dinner'], 'rice');
  const plan = [
    { ...entry('other-day', 'mon', 2), recipeId: main.id },
    { ...entry('pinned-day', 'tue', 2), recipeId: main.id, pinned: true },
    { ...entry('replace-day', 'tue', 2), recipeId: main.id, meal: 'dinner', source: 'automatic' },
  ];
  const options = { slots: getMenuSlots(['mon', 'tue'], ['lunch', 'dinner']), recipes: [main, alternate, excluded], servings: 2,
    evaluate: createMenuBudgetEvaluator({}, { products: [product('rice', 50)] }), excludedRecipeIds: ['excluded'], weeklyBudget: 200 };
  const next = regenerateMenu(plan, options, 'tue');
  assert.deepEqual(next.slice(0, 2), plan.slice(0, 2));
  assert.equal(next[2].recipeId, alternate.id);
  assert.equal(next[2].day, 'tue');
  assert.equal(regenerateMenu(plan, { ...options, weeklyBudget: 0 }, 'tue'), plan);
});

test('uses mode weights and enforces time, difficulty and budget limits', () => {
  const meals = ['breakfast'];
  const affordable = { ...dish('affordable', meals, 'rice'), difficulty: 'easy', cookingTimeMinutes: 15 };
  const expensive = { ...dish('expensive', meals, 'pasta'), difficulty: 'easy', cookingTimeMinutes: 25 };
  const advanced = { ...dish('advanced', meals, 'potato'), difficulty: 'hard', cookingTimeMinutes: 20 };
  const tooSlow = { ...dish('too-slow', meals, 'buckwheat'), difficulty: 'easy', cookingTimeMinutes: 31 };
  const store = { products: [product('rice', 40), product('pasta', 110), product('potato', 20), product('buckwheat', 20)] };
  const options = { slots: getMenuSlots(['mon', 'tue'], meals), servings: 2, weeklyBudget: 200,
    recipes: [affordable, expensive, advanced, tooSlow], evaluate: createMenuBudgetEvaluator({}, store) };
  const preferences = { ...DEFAULT_MENU_PREFERENCES, maxMinutes: 30, maxDifficulty: 'easy' };
  const economy = fillEmptyMenuSlots([], { ...options, preferences: { ...preferences, mode: 'economy' } });
  const variety = fillEmptyMenuSlots([], { ...options, preferences: { ...preferences, mode: 'variety' } });
  assert.deepEqual(economy.map(({ recipeId }) => recipeId), ['affordable', 'affordable']);
  assert.equal(new Set(variety.map(({ recipeId }) => recipeId)).size, 2);
  assert.ok(variety.every(({ recipeId }) => ['affordable', 'expensive'].includes(recipeId)));
  const ownRice = { rice: { quantity: 200, unit: 'g' } };
  const zero = fillEmptyMenuSlots([], { ...options, preferences, weeklyBudget: 0, evaluate: createMenuBudgetEvaluator(ownRice, store) });
  assert.equal(zero.length, 2);
  assert.ok(zero.every(({ recipeId }) => recipeId === affordable.id));
});

test('uses the real catalog and strict restrictions with no pantry, never filling a slot with an unsafe fallback', () => {
  const catalog = new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe]));
  const restrictions = { selectedAllergens: ['dairy', 'eggs', 'fish', 'nuts'], selectedDislikes: ['onion'],
    selectedDiet: 'vegan', selectedAppliances: ['stove'] };
  const options = {
    slots: getMenuSlots(['mon', 'tue', 'wed'], ['breakfast', 'lunch', 'dinner']),
    recipes: PLANNER_RECIPES.flatMap((recipe) => getCompatibleRecipe(recipe, restrictions) ?? []),
    servings: 2, weeklyBudget: 1800, evaluate: createMenuBudgetEvaluator({}, SUPERMARKETS[0]),
  };
  const plan = fillEmptyMenuSlots([], options);
  assert.ok(plan.length > 0);
  assert.ok(resolveMenuEntries(plan, catalog, restrictions).every(({ recipe, conflict }) => conflict === null &&
    recipe.diets.includes('vegan') && recipe.appliances.every((id) => id === 'stove') &&
    recipe.allergens.every((id) => !restrictions.selectedAllergens.includes(id)) &&
    recipe.dislikableIngredients.every((id) => !restrictions.selectedDislikes.includes(id))));
  const quote = options.evaluate(getMenuRecipeSelections(plan, catalog, restrictions));
  assert.ok(quote.amountUah > 0 && quote.amountUah <= options.weeklyBudget);
  assert.equal(quote.unresolved, 0);
  assert.deepEqual(fillEmptyMenuSlots([], { ...options, weeklyBudget: 0 }), []);
});
