import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeRecords, projectSnapshots, rawSnapshot, rebaseRecord, recordKey, repairCachedMenuLinks, snapshotChanges } from '../src/lib/firebase/syncRecords.ts';

const week = '2026-12-07';

test('round trips a populated cart, weekly menu, cookbook, history and progress through typed sync records', async () => {
  const menuEntry = { id: 'entry-1', recipeId: 'vegetable-ragout', day: 'mon', meal: 'dinner', servings: 3, source: 'manual', pinned: true, substitutions: { 5: 'canned-tomatoes' } };
  const cart = {
    selectedStoreId: 'silpo',
    pantryStock: { potato: { quantity: 500, unit: 'g' }, milk: { quantity: null, unit: null } },
    pantryDetails: { potato: { ingredientId: 'potato', name: null, expiresOn: '2026-12-18', openedOn: null,
      stock: { quantity: null, unit: null } }, 'custom-1': { ingredientId: null, name: 'Herb blend',
      expiresOn: null, openedOn: '2026-12-07', stock: { quantity: 40, unit: 'g' } } },
    cookingHistory: [{ id: 'done-1', recipeId: 'vegetable-ragout', servings: 3, cookedAt: '2026-12-07T11:00:00.000Z',
      note: '', rating: 4, reversed: false, menuWeek: week, menuEntryId: menuEntry.id,
      deductions: [{ pantryId: 'potato', value: 90, unit: 'g', stockUnit: 'g' }] }],
    customItems: [{ id: 'buy-1', name: 'Spices', category: 'Інше', quantity: 2, checked: true, checkedId: 'check-1' }],
    entries: { potato: { quantity: 1, amount: { value: 400, unit: 'g' }, checkedQuantity: 1, checkedId: 'check-2' } },
  };
  const progressKey = 'smakota-cooking:vegetable-ragout';
  const snapshots = {
    'smakota-cart': rawSnapshot(cart, 5),
    'smakota-planner': rawSnapshot({ menuWeek: week, legacyMenuWeek: week, menuEntries: [menuEntry], weeklyBudget: 4000 }, 4),
    'smakota-cookbook': rawSnapshot({ favoriteIds: ['vegetable-ragout'], notes: { 'vegetable-ragout': 'A note' },
      collections: [{ id: 'group-1', name: 'Weeknight', recipeIds: ['vegetable-ragout'] }] }, 1),
    'smakota-lang': 'en', 'smakota-theme': 'dark', [progressKey]: rawSnapshot({ index: 1, completed: ['1'], servings: 3, timers: {} }, 1),
  };

  const { records, issues } = await encodeRecords(snapshots, week, [progressKey]);
  assert.equal(issues.filter(({ reason }) => reason === 'unsupported-record').length, 0);
  const projected = projectSnapshots(records, {});
  const nextCart = JSON.parse(projected['smakota-cart']).data;
  assert.deepEqual(nextCart.pantryStock, cart.pantryStock);
  assert.deepEqual(nextCart.pantryDetails, cart.pantryDetails);
  assert.deepEqual(nextCart.cookingHistory[0].deductions, cart.cookingHistory[0].deductions);
  assert.equal(nextCart.entries.potato.checkedId, 'check-2');
  assert.equal(nextCart.customItems[0].checkedId, 'check-1');
  assert.equal(nextCart.selectedStoreId, 'silpo');
  assert.deepEqual(JSON.parse(projected['smakota-planner']).data.menuEntries, [menuEntry]);
  assert.equal(JSON.parse(projected['smakota-cookbook']).data.notes['vegetable-ragout'], 'A note');
  assert.equal(projected[progressKey], snapshots[progressKey]);
  assert.equal(projected['smakota-theme'], 'dark');
  assert.deepEqual(await snapshotChanges(projected, projected, week, 'smakota-cart'), []);
});

test('keeps independent remote settings when retaining local edits and flags overlapping changes', () => {
  const base = { collection: 'settings', id: 'main', data: { language: 'uk', theme: 'light', shoppingView: 'overview' } };
  const local = { ...base, data: { ...base.data, theme: 'dark' } };
  const remote = { ...base, data: { ...base.data, language: 'en' } };
  assert.deepEqual(rebaseRecord({ before: base, after: local }, remote).next.data,
    { language: 'en', theme: 'dark', shoppingView: 'overview' });
  const pantry = { collection: 'pantry', id: 'potato', data: { present: true, unit: 'g', quantity: 500, lastOperationId: '0'.repeat(64) } };
  const stock = (quantity) => ({ ...pantry, data: { ...pantry.data, quantity } });
  assert.equal(rebaseRecord({ before: pantry, after: stock(250) }, stock(480)).conflict, true);
  assert.equal(rebaseRecord({ before: pantry, after: stock(250) }, stock(480), true).next.data.quantity, 250);
});

const plannerKey = 'smakota-planner';
const scheduledDish = { id: 'scheduled-ragout', recipeId: 'vegetable-ragout', day: 'mon', meal: 'dinner', servings: 3, source: 'manual' };
const menuSnapshot = (entries) => ({
  [plannerKey]: rawSnapshot({ menuWeek: week, legacyMenuWeek: week, hasInitializedPlan: true, menuEntries: entries }, 4),
});

test('ordinary synced meals resolve as cook selections, preserving servings and real batch conflicts', async () => {
  const { resolveMenuEntries, getResolvedMenuSelections, getBatchServings } = await import('../src/lib/mealPlan.ts');
  const { PLANNER_RECIPES } = await import('../src/data/plannerRecipes.ts');
  const { calculateGroceries } = await import('../src/lib/groceryRequirements.ts');
  const { summarizeMenuNutrition } = await import('../src/lib/menuNutrition.ts');
  const linked = { ...scheduledDish, id: 'linked', day: 'tue', servings: 2, leftoverOf: scheduledDish.id };
  const orphan = { ...linked, id: 'orphan', leftoverOf: 'missing-batch' };
  const { records } = await encodeRecords(menuSnapshot([scheduledDish, linked, orphan]), week);
  assert.equal(records.find((item) => item.collection === 'menuEntries' && item.data.entryId === scheduledDish.id).data.leftoverOf, null);
  const { menuEntries } = JSON.parse(projectSnapshots(records, {})[plannerKey]).data;
  const rows = resolveMenuEntries(menuEntries, new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe])),
    { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' });
  assert.deepEqual(rows.map(({ conflict }) => conflict), [null, null, 'leftover']);
  assert.equal(getBatchServings(rows, menuEntries[0]), 5);
  const selections = getResolvedMenuSelections(rows);
  assert.equal(selections[0].servings, 5);
  assert.ok(calculateGroceries(selections, {}).needs.length > 0);
  const { SUPERMARKETS } = await import('../src/data/supermarkets.ts');
  const { createMenuBudgetEvaluator } = await import('../src/lib/menuBudget.ts');
  const { estimateRecipeIngredientCost, getRecipePriceIndex } = await import('../src/lib/recipeServingCost.ts');
  const store = SUPERMARKETS[0];
  const recipe = rows[0].recipe;
  const cost = estimateRecipeIngredientCost(recipe, getRecipePriceIndex(store), 5);
  assert.equal(cost.unpriced, 0);
  assert.ok(cost.amountUah > 0);
  const budget = createMenuBudgetEvaluator({}, store)(selections);
  assert.ok(['verified', 'reference'].includes(budget.status) && budget.amountUah > 0 && budget.amountUah < 3500);
  const summary = summarizeMenuNutrition(rows.slice(0, 2), 1);
  assert.equal(summary.complete, true);
  assert.ok(Math.abs(summary.dailyPerPerson.kcal - recipe.nutrition.kcal * 5 / 2) <= 1);
  assert.ok(summary.dailyPerPerson.proteinG > 0 && summary.dailyPerPerson.fatG > 0 && summary.dailyPerPerson.carbsG > 0);
  const prepared = new Map([[scheduledDish.id, { recipeId: scheduledDish.recipeId, servings: 4 }]]);
  assert.equal(resolveMenuEntries(menuEntries.slice(0, 2), new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe])),
    { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' }, undefined, prepared)[1].conflict, 'leftover');
});

test('deleting a meal loaded from Firestore produces an archive and undo targets the same document', async () => {
  const { records } = await encodeRecords(menuSnapshot([scheduledDish]), week);
  const projected = projectSnapshots(records, {});
  const entryRecord = records.find(({ collection }) => collection === 'menuEntries');
  const removed = menuSnapshot([]);
  const deletes = await snapshotChanges(projected, removed, week, plannerKey);
  assert.deepEqual(deletes.filter(({ before }) => before?.collection === 'menuEntries'),
    [{ before: entryRecord, after: null }]);
  const restores = await snapshotChanges(removed, projected, week, plannerKey);
  assert.deepEqual(restores.filter(({ after }) => after?.collection === 'menuEntries'),
    [{ before: null, after: entryRecord }]);
});

test('repairs cached cloud aliases and already queued removals without erasing genuinely broken or linked meals', async () => {
  const linked = { ...scheduledDish, id: 'linked', day: 'tue', servings: 2, leftoverOf: scheduledDish.id };
  const { records } = await encodeRecords(menuSnapshot([scheduledDish, linked]), week);
  const cloud = Object.fromEntries(records.map((record) => [recordKey(record), record]));
  const affected = { ...scheduledDish, leftoverOf: '!missing-batch' };
  const wrongRecipe = { ...affected, recipeId: 'roasted-chicken-potatoes' };
  const genuinelyBroken = { ...affected, id: 'legacy-unknown-batch' };
  const unaffectedWeek = '2026-12-14';

  const oldCache = {
    [plannerKey]: rawSnapshot({
      menuWeek: week, legacyMenuWeek: week, hasInitializedPlan: true, menuEntries: [affected, linked, genuinelyBroken],
      savedMenuWeeks: { [unaffectedWeek]: { entries: [affected], initialized: true } },
    }, 4),
  };
  const clean = repairCachedMenuLinks(oldCache, cloud);
  assert.deepEqual(JSON.parse(clean[plannerKey]).data.menuEntries, [scheduledDish, linked, genuinelyBroken]);
  assert.deepEqual(JSON.parse(clean[plannerKey]).data.savedMenuWeeks[unaffectedWeek].entries, [affected]);
  const wrongRecipeCache = menuSnapshot([wrongRecipe]);
  assert.equal(repairCachedMenuLinks(wrongRecipeCache, cloud), wrongRecipeCache);
  assert.equal(repairCachedMenuLinks(oldCache, {}), oldCache);

  const savedWeek = {
    [plannerKey]: rawSnapshot({ menuWeek: unaffectedWeek, legacyMenuWeek: week, menuEntries: [],
      savedMenuWeeks: { [week]: { entries: [affected, linked], initialized: true } } }, 4),
  };
  assert.deepEqual(JSON.parse(repairCachedMenuLinks(savedWeek, cloud)[plannerKey]).data.savedMenuWeeks[week].entries,
    [scheduledDish, linked]);

  const poisonedBefore = menuSnapshot([affected]);
  const queuedAfter = menuSnapshot([]);
  const queuedChanges = await snapshotChanges(repairCachedMenuLinks(poisonedBefore, cloud), queuedAfter, week, plannerKey);
  assert.deepEqual(queuedChanges.filter(({ before }) => before?.collection === 'menuEntries'), [{
    before: records.find(({ collection, data }) => collection === 'menuEntries' && data.entryId === scheduledDish.id),
    after: null,
  }]);
});

test('legacy planner snapshots accept nullable batch links without losing prior portions or substitutions', async () => {
  const { restorePlanner } = await import('../src/lib/plannerStorage.ts');
  const stale = { ...scheduledDish, leftoverOf: null, pinned: true, substitutions: {} };
  const saved = restorePlanner({ menuWeek: week, menuEntries: [stale], plannedRecipeIds: ['omelet'] }, 3, week);
  assert.deepEqual(saved.menuEntries, [{ ...scheduledDish, pinned: true, substitutions: {} }]);
  const { records, issues } = await encodeRecords({
    [plannerKey]: rawSnapshot({ menuWeek: week, menuEntries: [stale] }, 3),
  }, week);
  assert.equal(issues.some(({ reason }) => reason === 'unsupported-record'), false);
  assert.equal(records.find(({ collection }) => collection === 'menuEntries').data.leftoverOf, null);
});

test('personal preferences round-trip independently of existing planner data', async () => {
  const { PERSONAL_KEYS } = await import('../src/lib/accountOptions.ts');
  const baseline = menuSnapshot([scheduledDish]);
  const account = {
    [PERSONAL_KEYS.profiles]: rawSnapshot({ displayName: 'Олена' }, 1),
    [PERSONAL_KEYS.nutritionGoals]: rawSnapshot({ goal: 'protein', kcal: 2100, proteinG: 110, fatG: null, carbsG: null }, 1),
    [PERSONAL_KEYS.householdDefaults]: rawSnapshot({ adults: 3, children: 1, servings: 4, mealsPerDay: 2,
      meals: ['breakfast', 'dinner'], cookDays: 3, useLeftovers: true }, 1),
    [PERSONAL_KEYS.appPreferences]: rawSnapshot({ systemTheme: true, recommendations: false, avatar: 'initials' }, 1),
    [PERSONAL_KEYS.recipeActivity]: rawSnapshot({ viewed: ['vegetable-ragout'] }, 1),
  };
  const { records } = await encodeRecords({ ...baseline, ...account }, week);
  const projected = projectSnapshots(records, {});
  for (const [key, value] of Object.entries(account)) assert.deepEqual(JSON.parse(projected[key]), JSON.parse(value));
  assert.equal(JSON.parse(projected[plannerKey]).data.menuEntries[0].servings, scheduledDish.servings);
  const otherSnapshots = { ...baseline, ...account };
  delete otherSnapshots[PERSONAL_KEYS.appPreferences];
  assert.deepEqual((await snapshotChanges(otherSnapshots, { ...baseline, ...account }, week, PERSONAL_KEYS.appPreferences))
    .map(({ after }) => after.collection), ['appPreferences']);
});

test('concurrent offline recipe views keep entries from both devices and deduplicate them', () => {
  const activity = (...viewed) => ({ collection: 'recipeActivity', id: 'main', data: { viewed } });
  const merged = rebaseRecord({ before: activity('original'), after: activity('newer', 'local', 'original') },
    activity('remote', 'local', 'original'));
  assert.deepEqual(merged.next.data.viewed, ['newer', 'local', 'remote', 'original']);
});

test('merges independent first edits against absent account preferences and compares equivalent stock', () => {
  const defaults = { systemTheme: false, recommendations: true, avatar: 'provider' };
  const app = (data) => ({ collection: 'appPreferences', id: 'main', data: { ...defaults, ...data } });
  const result = rebaseRecord({ before: null, after: app({ recommendations: false }) }, app({ systemTheme: true }));
  assert.deepEqual(result.next, app({ recommendations: false, systemTheme: true }));
  const stock = (quantity, unit, lastOperationId) => ({ collection: 'pantry', id: 'potato', data: {
    present: true, quantity, unit, lastOperationId,
  } });
  assert.deepEqual(rebaseRecord({ before: stock(500, 'g', 'prior'), after: stock(1000, 'g', 'local') },
    stock(1, 'kg', 'remote')), { next: stock(1, 'kg', 'remote') });
});

test('resolving overlapping fields preserves independent changes and rejects a stale decision', () => {
  const preferences = (budget, store, mode) => ({ collection: 'shoppingPreferences', id: 'main',
    data: { budget, store, mode, priorities: [] } });
  const change = { before: preferences(3500, 'atb', 'balanced'), after: preferences(2600, 'silpo', 'balanced') };
  const remote = preferences(3100, 'atb', 'variety');
  const conflict = rebaseRecord(change, remote);
  assert.deepEqual(conflict.fields, ['budget']);
  const resolution = { choice: 'cloud', cloud: remote, fields: conflict.fields };
  assert.deepEqual(rebaseRecord(change, remote, false, resolution).next, preferences(3100, 'silpo', 'variety'));
  assert.deepEqual(rebaseRecord(change, preferences(3100, 'atb', 'economy'), false, resolution).next, preferences(3100, 'silpo', 'economy'));
  assert.deepEqual(rebaseRecord(change, preferences(3200, 'atb', 'economy'), false, resolution).fields, ['budget']);
});
