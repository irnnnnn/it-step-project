import assert from 'node:assert/strict';
import test from 'node:test';
import { loadRecipeDetails } from '../src/data/loadRecipeDetails.ts';
import { getIngredient } from '../src/data/ingredients.ts';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { ingredientSubstitutionRules, refusedSubstitutions } from '../src/data/ingredientSubstitutionRules.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { previewConsumption, reverseLotConsumption } from '../src/lib/inventoryTransactions.ts';
import { getMenuRecipeSelections } from '../src/lib/mealPlan.ts';
import { restorePlanner } from '../src/lib/plannerStorage.ts';
import { scaleIngredientAmount } from '../src/lib/recipePortions.ts';
import { estimateRecipeServingCost, getRecipePriceIndex } from '../src/lib/recipeServingCost.ts';
import { applyRecipeSubstitutions, getSubstituteAmount, getSubstitutionRules, isSubstitutionCompatible,
  restoreSubstitutionChoices } from '../src/lib/recipeSubstitutions.ts';
import { getSubstituteAvailability, sameDishAmounts } from '../src/lib/substitutionAvailability.ts';
import { encodeRecords, projectSnapshots, rawSnapshot } from '../src/lib/firebase/syncRecords.ts';

const detailed = await Promise.all(PLANNER_RECIPES.map(loadRecipeDetails));
const catalog = new Map(detailed.map((recipe) => [recipe.id, recipe]));
const allowed = { selectedDiet: 'no_limits', selectedDislikes: [], selectedAllergens: [] };
const week = '2026-12-14';
const today = '2026-12-14';
const rule = (id) => ingredientSubstitutionRules.find((item) => item.id === id);
const indexOf = (recipe, ruleId) => recipe.ingredients.findIndex((_, index) => getSubstitutionRules(recipe, index).some(({ id }) => id === ruleId));
const lot = (id, ingredientId, quantity, unit, expiresOn = null, overrides = {}) => ({
  id, ingredientId, name: null, stock: { quantity, unit }, acquiredOn: null, expiresOn,
  openedOn: null, createdAt: null, updatedAt: null, note: null, ...overrides,
});
const lots = (...items) => Object.fromEntries(items.map((item) => [item.id, item]));
const uses = (recipe, servings) => recipe.ingredients.map(({ pantryId, amount }) => ({
  pantryId, amount: scaleIngredientAmount(amount, recipe.baseServings, servings),
}));

test('the rule base is structured, sourced, one-way and keeps allergen data consistent with the catalog', () => {
  const categories = new Set(ingredientSubstitutionRules.map(({ category }) => category));
  for (const category of ['dairy', 'meat', 'vegetables', 'grains', 'pasta', 'flour', 'fats', 'spices', 'sauces', 'baking']) {
    assert.ok(categories.has(category), category);
  }
  const ids = new Set();
  for (const item of ingredientSubstitutionRules) {
    assert.ok(!ids.has(item.id), item.id);
    ids.add(item.id);
    assert.notEqual(item.from, item.to);
    assert.ok(item.ratio > 0 && item.ratio <= 1, item.id);
    assert.ok(item.source.startsWith('https://'), item.id);
    for (const text of [item.context, item.notFor, item.name, item.instructions, item.effect]) assert.ok(text.uk && text.en, item.id);
    assert.equal(new Set(item.recipeIds).size, item.recipeIds.length, item.id);
    for (const allergen of getIngredient(item.to)?.allergens ?? []) assert.ok(item.allergens.includes(allergen), `${item.id} ${allergen}`);
    if (item.allergens.includes('dairy')) assert.ok(item.excludedDiets.includes('vegan'), item.id);
  }
  // A rule from A to B never creates the reverse rule implicitly.
  const pairs = new Set(ingredientSubstitutionRules.map(({ from, to }) => `${from}>${to}`));
  for (const [from, to] of [['beef_mince', 'pork_mince'], ['onion', 'leek'], ['corn_starch', 'flour'], ['yogurt', 'sour_cream'],
    ['lactose_free_milk', 'milk'], ['ghee', 'butter'], ['long_grain_rice', 'rice'], ['turkey', 'chicken_fillet']]) {
    assert.equal(pairs.has(`${from}>${to}`), false, `${from}>${to}`);
  }
  assert.ok(ingredientSubstitutionRules.length >= 17);
});

test('scenario 1 and 2: a missing product is replaced by stock at home, and a short lot is reported as partial', () => {
  const recipe = catalog.get('ukrainian-borscht');
  const index = indexOf(recipe, 'lactose-free-sour-cream');
  const amount = getSubstituteAmount(recipe.ingredients[index].amount, rule('lactose-free-sour-cream'));
  const enough = getSubstituteAvailability({ ingredientId: 'lactose_free_sour_cream', amount, on: today,
    lots: lots(lot('sc', 'lactose_free_sour_cream', 300, 'g', '2026-12-20')) });
  assert.equal(enough.kind, 'enough');
  const variant = applyRecipeSubstitutions(recipe, { [index]: 'lactose-free-sour-cream' }, allowed);
  const groceries = calculateGroceries([{ recipe: variant, servings: recipe.baseServings }], { lactose_free_sour_cream: { quantity: 300, unit: 'g' } }, SUPERMARKETS[0]);
  assert.equal(groceries.needs.some(({ pantryId }) => pantryId === 'sour_cream'), false);
  assert.equal(groceries.needs.find(({ pantryId }) => pantryId === 'lactose_free_sour_cream').shortage.value, 0);

  const partial = getSubstituteAvailability({ ingredientId: 'lactose_free_sour_cream', amount, on: today,
    lots: lots(lot('sc', 'lactose_free_sour_cream', 40, 'g', '2026-12-20')) });
  assert.equal(partial.kind, 'partial');
  assert.deepEqual(partial.free, { value: 40, unit: 'g' });
});

test('scenario 3: expired lots and lots that expire before the planned day are never counted', () => {
  const amount = { value: 200, unit: 'ml' };
  const expired = getSubstituteAvailability({ ingredientId: 'lactose_free_milk', amount, on: today,
    lots: lots(lot('old', 'lactose_free_milk', 1, 'l', '2026-12-10')) });
  assert.equal(expired.kind, 'missing');
  assert.equal(expired.expiredExcluded, true);
  const soon = lots(lot('soon', 'lactose_free_milk', 1, 'l', '2026-12-15'));
  assert.equal(getSubstituteAvailability({ ingredientId: 'lactose_free_milk', amount, on: today, lots: soon }).kind, 'enough');
  const later = getSubstituteAvailability({ ingredientId: 'lactose_free_milk', amount, on: '2026-12-18', lots: soon });
  assert.equal(later.kind, 'missing');
  assert.equal(later.expiredExcluded, true);
  const notBought = lots(lot('future', 'lactose_free_milk', 1, 'l', null, { acquiredOn: '2026-12-16' }));
  assert.equal(getSubstituteAvailability({ ingredientId: 'lactose_free_milk', amount, on: today, lots: notBought }).kind, 'missing');
});

test('scenario 4: spoon measures and grams are never converted into each other', () => {
  const recipe = catalog.get('koettbullar');
  const index = indexOf(recipe, 'cornstarch-for-sauce-flour');
  assert.equal(recipe.ingredients[index].amount.unit, 'tbsp');
  const amount = getSubstituteAmount(recipe.ingredients[index].amount, rule('cornstarch-for-sauce-flour'));
  assert.deepEqual(amount, { value: 1, unit: 'tbsp' });
  const result = getSubstituteAvailability({ ingredientId: 'corn_starch', amount, on: today, lots: lots(lot('cs', 'corn_starch', 400, 'g')) });
  assert.equal(result.kind, 'incompatible');
  assert.equal(getSubstituteAvailability({ ingredientId: 'corn_starch', amount, on: today, lots: null, fallback: { quantity: 400, unit: 'g' } }).kind, 'incompatible');
  for (const item of ingredientSubstitutionRules) {
    const kinds = new Set(item.units.map((unit) => unit === 'g' ? 'mass' : unit === 'piece' ? 'count' : 'volume'));
    if (item.id !== 'cornstarch-for-sauce-flour') assert.equal(kinds.size, 1, item.id);
  }
});

test('scenario 5 and 6: servings scale the substitute, and restoring the original returns the catalog recipe', () => {
  const source = catalog.get('herb-chicken-veggies');
  const index = indexOf(source, 'turkey-breast-for-chicken');
  const variant = applyRecipeSubstitutions(source, { [index]: 'turkey-breast-for-chicken' }, allowed);
  const doubled = calculateGroceries([{ recipe: variant, servings: source.baseServings * 2 }], {}, SUPERMARKETS[0]);
  const turkey = doubled.needs.find(({ pantryId }) => pantryId === 'turkey');
  assert.equal(turkey.required.value, source.ingredients[index].amount.value * 2);
  assert.equal(doubled.needs.some(({ pantryId }) => pantryId === 'chicken_fillet'), false);
  assert.equal(applyRecipeSubstitutions(variant, {}, allowed), source);
  assert.equal(applyRecipeSubstitutions(variant, undefined, allowed), source);
});

test('scenario 7: allergies, diets and excluded foods block substitutes, and lactose-free milk is not dairy-safe', () => {
  const recipe = catalog.get('oatmeal-banana-berries');
  const milk = rule('lactose-free-milk');
  assert.equal(isSubstitutionCompatible(recipe, milk, allowed), true);
  assert.equal(isSubstitutionCompatible(recipe, milk, { ...allowed, selectedAllergens: ['dairy'] }), false);
  const index = indexOf(recipe, 'lactose-free-milk');
  assert.equal(applyRecipeSubstitutions(recipe, { [index]: milk.id }, { ...allowed, selectedAllergens: ['dairy'] }), recipe);
  assert.equal(isSubstitutionCompatible(recipe, milk, { ...allowed, avoidedIngredients: ['lactose_free_milk'] }), false);
  const salmon = catalog.get('dill-mustard-crusted-salmon');
  assert.equal(isSubstitutionCompatible(salmon, rule('dijon-mustard'), { ...allowed, selectedAllergens: ['mustard'] }), false);
  const chicken = catalog.get('herb-chicken-veggies');
  assert.equal(isSubstitutionCompatible(chicken, rule('turkey-breast-for-chicken'), { ...allowed, selectedDiet: 'vegetarian' }), false);
  const leekSoup = catalog.get('creamy-leek-potato-soup');
  assert.equal(isSubstitutionCompatible(leekSoup, rule('onion-for-leek'), { ...allowed, selectedDislikes: ['onion'] }), false);
});

test('scenario 8: substitutions are offered only in the culinary role they were checked for', () => {
  const offered = (recipeId, ruleId) => {
    const recipe = catalog.get(recipeId);
    return recipe.ingredients.some((_, index) => getSubstitutionRules(recipe, index).some(({ id }) => id === ruleId));
  };
  // Yogurt curdles in hot sauces, ghee lacks the water shortcrust needs, starch weakens in acidic soup, and pudding needs sticky rice.
  assert.equal(offered('pasta-creamy-chicken', 'plain-greek-yogurt'), false);
  assert.equal(offered('quiche-lorraine', 'ghee-for-frying-butter'), false);
  assert.equal(offered('pasta-brown-butter-mushrooms', 'ghee-for-frying-butter'), false);
  assert.equal(offered('harira', 'cornstarch-for-sauce-flour'), false);
  assert.equal(offered('risalamande', 'long-grain-rice'), false);
  assert.equal(offered('skyr-with-berries', 'lactose-free-milk'), false);
  assert.equal(offered('pork-patties-apple-slaw', 'panko-coating'), false);
  assert.equal(offered('pan-fried-breaded-cod', 'panko-coating'), true);
  for (const refusal of refusedSubstitutions) {
    const matching = ingredientSubstitutionRules.filter(({ from, to }) => from === refusal.from && (!refusal.to || to === refusal.to));
    for (const recipeId of refusal.recipeIds) {
      assert.ok(catalog.has(recipeId), recipeId);
      for (const item of matching) assert.equal(item.recipeIds.includes(recipeId), false, `${item.id} in ${recipeId}`);
    }
    if (refusal.to === 'lactose_free_milk') for (const item of matching) assert.ok(item.allergens.includes('dairy'));
    else if (refusal.to && !refusal.recipeIds.length) assert.equal(matching.length, 0, `${refusal.from}>${refusal.to}`);
  }
  assert.equal(ingredientSubstitutionRules.some(({ from }) => from === 'eggs'), false);
});

test('scenario 9: cost, method steps and shopping follow the confirmed variant', () => {
  const source = catalog.get('milk-poached-chicken-leek');
  const index = indexOf(source, 'cornstarch-for-sauce-flour');
  const variant = applyRecipeSubstitutions(source, { [index]: 'cornstarch-for-sauce-flour' }, allowed);
  assert.equal(variant.ingredients[index].amount.value, source.ingredients[index].amount.value / 2);
  assert.ok(variant.steps.some(({ instruction }) => instruction.includes('крохмаль')));
  assert.ok(variant.english.steps.some(({ instruction }) => instruction.includes('cornstarch')));
  assert.equal(variant.steps.some(({ instruction }) => instruction.includes('Присипте борошном')), false);
  assert.equal(variant.ingredientVariant.nutrition, 'partial');
  const prices = getRecipePriceIndex(SUPERMARKETS[0]);
  assert.notEqual(estimateRecipeServingCost(variant, prices).amountUah, estimateRecipeServingCost(source, prices).amountUah);
  const groceries = calculateGroceries([{ recipe: variant, servings: source.baseServings }], {}, SUPERMARKETS[0]);
  assert.equal(groceries.needs.some(({ pantryId }) => pantryId === 'flour'), false);
  assert.ok(groceries.needs.some(({ pantryId }) => pantryId === 'corn_starch'));
});

test('scenario 10 and 14: each meal keeps its own variant after a reload, and invalid saved choices are dropped', () => {
  const source = catalog.get('herb-chicken-veggies');
  const index = indexOf(source, 'turkey-breast-for-chicken');
  const entries = [
    { id: 'a', recipeId: source.id, day: 'mon', meal: 'dinner', servings: 2, source: 'manual', pinned: true, substitutions: { [index]: 'turkey-breast-for-chicken' } },
    { id: 'b', recipeId: source.id, day: 'wed', meal: 'dinner', servings: 2, source: 'manual', pinned: true, substitutions: {} },
  ];
  const saved = JSON.parse(JSON.stringify({ menuWeek: week, legacyMenuWeek: week, menuEntries: entries }));
  const restored = restorePlanner(saved, 4, week);
  assert.deepEqual(restored.menuEntries.map(({ substitutions }) => substitutions), [{ [index]: 'turkey-breast-for-chicken' }, {}]);
  const selections = getMenuRecipeSelections(restored.menuEntries, catalog, allowed);
  assert.equal(selections[0].recipe.ingredients[index].pantryId, 'turkey');
  assert.equal(selections[1].recipe.ingredients[index].pantryId, 'chicken_fillet');
  assert.deepEqual(restoreSubstitutionChoices(source.id, { [index]: 'turkey-breast-for-chicken', 1: 'lactose-free-milk', x: 'turkey-breast-for-chicken' }),
    { [index]: 'turkey-breast-for-chicken' });
  // A saved choice that points at another ingredient line is ignored instead of replacing it.
  assert.equal(applyRecipeSubstitutions(source, { [index + 1]: 'turkey-breast-for-chicken' }, allowed), source);
});

test('scenario 11 and 12: cooking deducts the substitute lot and undo restores it exactly', () => {
  const source = catalog.get('oatmeal-banana-berries');
  const index = indexOf(source, 'lactose-free-milk');
  const variant = applyRecipeSubstitutions(source, { [index]: 'lactose-free-milk' }, allowed);
  const pantryLots = lots(lot('milk', 'milk', 1, 'l', '2026-12-20'), lot('lf-old', 'lactose_free_milk', 200, 'ml', '2026-12-15'),
    lot('lf-new', 'lactose_free_milk', 1, 'l', '2026-12-25'), lot('lf-expired', 'lactose_free_milk', 1, 'l', '2026-12-01'));
  const preview = previewConsumption({}, uses(variant, source.baseServings), { details: {}, today, lots: pantryLots });
  const used = preview.deductions.filter(({ pantryId }) => pantryId === 'lactose_free_milk');
  assert.deepEqual(used.map(({ lotId }) => lotId), ['lf-old', 'lf-new']);
  assert.equal(used.reduce((sum, { value }) => sum + value, 0), source.ingredients[index].amount.value);
  assert.equal(preview.deductions.some(({ pantryId }) => pantryId === 'milk'), false);
  assert.equal(preview.pantryLots['lf-expired'].stock.quantity, 1);
  const undone = reverseLotConsumption(preview.pantryLots, preview.deductions);
  assert.deepEqual(undone, pantryLots);
  // A second undo with the same deductions is refused instead of adding stock twice.
  assert.equal(reverseLotConsumption(undone, preview.deductions), null);
});

test('scenario 13: per-meal and cooked substitutions survive a sync round trip to another device', async () => {
  const source = catalog.get('herb-chicken-veggies');
  const index = indexOf(source, 'turkey-breast-for-chicken');
  const entry = { id: 'entry-1', recipeId: source.id, day: 'mon', meal: 'dinner', servings: 2, source: 'manual', pinned: true,
    substitutions: { [index]: 'turkey-breast-for-chicken' } };
  const cart = { cookingHistory: [{ id: 'done-1', recipeId: source.id, servings: 2, cookedAt: '2026-12-14T11:00:00.000Z', note: '', rating: null,
    reversed: false, menuWeek: week, menuEntryId: entry.id, menuSubstitutions: { [index]: 'turkey-breast-for-chicken' },
    deductions: [{ pantryId: 'turkey', value: 300, unit: 'g', stockUnit: 'g' }] }] };
  const { records } = await encodeRecords({
    'smakota-cart': rawSnapshot(cart, 5),
    'smakota-planner': rawSnapshot({ menuWeek: week, legacyMenuWeek: week, menuEntries: [entry] }, 4),
  }, week, []);
  const projected = projectSnapshots(records, {});
  assert.deepEqual(JSON.parse(projected['smakota-planner']).data.menuEntries[0].substitutions, entry.substitutions);
  assert.deepEqual(JSON.parse(projected['smakota-cart']).data.cookingHistory[0].menuSubstitutions, entry.substitutions);
});

test('scenario 15: applying every rule never changes the catalog recipe', () => {
  for (const item of ingredientSubstitutionRules) {
    for (const recipeId of item.recipeIds) {
      const source = catalog.get(recipeId);
      const before = JSON.stringify(source);
      const index = indexOf(source, item.id);
      const variant = applyRecipeSubstitutions(source, { [index]: item.id }, allowed);
      assert.notEqual(variant, source);
      assert.equal(JSON.stringify(source), before, `${item.id} ${recipeId}`);
      if (item.patches?.[recipeId]) {
        assert.ok(variant.steps.some((step, position) => step.instruction !== source.steps[position].instruction), `${item.id} ${recipeId} uk`);
        assert.ok(variant.english.steps.some((step, position) => step.instruction !== source.english.steps[position].instruction), `${item.id} ${recipeId} en`);
      }
    }
  }
});

test('scenario 16: stock promised to other planned dishes or other lines of the same dish is not offered twice', () => {
  const ragout = catalog.get('vegetable-ragout');
  const planned = [{ recipe: applyRecipeSubstitutions(ragout, { 5: 'canned-tomatoes' }, allowed), servings: ragout.baseServings, day: 'mon' }];
  const need = planned[0].recipe.ingredients[5].amount.value;
  const stock = lots(lot('tin', 'tinned_tomatoes', need + 100, 'g', '2026-12-30'));
  const amount = { value: 300, unit: 'g' };
  const shared = getSubstituteAvailability({ ingredientId: 'tinned_tomatoes', amount, on: '2026-12-16', lots: stock, planned, menuWeek: week });
  assert.equal(shared.kind, 'partial');
  assert.deepEqual(shared.free, { value: 100, unit: 'g' });
  assert.deepEqual(shared.reserved, { value: need, unit: 'g' });
  assert.equal(getSubstituteAvailability({ ingredientId: 'tinned_tomatoes', amount, on: '2026-12-16', lots: stock }).kind, 'enough');
  const fallback = getSubstituteAvailability({ ingredientId: 'tinned_tomatoes', amount: { value: need, unit: 'g' }, on: today, lots: null,
    fallback: { quantity: need, unit: 'g' }, planned, menuWeek: week });
  assert.equal(fallback.kind, 'reserved');

  // Köttbullar already uses minced beef, so swapping the pork leaves only what the beef line does not need.
  const meatballs = catalog.get('koettbullar');
  const index = indexOf(meatballs, 'beef-mince-for-pork-mince');
  const swap = getSubstituteAmount(meatballs.ingredients[index].amount, rule('beef-mince-for-pork-mince'));
  const own = sameDishAmounts(meatballs, index, 'beef_mince', meatballs.baseServings);
  assert.equal(own.length, 1);
  const result = getSubstituteAvailability({ ingredientId: 'beef_mince', amount: swap, on: today, sameDish: own,
    lots: lots(lot('beef', 'beef_mince', own[0].value, 'g', '2026-12-15')) });
  assert.equal(result.kind, 'reserved');
});
