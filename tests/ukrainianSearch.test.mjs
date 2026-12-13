import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { buildRecipeCatalog, DEFAULT_RECIPE_FILTERS, filterRecipeCatalog } from '../src/lib/recipeCatalog.ts';
import { getRecipeSearchIndex, prepareRecipeQuery, rankRecipeSearch } from '../src/lib/recipeSearch.ts';
import { searchPantryItems } from '../src/lib/pantryCatalog.ts';

const search = (text) => PLANNER_RECIPES.flatMap((recipe) => {
  const tier = rankRecipeSearch(getRecipeSearchIndex(recipe), prepareRecipeQuery(text));
  return tier === null ? [] : [{ recipe, tier }];
}).sort((a, b) => a.tier - b.tier);
const uses = (recipe, ids) => ids.some((id) => recipe.pantryIds.includes(id));
const products = (text) => searchPantryItems(text).map(({ id }) => id);

test('every inflected form of a product finds the same recipes, and only relevant ones', () => {
  const potato = search('картопля').map(({ recipe }) => recipe.id);
  assert.ok(potato.length > 30);
  for (const form of ['картоплі', 'картоплю', 'картоплею', 'potato', 'potatoes']) {
    assert.deepEqual(search(form).map(({ recipe }) => recipe.id).sort(), [...potato].sort(), form);
  }
  // Before: «картоплю» found nothing. Every hit is about potatoes (as an ingredient or in the text).
  for (const { recipe, tier } of search('картоплю')) {
    assert.ok(tier <= 4 && (uses(recipe, ['potato']) || /картопл|potato/iu.test(recipe.title + recipe.english.title + recipe.shortDescription + recipe.english.shortDescription)), recipe.id);
  }
  for (const [text, ids] of [['гречкою', ['buckwheat']], ['буряком', ['beetroot']], ['кабачками', ['zucchini']], ['курячим філе', ['chicken_fillet']],
    ['твердим сиром', ['hard_cheese']], ['вершковим маслом', ['butter']]]) {
    const found = search(text);
    assert.ok(found.length > 0, text);
    assert.ok(found.filter(({ tier }) => tier === 3).every(({ recipe }) => uses(recipe, ids)), text);
  }
});

test('ranking puts an exact title first, then titles, then ingredients, then text and typos', () => {
  const exact = search('Деруни зі сметаною');
  assert.equal(exact[0].tier, 1);
  assert.equal(exact[0].recipe.title, 'Деруни зі сметаною');
  const buckwheat = search('гречкою');
  const firstIngredientOnly = buckwheat.findIndex(({ tier }) => tier === 3);
  assert.ok(buckwheat.slice(0, firstIngredientOnly).every(({ recipe }) => /греч|buckwheat/iu.test(recipe.title + recipe.english.title)));
  const typo = search('картопла');
  assert.ok(typo.length > 0 && typo.every(({ tier }) => tier === 5));
  assert.deepEqual(search('ґрфлврп'), []);
  // Words that only look like products by substring are not matched.
  assert.ok(search('грибів').every(({ recipe }) => !/риба|fish/iu.test(recipe.title) || uses(recipe, ['mushrooms', 'porcini', 'shiitake', 'wild_mushrooms', 'oyster_mushrooms', 'portobello', 'dried_shiitake'])));
});

test('catalog search keeps sorting, filters and restrictions and works in English', () => {
  const catalog = buildRecipeCatalog(PLANNER_RECIPES, {}, SUPERMARKETS[0]);
  const { entries } = filterRecipeCatalog(catalog, DEFAULT_RECIPE_FILTERS, 'картоплю', 'pantry');
  assert.ok(entries.length > 30);
  const tiers = entries.map(({ recipe }) => rankRecipeSearch(getRecipeSearchIndex(recipe), prepareRecipeQuery('картоплю')));
  assert.deepEqual(tiers, [...tiers].sort((a, b) => a - b));
  const timed = filterRecipeCatalog(catalog, DEFAULT_RECIPE_FILTERS, 'картоплю', 'time').entries;
  assert.equal(timed.length, entries.length);
  assert.deepEqual(timed.map(({ totalMinutes }) => totalMinutes), timed.map(({ totalMinutes }) => totalMinutes).sort((a, b) => a - b));
  const vegan = filterRecipeCatalog(catalog, { ...DEFAULT_RECIPE_FILTERS, diet: 'vegan' }, 'картоплю', 'pantry').entries;
  assert.ok(vegan.length > 0 && vegan.length < entries.length && vegan.every(({ recipe }) => recipe.diets.includes('vegan')));
  const noDairy = filterRecipeCatalog(catalog, DEFAULT_RECIPE_FILTERS, 'сиром', 'pantry',
    { selectedAllergens: ['dairy'], selectedDislikes: [], selectedDiet: 'no_limits' }).entries;
  assert.ok(noDairy.every(({ recipe }) => !recipe.allergens.includes('dairy')));
  const english = filterRecipeCatalog(catalog, DEFAULT_RECIPE_FILTERS, 'chicken potatoes', 'pantry').entries;
  assert.ok(english.length > 0 && english.every(({ recipe }) => uses(recipe, ['potato']) || /potato/iu.test(recipe.english.title)));
  assert.ok(filterRecipeCatalog(catalog, DEFAULT_RECIPE_FILTERS, 'borscht', 'pantry').entries.length >= 3);
});

test('product search understands forms and synonyms without substring noise', () => {
  assert.equal(products('картоплю')[0], 'potato');
  assert.equal(products('буряком')[0], 'beetroot');
  assert.deepEqual(products('яєць').slice(0, 1), ['eggs']);
  assert.ok(products('грибів').includes('mushrooms'));
  const cheese = products('сиром');
  assert.ok(cheese.includes('hard_cheese') && cheese.includes('cottage_cheese'));
  assert.ok(!cheese.includes('sugar_syrup') && !cheese.includes('maple_syrup'));
  assert.equal(products('масло')[0], 'butter');
  assert.ok(!products('масло').some((id) => id.endsWith('_oil') || id === 'oil'));
  assert.equal(products('курячих стегон')[0], 'chicken_thigh');
  assert.equal(products('Potatoes')[0], 'potato');
});
