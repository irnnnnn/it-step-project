import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { fillEmptyMenuSlots, getMenuRecipeSelections, getMenuSlots, migrateFlatMenu, restoreMenuEntries } from '../src/lib/mealPlan.ts';

const unrestricted = { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' };
const ingredients = [{ pantryId: 'rice', name: 'Рис', amount: { value: 300, unit: 'g' } }];
const riceRecipe = { id: 'rice', baseServings: 2, ingredients, english: { ingredients: [] }, meals: ['lunch'],
  diets: [], allergens: [], dislikableIngredients: [], appliances: ['stove'] };
const catalog = new Map([[riceRecipe.id, riceRecipe]]);
const pantry = { rice: { quantity: 100, unit: 'g' } };
const store = { products: [{ pantryMatchId: 'rice', unit: '250 г', priceUah: 50 }] };
const entry = (id, day, servings) => ({ id, day, servings, meal: 'lunch', recipeId: 'rice' });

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
  const options = { slots, recipes: [riceRecipe], servings: 2, pantry, store, weeklyBudget: 100 };
  const filled = fillEmptyMenuSlots([manual], options);
  assert.deepEqual(filled, [manual, entry('auto-1', 'tue', 2)]);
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
