import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { getRecipeOriginLabel, RECIPE_DIFFICULTIES, RECIPE_DISH_TYPES } from '../src/data/recipeCatalogLabels.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { buildRecipeCatalog, DEFAULT_RECIPE_FILTERS, filterRecipeCatalog } from '../src/lib/recipeCatalog.ts';
import { estimateRecipeServingCost, getRecipePriceIndex } from '../src/lib/recipeServingCost.ts';

const unrestricted = { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' };
const store = SUPERMARKETS[0];
const catalog = buildRecipeCatalog(PLANNER_RECIPES, {}, store);
const item = (id) => catalog.find(({ recipe }) => recipe.id === id);
const apply = (filters = {}, query = '', sort = 'pantry', restrictions = unrestricted, entries = catalog) =>
  filterRecipeCatalog(entries, { ...DEFAULT_RECIPE_FILTERS, ...filters }, query, sort, restrictions);

test('catalog metadata and labels cover every recipe without repurposing meal categories', () => {
  assert.equal(catalog.length, 150);
  for (const { recipe } of catalog) {
    assert.ok(recipe.origin && Object.hasOwn(RECIPE_DIFFICULTIES, recipe.difficulty));
    assert.ok(Object.hasOwn(RECIPE_DISH_TYPES, recipe.dishType));
    assert.notEqual(getRecipeOriginLabel(recipe.origin, 'uk'), recipe.origin);
    assert.notEqual(getRecipeOriginLabel(recipe.origin, 'en'), recipe.origin);
  }
  const { recipe } = item('creme-brulee');
  assert.equal(recipe.category, 'Перекус');
  assert.equal(recipe.dishType, 'dessert');
});

test('the complete catalog is available without applying a saved meal plan’s restrictions', () => {
  const settings = { selectedAllergens: ['dairy'], selectedDislikes: [], selectedDiet: 'keto', selectedAppliances: ['stove'] };
  const matched = filterRecipeCatalog(catalog, DEFAULT_RECIPE_FILTERS, '', 'pantry', settings);
  assert.ok(matched.entries.length > 0 && matched.entries.length < catalog.length);
  const full = filterRecipeCatalog(catalog, DEFAULT_RECIPE_FILTERS, '', 'pantry');
  assert.deepEqual(new Set(full.entries.map(({ recipe }) => recipe.id)), new Set(PLANNER_RECIPES.map(({ id }) => id)));
  assert.equal(full.blockedByPreferences, false);
});

test('applies numerical, categorical and diet filters together with search in either language', () => {
  const { recipe, price, totalMinutes, missingIngredients } = item('apfelstrudel');
  assert.equal(price.unpriced, 0);
  const filters = {
    meal: recipe.category, diet: 'vegetarian', maxMinutes: String(totalMinutes),
    difficulty: 'hard', maxCalories: String(recipe.nutrition.kcal), maxPrice: String(price.amountUah),
    maxMissing: String(missingIngredients), origin: 'AT', appliance: 'oven', dishType: 'dessert',
  };
  for (const query of ['яблучний штрудель', 'Apfelstrudel']) {
    assert.deepEqual(apply(filters, query).entries.map(({ recipe }) => recipe.id), ['apfelstrudel']);
  }
  assert.equal(apply({ ...filters, maxMinutes: String(totalMinutes - 1) }, 'Apfelstrudel').entries.length, 0);
  assert.equal(apply({ ...filters, maxMissing: String(missingIngredients - 1) }, 'Apfelstrudel').entries.length, 0);
  assert.equal(apply({ ...filters, maxPrice: '0' }, 'Apfelstrudel').entries.length, 0);
  assert.equal(apply({}, 'creme brulee').entries[0].recipe.id, 'creme-brulee');
});

test('filters specific cooking methods and keeps selected planner restrictions', () => {
  const result = apply({ appliance: 'grill' }, 'Сувлакі').entries;
  assert.equal(result[0].recipe.methodLabel.en, 'On a charcoal grill');
  assert.equal(apply({ appliance: 'none' }, 'Гуакамоле').entries[0].recipe.id, 'guacamole');
  const blocked = apply({ appliance: 'grill' }, 'Souvlaki', 'pantry', { ...unrestricted, selectedAppliances: ['stove'] });
  assert.deepEqual(blocked, { entries: [], blockedByPreferences: true });
  assert.deepEqual(
    apply({}, 'Souvlaki', 'pantry', { ...unrestricted, selectedAllergens: ['dairy'] }),
    { entries: [], blockedByPreferences: true },
  );
});

test('prices quantities used per serving and leaves incompatible measures unpriced', () => {
  const prices = getRecipePriceIndex({ products: [
    { pantryMatchId: 'garlic', unit: '100 г', priceUah: 50 },
    { pantryMatchId: 'rice', unit: '500 г', priceUah: 50 },
  ] });
  const recipe = { baseServings: 2, ingredients: [
    { pantryId: 'garlic', amount: { value: 2, unit: 'clove' } },
    { pantryId: 'rice', amount: { value: 200, unit: 'g' } },
    { pantryId: 'rice', amount: { value: 1, unit: 'piece' } },
    { amount: { value: 500, unit: 'ml' } },
    { pantryId: 'salt', amount: null },
  ], english: { ingredients: [{}, {}, {}, { name: 'Cold water' }, {}] } };
  assert.deepEqual(estimateRecipeServingCost(recipe, prices), { amountUah: 11.5, unpriced: 1 });
  assert.equal(apply({ maxPrice: '1000' }, 'Guacamole').entries.length, 0);
});

test('sorts both ways by price, calories and total time, with incomplete prices last', () => {
  for (const [asc, desc, value] of [
    ['time', 'time_desc', (entry) => entry.totalMinutes],
    ['calories', 'calories_desc', (entry) => entry.recipe.nutrition.kcal],
    ['price', 'price_desc', (entry) => entry.price.amountUah],
  ]) {
    for (const [sort, direction] of [[asc, 1], [desc, -1]]) {
      const { entries } = apply({}, '', sort);
      const comparable = sort.startsWith('price') ? entries.filter(({ price }) => price.unpriced === 0) : entries;
      assert.ok(comparable.every((entry, index) => index === 0 || (value(entry) - value(comparable[index - 1])) * direction >= 0));
      if (sort.startsWith('price')) assert.ok(entries.slice(comparable.length).every(({ price }) => price.unpriced > 0));
    }
  }
  assert.equal(item('souvlaki').totalMinutes, 155);
});

test('counts missing pantry products once and uses measured full coverage for the pantry filter', () => {
  const smoothie = item('banana-berry-smoothie').recipe;
  const pantry = {
    bananas: { quantity: 2, unit: 'pcs' },
    berries: { quantity: 150, unit: 'g' },
    milk: { quantity: 0.3, unit: 'l' },
    yogurt: { quantity: 80, unit: 'g' },
  };
  const [full] = buildRecipeCatalog([smoothie], pantry, store);
  const [short] = buildRecipeCatalog([{ ...smoothie, ingredients: [...smoothie.ingredients, smoothie.ingredients[0]] }], pantry, store);
  assert.equal(short.missingIngredients, 1);
  assert.equal(apply({ pantryOnly: true, maxMissing: '0' }, '', 'pantry', unrestricted, [short]).entries.length, 0);
  assert.equal(apply({ pantryOnly: true, maxMissing: '0' }, '', 'pantry', unrestricted, [full]).entries[0].percent, 100);
  assert.equal(full.price.amountUah, item('banana-berry-smoothie').price.amountUah);
});
