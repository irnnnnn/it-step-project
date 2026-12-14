import assert from 'node:assert/strict';
import test from 'node:test';
import { activeAppliances, KITCHEN_APPLIANCES, mentionsOutdoorHeat } from '../src/data/planner.ts';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { createMenuBudgetEvaluator } from '../src/lib/menuBudget.ts';
import { loadRecipeDetails } from '../src/data/loadRecipeDetails.ts';
import { ACCOUNT_DEFAULTS } from '../src/lib/accountDefaults.ts';
import { accountRecipeRestrictions, applyAccountMenuDefaults } from '../src/lib/accountPlanning.ts';
import { acceptsGenerated } from '../src/lib/assistant/food.ts';
import { readGenerated, readModelReply, readRestrictions } from '../src/lib/assistant/contract.ts';
import { encodeRecords, projectSnapshots, rawSnapshot } from '../src/lib/firebase/syncRecords.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { fillEmptyMenuSlots, getResolvedMenuSelections, resolveMenuEntries } from '../src/lib/mealPlan.ts';
import { personalRecipeSummary } from '../src/lib/personalRecipeCatalog.ts';
import { copyCatalogRecipe, readPersonalRecipe } from '../src/lib/personalRecipes.ts';
import { restorePlanner } from '../src/lib/plannerStorage.ts';
import { getCompatibleRecipe } from '../src/lib/recipeMatching.ts';

const defaults = ACCOUNT_DEFAULTS;
const week = '2026-12-07';
const recipes = new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe]));
const unrestricted = { selectedDiet: 'no_limits', selectedAllergens: [], selectedDislikes: [] };

test('offers indoor equipment and real waffle-iron candidates to the catalog and planner', () => {
  assert.deepEqual(KITCHEN_APPLIANCES.map(({ id }) => id), ['stove', 'oven', 'microwave', 'airfryer', 'blender', 'multicooker', 'waffle_iron']);
  assert.ok(KITCHEN_APPLIANCES.every(({ imageSrc, imageAlt }) => imageSrc && imageAlt));
  const waffles = PLANNER_RECIPES.filter((recipe) => getCompatibleRecipe(recipe, unrestricted, 'waffle_iron'));
  assert.equal(waffles.length, 10);
  assert.ok(waffles.every((recipe) => getCompatibleRecipe(recipe, { ...unrestricted, selectedAppliances: ['waffle_iron'] })));
  assert.ok(waffles.every((recipe) => !getCompatibleRecipe(recipe, { ...unrestricted, selectedAppliances: ['airfryer'] })));
  const dairyFree = { ...unrestricted, selectedAppliances: ['waffle_iron'], selectedAllergens: ['dairy'] };
  assert.equal(getCompatibleRecipe(recipes.get('cottage-cheese-waffles'), dairyFree), null);
  assert.ok(getCompatibleRecipe(recipes.get('zucchini-dill-waffles'), dairyFree));

  const options = { slots: [{ day: 'mon', meal: 'snack' }], servings: 2, weeklyBudget: 3500,
    evaluate: createMenuBudgetEvaluator({}, SUPERMARKETS[0]), allowIncompletePrices: true };
  const draft = fillEmptyMenuSlots([], { ...options, recipes: waffles.flatMap((recipe) => getCompatibleRecipe(recipe, dairyFree) ?? []) });
  assert.equal(draft.length, 1);
  assert.equal(draft[0].recipeId, 'zucchini-dill-waffles');
  assert.deepEqual(fillEmptyMenuSlots([], { ...options, recipes: [] }), []);
});

test('keeps affected public IDs, a pinned menu, purchase quantities, favorites and history through legacy cloud projection', async () => {
  const adaptations = new Map([
    ['souvlaki', ['stove']], ['cevapi', ['stove']], ['sardinhas-assadas', ['oven', 'stove']],
    ['momo', ['stove', 'blender']], ['muhammara', ['stove', 'oven', 'blender']],
    ['grilled-beef-lemon-parsley', ['stove']], ['grilled-aubergine-zucchini-ribbons', ['stove']],
  ]);
  for (const [id, appliances] of adaptations) {
    const recipe = await loadRecipeDetails(recipes.get(id));
    assert.deepEqual(recipe.appliances, appliances);
    assert.ok([...recipe.steps, ...recipe.english.steps].every(({ instruction }) => !mentionsOutdoorHeat(instruction)), id);
  }
  const recipeId = 'sardinhas-assadas';
  const appliances = ['grill', 'stove', 'oven'];
  const entry = { id: 'sardine-dinner', recipeId, day: 'mon', meal: 'dinner', servings: 4, source: 'manual', pinned: true };
  const preferences = { ...defaults.foodPreferences, appliances, allergens: ['eggs'] };
  const history = { id: 'sardine-history', recipeId, cookedAt: '2026-12-06T14:00:00Z', servings: 2,
    rating: 5, note: 'Сімейна вечеря', reversed: false, deductions: [] };
  const snapshots = {
    'smakota-account-food': rawSnapshot(preferences, 1),
    'smakota-planner': rawSnapshot({ menuWeek: week, legacyMenuWeek: week, selectedAppliances: appliances,
      hasSelectedAppliances: true, menuEntries: [entry] }, 4),
    'smakota-cookbook': rawSnapshot({ favoriteIds: [recipeId], notes: { [recipeId]: 'Зберегти' } }, 1),
    'smakota-cart': rawSnapshot({ cookingHistory: [history], entries: { sardines: { quantity: 2 } } }, 6),
  };
  const { records, issues } = await encodeRecords(snapshots, week);
  assert.deepEqual(issues, []);
  const restored = projectSnapshots(records, {});
  const data = (key) => JSON.parse(restored[key]).data;
  assert.deepEqual(data('smakota-account-food'), preferences);
  assert.deepEqual(data('smakota-planner').selectedAppliances, appliances);
  assert.deepEqual(data('smakota-planner').menuEntries, [entry]);
  assert.deepEqual(data('smakota-cookbook').favoriteIds, [recipeId]);
  assert.equal(data('smakota-cookbook').notes[recipeId], 'Зберегти');
  assert.equal(data('smakota-cart').cookingHistory[0].recipeId, recipeId);
  assert.equal(data('smakota-cart').entries.sardines.quantity, 2);

  const planner = restorePlanner(data('smakota-planner'));
  assert.deepEqual(applyAccountMenuDefaults(planner, preferences, defaults.householdDefaults, defaults.shoppingPreferences).selectedAppliances, ['stove', 'oven']);
  const restrictions = accountRecipeRestrictions(unrestricted, preferences, true);
  assert.deepEqual(restrictions.selectedAppliances, ['stove', 'oven']);
  assert.deepEqual(restrictions.selectedAllergens, ['eggs']);
  const rows = resolveMenuEntries(planner.menuEntries, recipes, restrictions);
  assert.equal(rows[0].conflict, null);
  assert.deepEqual(calculateGroceries(getResolvedMenuSelections(rows), {}).needs.find(({ pantryId }) => pantryId === 'sardines').required,
    { value: 1500, unit: 'g' });
  const onlyRetired = accountRecipeRestrictions(unrestricted, { ...preferences, appliances: ['grill'] }, true);
  assert.deepEqual(onlyRetired.selectedAppliances, []);
  assert.equal(resolveMenuEntries(planner.menuEntries, recipes, onlyRetired)[0].conflict, 'restrictions');
  assert.deepEqual(activeAppliances(['grill', 'airfryer']), ['airfryer']);
});

test('retains legacy private recipes without recommending them or accepting new outdoor drafts', async () => {
  assert.deepEqual(readRestrictions({ selectedAppliances: ['stove', 'grill', 'waffle_iron'] }).selectedAppliances, ['stove', 'waffle_iron']);
  assert.throws(() => readRestrictions({ selectedAppliances: ['unknown-equipment'] }), /invalid/);
  const draft = { title: 'Сімейна страва', description: 'Приватний рецепт.', servings: 2, minutes: 20,
    ingredients: [{ id: 'potato', quantity: 200, unit: 'g' }, { id: 'carrot', quantity: 100, unit: 'g' }],
    steps: ['Підготуйте овочі.', 'Викладіть на решітку над гарячим вугіллям.', 'Подавайте.'], appliances: ['grill'] };
  for (const recipe of [draft, { ...draft, appliances: ['stove'] }]) {
    assert.throws(() => readGenerated(recipe), /invalid/);
    assert.deepEqual(readModelReply({ answer: 'Ось варіант.', generatedRecipes: [recipe] }, () => {}).generatedRecipes, []);
  }
  const saved = readPersonalRecipe({ kind: 'ai', recipe: draft, archived: false });
  assert.deepEqual(saved.recipe, draft);
  assert.equal(acceptsGenerated(saved.recipe, unrestricted), false);
  const publicRecipe = recipes.get('souvlaki');
  const own = { ...copyCatalogRecipe(publicRecipe, await loadRecipeDetails(publicRecipe)), appliances: ['grill'] };
  const savedOwn = readPersonalRecipe({ kind: 'own', recipe: own, archived: false });
  assert.deepEqual(savedOwn.recipe.appliances, ['grill']);
  const summary = personalRecipeSummary('own-souvlaki', savedOwn, recipes);
  assert.equal(getCompatibleRecipe(summary, unrestricted), null);
  assert.equal(summary.id, 'own-souvlaki');
});
