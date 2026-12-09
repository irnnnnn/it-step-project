import assert from 'node:assert/strict';
import test from 'node:test';
import { ACCOUNT_DEFAULTS as defaults } from '../src/lib/accountDefaults.ts';
import { buildRecipeCatalog, DEFAULT_RECIPE_FILTERS, filterRecipeCatalog } from '../src/lib/recipeCatalog.ts';
import { createRecommendationModel, groupRecommendations, nutritionEvidence } from '../src/lib/recommendations.ts';
import { createMenuBudgetEvaluator } from '../src/lib/menuBudget.ts';
import { fillEmptyMenuSlots } from '../src/lib/mealPlan.ts';

const unrestricted = { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' };
const today = '2026-12-09';
const names = { potato: ['Картопля', 'Potato'], carrots: ['Морква', 'Carrot'], milk: ['Молоко', 'Milk'], flour: ['Борошно', 'Flour'] };
const recipe = (id, ids, fields = {}) => {
  const ingredients = ids.map((ingredientId) => ({
    ingredientId, name: names[ingredientId]?.[0] ?? ingredientId,
    amount: { value: 200, unit: ingredientId === 'milk' ? 'ml' : 'g' },
  }));
  return {
    id, title: id, shortDescription: '', baseServings: 2, cookingTimeMinutes: 20, dishType: 'main',
    difficulty: 'easy', category: 'dinner', origin: 'UA', appliances: ['stove'], diets: ['balanced'],
    vibes: [], dislikableIngredients: [], allergens: [], meals: ['dinner'],
    ingredients, pantryIds: ids, english: { title: id, shortDescription: '', ingredients: ingredients.map((line) =>
      ({ ...line, name: names[line.ingredientId]?.[1] ?? line.ingredientId })) },
    nutrition: { kcal: 500, proteinG: 30, fatG: 12, carbsG: 60 }, ...fields,
  };
};
const options = (patch = {}) => ({
  pantry: {}, details: {}, store: { id: 'atb', products: [
    { pantryMatchId: 'potato', id: 'p', unit: '1 кг', priceUah: 25, priceSource: { checkedOn: today } },
    { pantryMatchId: 'milk', id: 'm', unit: '1 л', priceUah: 48 },
  ] },
  today, food: defaults.foodPreferences, goals: defaults.nutritionGoals, preferences: defaults.recommendationPreferences,
  history: [], favoriteIds: [], recipes: new Map(), restrictions: unrestricted, mealsPerDay: null, weeklyBudget: null, ...patch,
});
const quantity = (value, unit = 'g') => ({ quantity: value, unit });
const dated = (ingredientId, expiresOn, openedOn = null) => ({
  ingredientId, expiresOn, openedOn, name: null, stock: quantity(null, null),
});

test('counts measured quantities at household servings and ignores expired stock', () => {
  const dish = recipe('potato-milk', ['potato', 'milk']);
  const model = createRecommendationModel(options({
    servings: 4, pantry: { potato: quantity(0.6, 'kg'), milk: quantity(1, 'l') },
    details: { potato: dated('potato', '2026-12-10', '2026-12-06'), milk: dated('milk', '2026-12-08') },
  }));
  const evaluation = model.evaluate(dish);
  assert.equal(evaluation.servings, 4);
  assert.equal(evaluation.matched.missingIngredients, 1);
  assert.equal(model.pantry.milk, undefined);
  assert.deepEqual(evaluation.usesExpiring.map(({ id, opened, used, remaining }) => ({ id, opened, used, remaining })),
    [{ id: 'potato', opened: true, used: { value: 400, unit: 'g' }, remaining: 200 }]);
  assert.equal(evaluation.checkout.estimated, true);
  assert.equal(evaluation.checkout.amount, 48);
});

test('never counts unknown amounts or a date opened as readiness or expiry evidence', () => {
  const dish = recipe('potato', ['potato']);
  for (const [stock, dates] of [
    [quantity(null, null), dated('potato', '2026-12-09')],
    [quantity(100, 'ml'), dated('potato', '2026-12-09')],
    [quantity(100), dated('potato', null, '2026-12-01')],
  ]) {
    const result = createRecommendationModel(options({ pantry: { potato: stock }, details: { potato: dates } })).evaluate(dish);
    assert.equal(result.matched.fullyCovered, false);
    assert.equal(result.usesExpiring.length, 0);
  }
});

test('keeps allergies, avoided ingredients, diets, appliances and explicit limits ahead of favorites', () => {
  const dish = recipe('milk-potato', ['milk', 'potato']);
  const preferences = { ...defaults.recommendationPreferences, dishTypes: ['main'] };
  for (const restrictions of [
    { selectedAllergens: ['dairy'] }, { avoidedIngredients: ['potato'] }, { accountDiet: 'vegan' }, { selectedAppliances: [] },
  ]) assert.equal(createRecommendationModel(options({ restrictions: { ...unrestricted, ...restrictions },
    preferences, favoriteIds: [dish.id] })).evaluate(dish), null);
  const slow = { ...dish, waitingTimeMinutes: 50 };
  const limited = createRecommendationModel(options({ food: { ...defaults.foodPreferences, maxMinutes: 30 } }));
  assert.equal(limited.evaluate(slow), null);
});

test('prices whole compatible packs, distinguishes estimates and never labels unknown costs as affordable', () => {
  const model = createRecommendationModel(options({ preferences: { ...defaults.recommendationPreferences, dishBudget: 30 } }));
  const cheap = model.evaluate(recipe('potato', ['potato']));
  assert.deepEqual(cheap.checkout, { amount: 25, estimated: false });
  assert.equal(cheap.affordable, true);
  const estimate = model.evaluate(recipe('milk', ['milk']));
  assert.deepEqual(estimate.checkout, { amount: 48, estimated: true });
  assert.equal(estimate.affordable, false);
  const unknown = model.evaluate(recipe('flour', ['flour']));
  assert.equal(unknown.checkout, null);
  assert.equal(unknown.affordable, false);
});

test('uses completed cooking and ratings, ignores reversed events, and resets only learned signals', () => {
  const dish = recipe('known', ['potato']);
  const history = [
    { recipeId: dish.id, cookedAt: '2026-11-04T13:00:00.000Z', rating: 5, reversed: false },
    { recipeId: dish.id, cookedAt: '2026-11-02T13:00:00.000Z', rating: 4, reversed: false },
    { recipeId: dish.id, cookedAt: '2026-12-07T13:00:00.000Z', rating: 5, reversed: true },
  ];
  const profile = options({ history, favoriteIds: [dish.id] });
  const learned = createRecommendationModel(profile).evaluate(dish);
  const reset = createRecommendationModel({ ...profile, preferences: { ...profile.preferences,
    learnAfter: '2026-12-09T10:00:00.000Z' } }).evaluate(dish);
  assert.ok(learned.daysSince >= 30);
  assert.equal(reset.daysSince, null);
  assert.equal(reset.favorite, true);
  assert.ok(learned.score > reset.score);
  const lowRating = createRecommendationModel({ ...profile, history: [{ ...history[0], rating: 1 }, ...history.slice(1)] }).evaluate(dish);
  assert.equal(learned.score - lowRating.score, 4);
  const fresh = createRecommendationModel(options()).evaluate(dish);
  assert.equal(fresh.novelty, false);
});

test('shows measured nutrition contribution and withholds claims for partial data', () => {
  const dish = recipe('potato', ['potato']);
  const goals = { ...defaults.nutritionGoals, kcal: 1500, proteinG: 90 };
  assert.equal(nutritionEvidence(dish, goals, 3).fit, 1);
  assert.deepEqual(nutritionEvidence(dish, goals).targets.map(({ percent }) => percent), [33, 33]);
  assert.equal(nutritionEvidence(dish, goals).fit, null);
  assert.deepEqual(nutritionEvidence({ ...dish, ingredientVariant: { nutrition: 'partial' } }, goals), { targets: [], fit: null });
});

test('ranks deterministically without duplicate sections and preserves ordinary catalog search', () => {
  const dishes = [recipe('c-potato', ['potato']), recipe('a-potato', ['potato']), recipe('b-potato', ['potato'])];
  const setup = options({ preferences: { ...defaults.recommendationPreferences, hidden: ['a-potato'] } });
  const model = createRecommendationModel(setup);
  const catalog = buildRecipeCatalog(dishes, {}, setup.store);
  const ranked = filterRecipeCatalog(catalog, DEFAULT_RECIPE_FILTERS, '', 'personal', unrestricted, undefined, undefined, model.evaluate).entries;
  assert.deepEqual(ranked.map(({ recipe }) => recipe.id), ['b-potato', 'c-potato']);
  const ordinary = filterRecipeCatalog(catalog, DEFAULT_RECIPE_FILTERS, 'a-potato', 'pantry').entries;
  assert.equal(ordinary[0].recipe.id, 'a-potato');
  assert.equal(ordinary.length, 3);
  const grouped = groupRecommendations([...ranked.map(({ recommendation }) => recommendation),
    ...ranked.map(({ recommendation }) => recommendation)], 1);
  const used = grouped.flatMap(({ recipes }) => recipes.map(({ recipe }) => recipe.id));
  assert.equal(new Set(used).size, used.length);
});

test('adds only an eligible dish within the weekly pack budget and keeps pinned slots', () => {
  const fixed = recipe('kept', ['potato']);
  const suggested = recipe('suggested', ['potato']);
  const hidden = recipe('hidden', ['potato']);
  const setup = options({ preferences: { ...defaults.recommendationPreferences, hidden: [hidden.id] } });
  const model = createRecommendationModel(setup);
  const entries = [{ recipeId: fixed.id, id: 'existing', day: 'mon', meal: 'dinner', servings: 2, pinned: true }];
  const generate = (weeklyBudget) => fillEmptyMenuSlots(entries, {
    recipes: [fixed, suggested, hidden], slots: [{ day: 'tue', meal: 'dinner' }], weeklyBudget, servings: 2,
    evaluate: createMenuBudgetEvaluator({}, setup.store), excludedRecipeIds: [fixed.id, ...setup.preferences.hidden],
    recipePreference: (dish) => (model.evaluate(dish)?.score ?? 0) / 8,
  });
  assert.deepEqual(generate(24), entries);
  assert.deepEqual(generate(25).map(({ recipeId }) => recipeId), [fixed.id, suggested.id]);
  assert.equal(entries.length, 1);
});
