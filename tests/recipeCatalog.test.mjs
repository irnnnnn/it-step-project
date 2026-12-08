import { loadRecipeDetails } from '../src/data/loadRecipeDetails.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_PANTRY_STARTERS, RECIPE_COLLECTIONS, RECIPE_COLLECTION_MEMBERS, getRecipeCollection } from '../src/data/recipeCollections.ts';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { BATCH_COOKING_RECIPES, RECIPE_THEMES } from '../src/data/recipeThemes.ts';
import { getRecipeOriginLabel, RECIPE_DIFFICULTIES, RECIPE_DISH_TYPES } from '../src/data/recipeCatalogLabels.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { buildRecipeCatalog, DEFAULT_RECIPE_FILTERS, filterRecipeCatalog, getCatalogRestrictions } from '../src/lib/recipeCatalog.ts';
import { estimateRecipeServingCost, getRecipePriceIndex } from '../src/lib/recipeServingCost.ts';

const unrestricted = { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' };
const store = SUPERMARKETS[0];
const catalog = buildRecipeCatalog(PLANNER_RECIPES, {}, store);
const item = (id) => catalog.find(({ recipe }) => recipe.id === id);
const apply = (filters = {}, query = '', sort = 'pantry', restrictions = unrestricted, entries = catalog) =>
  filterRecipeCatalog(entries, { ...DEFAULT_RECIPE_FILTERS, ...filters }, query, sort, restrictions);

test('catalog metadata and labels cover every recipe without repurposing meal categories', () => {
  assert.equal(catalog.length, 500);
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
  assert.deepEqual(estimateRecipeServingCost(recipe, prices), { amountUah: 11.5, unpriced: 2, usesReference: true });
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

test('shows every recipe with an empty pantry and ranks simple home dishes consistently across input order', () => {
  const results = apply().entries;
  assert.equal(results.length, 500);
  assert.deepEqual(results.map(({ recipe }) => recipe.id),
    apply({}, '', 'pantry', unrestricted, [...catalog].reverse()).entries.map(({ recipe }) => recipe.id));
  assert.equal(results[0].recipe.difficulty, 'easy');
  assert.ok(results[0].recipe.vibes.includes('home_classic'));
  assert.ok(results.every(({ pantryStatus }) => pantryStatus === 'empty'));
  assert.equal(apply({ pantryOnly: true }).entries.length, 0);
  assert.equal(apply().entries.length, 500);
});

test('filters and sorts complete purchase quotes separately from per-serving prices', () => {
  const { recipe, estimatedBuyUah, price, unpriced } = item('banana-berry-smoothie');
  assert.equal(unpriced, 0);
  assert.ok(estimatedBuyUah > price.amountUah * recipe.baseServings);
  assert.equal(apply({ maxPurchaseCost: String(estimatedBuyUah - 0.01) }, recipe.english.title).entries.length, 0);
  assert.equal(apply({ maxPurchaseCost: String(estimatedBuyUah) }, recipe.english.title).entries.length, 1);
  for (const [sort, direction] of [['purchase', 1], ['purchase_desc', -1]]) {
    const { entries } = apply({}, '', sort);
    const comparable = entries.filter(({ unpriced }) => unpriced === 0);
    assert.ok(comparable.every((entry, index) => index === 0 || direction * (entry.estimatedBuyUah - comparable[index - 1].estimatedBuyUah) >= 0));
    assert.ok(entries.slice(comparable.length).every(({ unpriced }) => unpriced > 0));
  }
});

test('resetting browse filters keeps saved allergens and drops optional planner preferences', () => {
  const preferences = { selectedAllergens: ['dairy'], selectedDislikes: ['onion'], selectedDiet: 'keto', selectedAppliances: [] };
  const reset = getCatalogRestrictions(preferences, false);
  const results = apply({}, '', 'pantry', reset).entries;
  assert.ok(results.length > 30 && results.length < catalog.length);
  assert.ok(results.every(({ recipe }) => !recipe.allergens.includes('dairy')));
  assert.equal(apply({}, 'Souvlaki', 'pantry', reset).blockedByPreferences, true);
  assert.equal(apply({}, 'Guacamole', 'pantry', reset).entries.length, 1);
});

test('covers the catalog once with bilingual collections and composes them with search and restrictions', () => {
  const members = Object.values(RECIPE_COLLECTION_MEMBERS).flat();
  assert.equal(members.length, PLANNER_RECIPES.length);
  assert.deepEqual(new Set(members), new Set(PLANNER_RECIPES.map(({ id }) => id)));
  for (const group of RECIPE_COLLECTIONS) {
    assert.ok(group.uk && group.en);
    assert.equal(apply({ collection: group.id }).entries.length, RECIPE_COLLECTION_MEMBERS[group.id].length);
  }
  assert.equal(getRecipeCollection('ukrainian-borscht'), 'traditional');
  assert.deepEqual(apply({ collection: 'international', origin: 'GR' }, 'Guacamole').entries, []);
  assert.equal(apply({ collection: 'international' }, 'Guacamole').entries[0].recipe.id, 'guacamole');
  assert.deepEqual(apply({ collection: 'international' }, 'Souvlaki', 'pantry',
    { ...unrestricted, selectedAllergens: ['dairy'] }), { entries: [], blockedByPreferences: true });
  assert.equal(apply({ collection: 'occasion' }, 'Льєжські вафлі').entries[0].recipe.id, 'belgian-waffles');
});

test('uses everyday collections only for the automatic order when the pantry is empty', () => {
  const shortList = apply().entries.slice(0, EMPTY_PANTRY_STARTERS.size);
  assert.ok(shortList.every(({ recipe, collection }) => ['everyday', 'budget', 'traditional'].includes(collection) &&
    EMPTY_PANTRY_STARTERS.has(recipe.id) && recipe.difficulty === 'easy' && recipe.appliances.every((id) => id === 'stove' || id === 'oven')));
  assert.equal(apply({ collection: 'budget' }, 'Soda Bread').entries[0].recipe.id, 'soda-bread');
  const triad = ['miso-soup', 'vegetable-ragout', 'ukrainian-borscht'].map(item);
  assert.equal(apply({}, '', 'pantry', unrestricted, triad).entries[0].recipe.id, 'vegetable-ragout');
  assert.equal(apply({}, '', 'time', unrestricted, triad).entries[0].recipe.id, 'miso-soup');
  const stocked = buildRecipeCatalog(triad.map(({ recipe }) => recipe), { tofu: { quantity: 400, unit: 'g' } }, store);
  assert.equal(apply({}, '', 'pantry', unrestricted, stocked).entries[0].recipe.id, 'miso-soup');
});

test('uses the audited appliance, timing and poultry instructions in both languages', async () => {
  assert.deepEqual(item('tarator').recipe.appliances, []);
  assert.equal(item('tarator').totalMinutes, 80);
  assert.deepEqual(item('belgian-waffles').recipe.appliances, ['waffle_iron']);
  assert.equal(item('causa-limena').totalMinutes, 195);
  assert.equal(item('skyr-with-berries').recipe.waitingTimeMinutes, 1080);
  for (const id of ['buckwheat-meatballs', 'meatball-soup']) {
    const recipe = await loadRecipeDetails(item(id).recipe);
    for (const localized of [recipe, recipe.english]) {
      assert.ok(localized.steps.some(({ instruction }) => instruction.includes('74 °C')));
      assert.ok(localized.steps.every(({ instruction }) => !instruction.includes('71 °C')));
    }
  }
});

test('supports all daily themes without removing the editorial collections', () => {
  const select = (theme, entries = catalog) => apply({ theme }, '', 'pantry', unrestricted, entries).entries;
  assert.equal(select('any').length, 500);
  for (const { id } of RECIPE_THEMES) assert.ok(select(id).length > 0, id);
  assert.ok(select('home').every(({ collection }) => ['everyday', 'budget', 'traditional'].includes(collection)));
  assert.ok(select('today').every(({ recipe, totalMinutes }) => totalMinutes <= 45 && recipe.difficulty === 'easy'));
  assert.deepEqual(select('pantry').map(({ recipe }) => recipe.id), select('any').map(({ recipe }) => recipe.id));
  assert.ok(select('quick').every(({ totalMinutes }) => totalMinutes <= 30));
  assert.equal(select('budget').length, RECIPE_COLLECTION_MEMBERS.budget.length);
  assert.deepEqual(new Set(select('batch').map(({ recipe }) => recipe.id)), BATCH_COOKING_RECIPES);
  assert.ok(select('ukrainian').some(({ recipe }) => recipe.id === 'ukrainian-borscht'));
  assert.ok(select('breakfast').every(({ recipe }) => recipe.meals.includes('breakfast')));
  assert.ok(select('main_meals').every(({ recipe }) => recipe.meals.includes('lunch') || recipe.meals.includes('dinner')));
  assert.ok(select('baking').every(({ recipe }) => ['dessert', 'bread'].includes(recipe.dishType)));
  assert.equal(apply({ theme: 'baking', collection: 'occasion' }, 'apple strudel').entries[0]?.recipe.id, 'apfelstrudel');
  assert.deepEqual(apply({ theme: 'main_meals' }, 'souvlaki', 'pantry',
    { ...unrestricted, selectedAllergens: ['dairy'] }), { entries: [], blockedByPreferences: true });
});

test('finds common names and ingredient combinations regardless of word order and punctuation', () => {
  assert.equal(apply({}, '  КАРТОПЛЯНІ   МЛИНЦІ ').entries[0]?.recipe.id, 'draniki');
  assert.equal(apply({}, 'syrniki').entries[0]?.recipe.id, 'breakfast-syrnyky');
  assert.equal(apply({}, 'мʼясні   кульки, рисом').entries[0]?.recipe.id, 'porcupine-beef-meatballs');
  for (const query of ['помідори, базилік', 'базилік помідори', 'tomatoes & basil']) {
    assert.ok(apply({}, query).entries.some(({ recipe }) => recipe.id === 'tomato-basil-pasta'), query);
  }
  assert.ok(apply({}, 'мерлуза').entries.some(({ recipe }) => recipe.id === 'hake-tomato-carrots'));
  assert.equal(apply({}, 'курка_інгредієнт_якого_немає').entries.length, 0);
});

test('prioritizes complete pantry matches and fewer missing products while keeping partial options', () => {
  const pantry = {
    bananas: { quantity: 2, unit: 'pcs' },
    berries: { quantity: 150, unit: 'g' },
    milk: { quantity: 0.3, unit: 'l' },
    yogurt: { quantity: 80, unit: 'g' },
  };
  const entries = buildRecipeCatalog(PLANNER_RECIPES, pantry, store);
  const full = apply({}, '', 'pantry', unrestricted, entries).entries;
  const available = apply({ theme: 'pantry' }, '', 'pantry', unrestricted, entries).entries;
  assert.equal(full.length, 500);
  assert.ok(full[0].fullyCovered);
  assert.ok(available.length < full.length);
  assert.ok(available.every(({ coverage, fullyCovered }) => coverage > 0 || fullyCovered));
  const partial = available.filter(({ fullyCovered }) => !fullyCovered);
  assert.ok(partial.length > 1);
  assert.ok(partial.every(({ missingIngredients }, index) => !index || missingIngredients >= partial[index - 1].missingIngredients));
  const unmeasured = buildRecipeCatalog(PLANNER_RECIPES, { milk: { quantity: null, unit: null } }, store);
  assert.equal(apply({ theme: 'pantry' }, '', 'pantry', unrestricted, unmeasured).entries.length, 500);
});
