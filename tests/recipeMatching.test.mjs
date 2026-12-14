import { loadRecipeDetails } from '../src/data/loadRecipeDetails.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { compareRecipeMatches, getCompatibleRecipe, getRecipeMatch } from '../src/lib/recipeMatching.ts';

const unrestricted = { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' };
const stock = (quantity, unit = 'g') => ({ quantity, unit });
const ingredient = (pantryId, value, unit = 'g') => ({
  name: pantryId ?? 'Вода',
  pantryId,
  amount: value === null ? null : { value, unit },
});
const recipe = (id, ingredients) => ({
  id, ingredients, baseServings: 4, cookingTimeMinutes: 30,
  english: { ingredients: [] },
});
const findRecipe = (id) => PLANNER_RECIPES.find((entry) => entry.id === id);

test('prioritizes full coverage, then the share of required quantities rather than the ingredient count', () => {
  const pantry = { rice: stock(0.2, 'kg'), carrot: stock(100), salt: stock(10) };
  const largeRecipe = recipe('large', [
    ingredient('rice', 500), ingredient('carrot', 100), ingredient('salt', 10), ingredient('pepper', 10),
  ]);
  const almostCovered = recipe('almost', [ingredient('rice', 201)]);
  const fullyCovered = recipe('covered', [ingredient('rice', 200)]);
  const matches = [largeRecipe, almostCovered, fullyCovered]
    .map((candidate) => getRecipeMatch(candidate, 4, pantry, null))
    .sort(compareRecipeMatches);
  assert.deepEqual(matches.map(({ recipe: { id }, percent, fullyCovered }) => [id, percent, fullyCovered]), [
    ['covered', 100, true], ['almost', 99, false], ['large', 60, false],
  ]);
  assert.equal(getRecipeMatch(largeRecipe, 8, pantry, null).percent, 30);
});

test('does not credit unknown, untracked or incompatible quantities and leaves to-taste needs discretionary', () => {
  const pantry = { rice: stock(null, null), oil: stock(200), salt: stock(1, 'ml') };
  const candidate = recipe('missing', [
    ingredient('rice', 100), ingredient('oil', 200, 'ml'), ingredient(undefined, 500, 'ml'), ingredient('salt', null),
  ]);
  const match = getRecipeMatch(candidate, 4, pantry, null);
  assert.equal(match.percent, 25);
  assert.equal(match.unpriced, 3);
  assert.equal(match.fullyCovered, false);
  assert.equal(getRecipeMatch(candidate, 4, { ...pantry, salt: stock(null, null) }, null).percent, 0);
});

test('ranks comparable recipes by actual pack estimates and does not treat missing prices as free', () => {
  const store = { products: [
    { pantryMatchId: 'rice', unit: '500 г', priceUah: 100 },
    { pantryMatchId: 'carrot', unit: '500 г', priceUah: 60 },
  ] };
  const matches = [
    recipe('higher', [ingredient('rice', 501)]),
    recipe('unknown', [ingredient('stock', 200, 'ml')]),
    recipe('lower', [ingredient('carrot', 500)]),
  ].map((candidate) => getRecipeMatch(candidate, 4, {}, store)).sort(compareRecipeMatches);
  assert.deepEqual(matches.map(({ recipe: { id }, estimatedBuyUah, unpriced }) => [id, estimatedBuyUah, unpriced]), [
    ['lower', 60, 0], ['higher', 200, 0], ['unknown', 0, 1],
  ]);
});

test('applies all strict restrictions independently and requires every appliance of a method', () => {
  const soup = findRecipe('pumpkin-cream-soup');
  const kitchen = { ...unrestricted, selectedAppliances: ['stove', 'blender'] };
  assert.equal(getCompatibleRecipe(soup, kitchen), soup);
  assert.equal(getCompatibleRecipe(soup, { ...kitchen, selectedAllergens: ['dairy'] }), null);
  assert.equal(getCompatibleRecipe(soup, { ...kitchen, selectedDiet: 'vegan' }), null);
  assert.equal(getCompatibleRecipe(soup, { ...kitchen, selectedDislikes: ['onion'] }), null);
  assert.equal(getCompatibleRecipe(soup, { ...kitchen, selectedAppliances: ['stove'] }), null);
  assert.equal(getCompatibleRecipe(soup, { ...kitchen, selectedAppliances: ['blender'] }), null);
  assert.equal(getCompatibleRecipe(findRecipe('guacamole'), { ...kitchen, selectedAppliances: [] }).id, 'guacamole');
  assert.equal(getCompatibleRecipe(findRecipe('breakfast-syrnyky'), { ...kitchen, selectedAppliances: ['airfryer'] }), null);
  assert.equal(getCompatibleRecipe(findRecipe('chapli-kebab'), { ...kitchen, selectedAllergens: ['dairy'] }), null);
  assert.equal(getCompatibleRecipe(findRecipe('patatas-bravas'), { ...kitchen, selectedDiet: 'vegetarian' }), null);
});

test('selects documented oven instructions in both languages and rejects incomplete alternatives', async () => {
  const source = await loadRecipeDetails(findRecipe('souvlaki'));
  const oven = { ...unrestricted, selectedAppliances: ['oven'] };
  const result = getCompatibleRecipe(source, oven);
  assert.match(result.steps[3].instruction, /12–16 хв на верхній третині духовки/u);
  assert.match(result.english.steps[3].instruction, /upper third rack for 12–16 minutes/u);
  assert.equal(result.steps[0], source.steps[0]);
  assert.equal(result.ingredients, source.ingredients);
  assert.equal(getCompatibleRecipe(source, { ...oven, selectedAllergens: ['dairy'] }), null);
  assert.equal(getCompatibleRecipe(source, { ...oven, selectedAppliances: ['stove', 'oven'] }), source);
  const [validMethod] = source.alternatives;
  for (const steps of [[], [{ stepNumber: '04', uk: 'У духовці', en: ' ' }], [{ stepNumber: '99', uk: 'У духовці', en: 'In the oven' }]]) {
    assert.equal(getCompatibleRecipe({ ...source, alternatives: [{ ...validMethod, steps }] }, oven), null);
  }
});

test('scores all 508 catalog recipes and resolves every published alternative', () => {
  assert.equal(PLANNER_RECIPES.length, 508);
  for (const entry of PLANNER_RECIPES) {
    assert.equal(getCompatibleRecipe(entry, { ...unrestricted, selectedAppliances: entry.appliances }), entry);
    assert.equal(getRecipeMatch(entry, entry.baseServings, {}, null).percent, 0);
    for (const alternative of entry.alternatives ?? []) {
      assert.deepEqual(
        getCompatibleRecipe(entry, { ...unrestricted, selectedAppliances: alternative.appliances }).methodLabel,
        alternative.label,
      );
    }
  }
});

test('distinguishes empty, sufficient, partial, unknown and absent pantry stock', () => {
  const sample = recipe('stock-test', [ingredient('rice', 200), ingredient('carrot', 100)]);
  const states = [
    [{}, 'empty', 0, 0, 2],
    [{ rice: stock(200), carrot: stock(100) }, 'full', 100, 0, 0],
    [{ rice: stock(100), carrot: stock(null, null) }, 'partial', 25, 1, 2],
    [{ rice: stock(null, null) }, 'unknown', 0, 1, 2],
    [{ salt: stock(5) }, 'missing', 0, 0, 2],
  ];
  for (const [pantry, status, percent, unknown, missing] of states) {
    const match = getRecipeMatch(sample, 4, pantry, null);
    assert.deepEqual([match.pantryStatus, match.percent, match.unknownQuantities, match.missingIngredients], [status, percent, unknown, missing]);
  }
});

test('quotes existing published portion weights and to-taste packs without generating recipe quantities', () => {
  const store = { products: [
    { pantryMatchId: 'garlic', unit: '100 г', priceUah: 20 },
    { pantryMatchId: 'salt', unit: '500 г', priceUah: 10 },
  ] };
  const sample = recipe('buy-garlic', [ingredient('garlic', 2, 'clove'), ingredient('salt', null)]);
  const match = getRecipeMatch(sample, 4, {}, store);
  assert.equal(match.estimatedBuyUah, 30);
  assert.equal(match.unpriced, 0);
  assert.equal(sample.ingredients[1].amount, null);
});
