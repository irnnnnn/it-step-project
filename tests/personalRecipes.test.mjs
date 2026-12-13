import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { loadRecipeDetails } from '../src/data/loadRecipeDetails.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { getCompatibleRecipe } from '../src/lib/recipeMatching.ts';
import { canServeSolo, getResolvedMenuSelections, resolveMenuEntries } from '../src/lib/mealPlan.ts';
import { summarizeMenuNutrition } from '../src/lib/menuNutrition.ts';
import { copyCatalogRecipe, decodePersonalRecipe, encodePersonalRecipe, PERSONAL_RECIPES_KEY, readOwnRecipe, restorePersonalRecipes } from '../src/lib/personalRecipes.ts';
import { personalRecipeSummary } from '../src/lib/personalRecipeCatalog.ts';
import { encodeRecords, projectSnapshots, rawSnapshot } from '../src/lib/firebase/syncRecords.ts';
import { matchesUserDocument, signalCollection } from '../src/lib/firebase/userSchema.ts';
import { generatedRecipeId, migrateAssistantRecipes } from '../src/lib/legacyAssistantRecipes.ts';

const ownId = 'own-500';
const ownRecipe = {
  title: 'Домашнє рагу', description: '', meal: 'dinner', dishType: 'main', servings: 2,
  prepMinutes: null, cookMinutes: null, difficulty: 'easy',
  ingredients: [
    { name: 'Картопля', ingredientId: 'potato', amount: { value: 300, unit: 'g' } },
    { name: 'Сімейна приправа', amount: { value: 1, unit: 'tsp' } },
  ],
  steps: [{ stepNumber: '1', instruction: 'Наріж картоплю.' }, { stepNumber: '2', instruction: 'Тушкуй.', minutes: 12 }],
  appliances: ['stove'], sourceId: null, useSourceImage: false,
};
const generated = {
  title: 'Салат із яблуком', description: 'Яблука з морквою.', servings: 2, minutes: 12,
  ingredients: [{ id: 'apples', quantity: 200, unit: 'g' }, { id: 'carrot', quantity: 250, unit: 'g' }],
  steps: ['Помий.', 'Натри.', 'Змішай.'], appliances: [],
};
const restrictions = { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' };
const week = '2026-12-07';

test('validates personal data, keeps optional amounts unknown, and rejects ambiguous or invalid measurements', () => {
  assert.deepEqual(readOwnRecipe(ownRecipe), ownRecipe);
  for (const input of [
    { ...ownRecipe, servings: 0 },
    { ...ownRecipe, steps: [{ instruction: ' ' }] },
    { ...ownRecipe, cookMinutes: -1 },
    { ...ownRecipe, ingredients: [{ name: 'Картопля', ingredientId: 'non-catalog', amount: null }] },
    { ...ownRecipe, ingredients: [{ name: 'Картопля', amount: { value: Infinity, unit: 'g' } }] },
    { ...ownRecipe, ingredients: [{ name: 'Картопля', amount: { value: 200, unit: 'unknown' } }] },
  ]) assert.equal(readOwnRecipe(input), null);
  assert.equal(readOwnRecipe({ ...ownRecipe, ingredients: [{ name: 'Картопля', amount: null }] }).ingredients[0].amount, null);
  const reordered = readOwnRecipe({ ...ownRecipe, steps: ownRecipe.steps.toReversed() });
  assert.deepEqual(reordered.steps.map(({ stepNumber, minutes }) => [stepNumber, minutes]), [['1', 12], ['2', undefined]]);
});

test('personal and archived recipes resolve in menu and cooking without inventing stock or nutrition', async () => {
  const catalog = new Map([[ownId, personalRecipeSummary(ownId, { kind: 'own', archived: true, recipe: ownRecipe })]]);
  const entry = { id: 'dinner-1', recipeId: ownId, day: 'mon', meal: 'dinner', servings: 4, source: 'manual' };
  const rows = resolveMenuEntries([entry], catalog, restrictions);
  assert.equal(rows[0].conflict, null);
  const selections = getResolvedMenuSelections(rows);
  const groceries = calculateGroceries(selections, { potato: { quantity: 100, unit: 'g' } });
  assert.deepEqual(groceries.needs.find(({ pantryId }) => pantryId === 'potato').required, { value: 600, unit: 'g' });
  assert.deepEqual(groceries.needs.find(({ pantryId }) => pantryId === 'potato').shortage, { value: 500, unit: 'g' });
  assert.deepEqual(groceries.review.find(({ label }) => label?.uk === 'Сімейна приправа').shortage, { value: 10, unit: 'ml' });
  assert.equal(summarizeMenuNutrition(rows, 2).complete, false);
  const recipe = catalog.get(ownId);
  assert.equal(recipe.nutrition, null);
  assert.equal(canServeSolo(recipe, 'dinner'), false);
  assert.equal(canServeSolo(personalRecipeSummary('ai-salad', { kind: 'ai', archived: false, recipe: generated }), 'dinner'), false);
  assert.equal((await loadRecipeDetails(recipe)).steps[1].minutes, 12);
  assert.equal(getCompatibleRecipe(recipe, { ...restrictions, selectedAllergens: ['milk'] }), null, 'free-text ingredients cannot satisfy an allergen constraint');
  assert.equal(getCompatibleRecipe(recipe, { ...restrictions, selectedAppliances: [] }), null);
});

test('copy keeps independent instructions, canonical IDs, preparation notes and the optional original photo', async () => {
  const publicRecipe = PLANNER_RECIPES.find(({ id }) => id === 'ukrainian-borscht');
  const source = await loadRecipeDetails(publicRecipe);
  const copy = readOwnRecipe(copyCatalogRecipe(publicRecipe, source));
  assert.ok(copy);
  assert.equal(copy.sourceId, publicRecipe.id);
  const changed = readOwnRecipe({ ...copy, servings: 8, steps: [{ instruction: 'Моя інструкція' }] });
  const summary = personalRecipeSummary(ownId, { kind: 'own', archived: false, recipe: changed }, new Map([[publicRecipe.id, publicRecipe]]));
  assert.equal(summary.imageSrc, publicRecipe.imageSrc);
  assert.equal(summary.baseServings, 8);
  assert.notEqual(source.steps[0].instruction, summary.steps[0].instruction);
  assert.deepEqual(summary.ingredients.map(({ ingredientId }) => ingredientId), publicRecipe.ingredients.map(({ ingredientId }) => ingredientId));
});

test('legacy AI drafts receive stable IDs, preserve the first archive decision, and project separate cloud records', async () => {
  const legacy = { recipes: [{ id: 'former-random', recipe: generated }, { id: 'another', recipe: generated }] };
  const migrated = await migrateAssistantRecipes(legacy);
  const aiId = await generatedRecipeId(generated);
  assert.deepEqual(Object.keys(migrated), [aiId]);
  const archived = { ...migrated[aiId], archived: true };
  const personal = restorePersonalRecipes({
    recipes: { [ownId]: { kind: 'own', archived: false, recipe: ownRecipe }, [aiId]: archived },
    profiles: { [ownId]: { tags: ['Сімейні', ' сімейні '], rating: 5 } },
  });
  const snapshots = { [PERSONAL_RECIPES_KEY]: rawSnapshot(personal, 1), 'assistant-recipes': rawSnapshot(legacy, 1),
    'smakota-cookbook': rawSnapshot({ favoriteIds: ['ukrainian-borscht'], libraryIds: ['breakfast-syrnyky'], collections: [],
      notes: { 'ukrainian-borscht': 'Нотатка' } }, 1) };
  const { records, issues } = await encodeRecords(snapshots, week);
  assert.deepEqual(issues, []);
  const personalRows = records.filter(({ collection }) => collection === 'personalRecipes');
  assert.equal(personalRows.length, 2);
  assert.equal(personalRows.find(({ id }) => id === aiId).data.archived, true);
  for (const record of personalRows) assert.equal(matchesUserDocument(record), true);
  assert.equal(matchesUserDocument({ ...personalRows[0], data: { ...personalRows[0].data, content: '{}' } }), false);
  assert.equal(signalCollection('personalRecipes'), 'collections');
  assert.deepEqual(decodePersonalRecipe(encodePersonalRecipe(archived), true), archived);
  assert.deepEqual(JSON.parse(projectSnapshots(records, {})[PERSONAL_RECIPES_KEY]).data, personal);
  assert.deepEqual(JSON.parse(projectSnapshots(records, {})['smakota-cookbook']).data, JSON.parse(snapshots['smakota-cookbook']).data);
});
