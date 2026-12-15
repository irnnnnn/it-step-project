import assert from 'node:assert/strict';
import test from 'node:test';
import { restoreCart, withPantryLots } from '../src/lib/cartStorage.ts';
import { previewConsumption } from '../src/lib/inventoryTransactions.ts';
import { makePantryLot } from '../src/lib/pantryLots.ts';
import { recordCookingState, undoCookingState } from '../src/lib/preparedCooking.ts';
import {
  addPreparedDish, canPlanPreparedOn, createPreparedDish, editPreparedDish, isUsableOn, plannedPreparedMeals, plannerWeeks, preparedDishIdFromRef, preparedDishRef,
  preparedMenuSources, preparedStatus, readyLeftovers, recordPreparedUse, remainingServings, removePreparedDish, reservedServings, reversePreparedUse,
} from '../src/lib/preparedDishes.ts';
import { getResolvedMenuSelections, regenerateMenu, resolveMenuEntries } from '../src/lib/mealPlan.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { getUseFirstItems } from '../src/lib/useFirst.ts';
import { createRecommendationModel, groupRecommendations } from '../src/lib/recommendations.ts';
import { ACCOUNT_DEFAULTS as defaults } from '../src/lib/accountDefaults.ts';
import { encodeRecords, projectSnapshots, rawSnapshot, snapshotChanges } from '../src/lib/firebase/syncRecords.ts';
import { isLateCollection, matchesUserDocument, PREPARED_COLLECTIONS, signalCollection, SIGNAL_COLLECTIONS, SYNC_COLLECTIONS } from '../src/lib/firebase/userSchema.ts';

const now = new Date('2026-12-14T10:00:00.000Z');
const today = '2026-12-14';
const week = '2026-12-14'; // Monday
const unrestricted = { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const soup = {
  id: 'potato-soup', title: 'Суп', shortDescription: '', baseServings: 4, cookingTimeMinutes: 30, dishType: 'main', difficulty: 'easy',
  category: 'Обід', origin: 'UA', appliances: ['stove'], diets: ['balanced'], vibes: [], dislikableIngredients: [], allergens: ['milk'],
  meals: ['lunch', 'dinner'], pantryIds: ['potato'], nutrition: { kcal: 300, proteinG: 8, fatG: 6, carbsG: 50 },
  ingredients: [{ ingredientId: 'potato', pantryId: 'potato', name: 'Картопля', amount: { value: 800, unit: 'g' } }],
  english: { title: 'Soup', shortDescription: '', ingredients: [{ name: 'Potato' }] },
};
const catalog = new Map([[soup.id, soup]]);
const store = { id: 'atb', products: [{ pantryMatchId: 'potato', id: 'p', unit: '1 кг', priceUah: 25 }] };

function cookFourKeepTwo(state = restoreCart({ pantryStock: { potato: { quantity: 1, unit: 'kg' } } })) {
  const draft = { id: 'cook-1', recipeId: soup.id, cookedAt: now.toISOString(), servings: 4, rating: null, note: '' };
  const ingredients = [{ pantryId: 'potato', amount: { value: 800, unit: 'g' } }];
  const expected = previewConsumption(state.pantryStock, ingredients, { details: state.pantryDetails, today, lots: state.pantryLots }).deductions;
  const kept = createPreparedDish({ id: id(1), recipeId: soup.id, name: null, servings: 2, cookedOn: today, expiresOn: null, storage: 'fridge',
    cookingId: draft.id }, now);
  return { draft, ingredients, expected, kept, next: recordCookingState(state, draft, ingredients, expected, kept, today), state };
}
const change = (state) => ({ dishes: state.preparedDishes, uses: state.preparedUses });
const withChange = (state, next) => ({ ...state, preparedDishes: next.dishes, preparedUses: next.uses });

test('1. cooking 4 servings and keeping 2 deducts ingredients once for the whole batch and stores 2 servings', () => {
  const { next } = cookFourKeepTwo();
  assert.deepEqual(next.pantryStock.potato, { quantity: 0.2, unit: 'kg' });
  assert.equal(next.cookingHistory.length, 1);
  assert.equal(next.cookingHistory[0].servings, 4);
  assert.equal(next.preparedDishes.length, 1);
  assert.equal(next.preparedDishes[0].cookingId, 'cook-1');
  assert.equal(remainingServings(next.preparedDishes[0], next.preparedUses), 2);
  assert.equal(next.preparedDishes[0].expiresOn, null, 'no expiry date is invented');
});

test('2-3. eating leftovers, fully or partly, never deducts ingredients again', () => {
  const { next } = cookFourKeepTwo();
  const partial = recordPreparedUse(change(next), { id: id(10), dishId: id(1), servings: 1, kind: 'eaten' }, now);
  const afterPartial = withChange(next, partial);
  assert.equal(remainingServings(afterPartial.preparedDishes[0], afterPartial.preparedUses), 1);
  assert.deepEqual(afterPartial.pantryStock, next.pantryStock, 'the pantry is untouched');
  assert.equal(recordPreparedUse(change(afterPartial), { id: id(11), dishId: id(1), servings: 2, kind: 'eaten' }, now), null, 'never more than is left');
  const rest = withChange(afterPartial, recordPreparedUse(change(afterPartial), { id: id(11), dishId: id(1), servings: 1, kind: 'discarded' }, now));
  assert.equal(remainingServings(rest.preparedDishes[0], rest.preparedUses), 0);
  assert.deepEqual(rest.pantryStock, next.pantryStock);
  assert.equal(rest.cookingHistory.length, 1, 'no new cooking record');
});

test('4. a hand-entered dish needs a name, keeps only dates the user typed and has no ingredients', () => {
  const dish = createPreparedDish({ id: id(2), recipeId: null, name: '  Плов від мами ', servings: 3, cookedOn: '2026-12-13', expiresOn: '2026-12-16',
    storage: 'freezer' }, now);
  assert.equal(dish.name, 'Плов від мами');
  assert.equal(dish.expiresOn, '2026-12-16');
  assert.equal(createPreparedDish({ id: id(3), recipeId: null, name: ' ', servings: 1, cookedOn: today, expiresOn: null, storage: 'fridge' }, now), null);
  assert.equal(createPreparedDish({ id: id(3), recipeId: null, name: 'Каша', servings: 1, cookedOn: today, expiresOn: '2026-12-01', storage: 'fridge' }, now), null,
    'a use-by date before cooking is rejected, not silently dropped');
  assert.equal(addPreparedDish({ dishes: [dish], uses: [] }, dish), 'duplicate', 'a repeated add is idempotent');
  const edited = editPreparedDish({ dishes: [dish], uses: [] }, dish.id, { left: 1, storage: 'fridge', expiresOn: null }, now);
  assert.deepEqual([edited.dishes[0].servings, edited.dishes[0].storage, edited.dishes[0].expiresOn], [1, 'fridge', null]);
});

test('5. undo restores stock exactly once, removes untouched leftovers and never duplicates data', () => {
  const { next, state } = cookFourKeepTwo();
  const undone = undoCookingState(next, 'cook-1');
  assert.deepEqual(undone.pantryStock, state.pantryStock);
  assert.deepEqual(undone.preparedDishes, []);
  assert.equal(undone.cookingHistory[0].reversed, true);
  assert.equal(undoCookingState(undone, 'cook-1'), undone, 'a repeated undo changes nothing');
  // Once a kept serving was eaten, the food clearly existed: restoring the ingredients would duplicate stock.
  const eaten = withChange(next, recordPreparedUse(change(next), { id: id(10), dishId: id(1), servings: 1, kind: 'eaten' }, now));
  assert.equal(undoCookingState(eaten, 'cook-1'), eaten);
  // A use can be undone on its own, once.
  const back = reversePreparedUse(change(eaten), id(10));
  assert.equal(remainingServings(back.dishes[0], back.uses), 2);
  assert.equal(reversePreparedUse(back, id(10)), null);
  assert.equal(recordPreparedUse(back, { id: id(10), dishId: id(1), servings: 1, kind: 'eaten' }, now), 'duplicate', 'the same request id is not applied twice');
  assert.equal(removePreparedDish(change(eaten), id(1)), null, 'a dish with eaten servings keeps its history');
});

test('6. an expired dish is never offered, planned or recommended; a dateless fridge dish asks to be checked', () => {
  const dish = createPreparedDish({ id: id(4), recipeId: soup.id, name: null, servings: 2, cookedOn: '2026-12-10', expiresOn: '2026-12-13', storage: 'fridge' }, now);
  assert.equal(preparedStatus(dish, today), 'expired');
  assert.equal(isUsableOn(dish, today), false);
  assert.equal(readyLeftovers([dish], [], [], today).size, 0);
  const sources = preparedMenuSources([dish], [], [], week, catalog);
  assert.equal(sources.get(preparedDishRef(dish.id)).days.size, 0);
  const { current, expired } = getUseFirstItems(new Map(), [dish], [], today);
  assert.deepEqual([current.length, expired.length], [0, 1]);
  const old = { ...dish, expiresOn: null, cookedOn: '2026-12-09' };
  assert.equal(preparedStatus(old, today), 'check');
  assert.equal(readyLeftovers([old], [], [], today).size, 0, 'old dateless fridge food is not recommended');
  assert.equal(preparedStatus({ ...old, storage: 'freezer' }, today), 'ok');
});

test('6a. a prepared dish is never newly planned into a day that has already passed, even if it was usable then', () => {
  // Cooked on Monday, good until Monday; on Tuesday Monday's slots must not offer it (date-independent regression).
  const dish = createPreparedDish({ id: id(5), recipeId: soup.id, name: null, servings: 2, cookedOn: '2026-12-14', expiresOn: '2026-12-14', storage: 'fridge' }, now);
  assert.equal(isUsableOn(dish, '2026-12-14'), true, 'the dish was usable on its own day');
  assert.equal(canPlanPreparedOn(dish, '2026-12-14', '2026-12-15'), false, 'yesterday is not plannable');
  assert.equal(canPlanPreparedOn(dish, '2026-12-15', '2026-12-15'), false, 'expired today');
  const fresh = { ...dish, expiresOn: '2026-12-17' };
  assert.equal(canPlanPreparedOn(fresh, '2026-12-14', '2026-12-15'), false);
  assert.equal(canPlanPreparedOn(fresh, '2026-12-15', '2026-12-15'), true, 'today is plannable');
  assert.equal(canPlanPreparedOn(fresh, '2026-12-17', '2026-12-15'), true, 'the last usable day is plannable');
  assert.equal(canPlanPreparedOn(fresh, '2026-12-18', '2026-12-15'), false);
});

test('7-9. planning ready food for the next day costs nothing, buys nothing and never reserves more than is left', () => {
  const { next } = cookFourKeepTwo();
  const ref = preparedDishRef(id(1));
  assert.equal(preparedDishIdFromRef(ref), id(1));
  const entries = [
    { id: 'cook-tue', day: 'tue', meal: 'dinner', recipeId: soup.id, servings: 4 },
    { id: 'fridge-tue', day: 'tue', meal: 'lunch', recipeId: soup.id, servings: 2, leftoverOf: ref },
  ];
  const sources = preparedMenuSources(next.preparedDishes, next.preparedUses, plannedPreparedMeals({ [week]: entries }), week, catalog);
  const rows = resolveMenuEntries(entries, catalog, unrestricted, undefined, undefined, sources);
  assert.equal(rows.find(({ entry }) => entry.id === 'fridge-tue').conflict, null);
  const selections = getResolvedMenuSelections(rows);
  assert.deepEqual(selections.map(({ servings }) => servings), [4], 'only the new cooking is bought for');
  const groceries = calculateGroceries(selections, {}, store);
  assert.equal(groceries.needs.find(({ pantryId }) => pantryId === 'potato').required.value, 800);
  // The cooking day and later days are usable; days before it (here: the previous week) are not.
  const monday = resolveMenuEntries([{ ...entries[1], day: 'sun', servings: 1 }, { ...entries[1], id: 'x', day: 'mon', servings: 1 }], catalog, unrestricted, undefined, undefined,
    preparedMenuSources(next.preparedDishes, next.preparedUses, [], week, catalog));
  assert.deepEqual(monday.map(({ conflict }) => conflict), [null, null]);
  const lastWeek = resolveMenuEntries([entries[1]], catalog, unrestricted, undefined, undefined,
    preparedMenuSources(next.preparedDishes, next.preparedUses, [], '2026-12-07', catalog));
  assert.equal(lastWeek[0].conflict, 'leftover');
  // Two meals asking for 2 + 1 of 2 servings: the second is a conflict and adds nothing.
  const over = [...entries, { id: 'fridge-wed', day: 'wed', meal: 'lunch', recipeId: soup.id, servings: 1, leftoverOf: ref }];
  const overRows = resolveMenuEntries(over, catalog, unrestricted, undefined, undefined,
    preparedMenuSources(next.preparedDishes, next.preparedUses, plannedPreparedMeals({ [week]: over }), week, catalog));
  assert.deepEqual(overRows.map(({ conflict }) => conflict), [null, null, 'leftover']);
  // Reservations of another week are subtracted; a meal already eaten no longer reserves anything.
  const meals = plannedPreparedMeals(plannerWeeks({ menuWeek: week, menuEntries: entries, savedMenuWeeks: { '2026-12-21': { entries: [{ ...entries[1], id: 'next-week' }] } } }));
  assert.equal(reservedServings(id(1), meals, []), 4);
  const used = recordPreparedUse(change(next), { id: id(12), dishId: id(1), servings: 2, kind: 'eaten', menuWeek: week, entryId: 'fridge-tue' }, now);
  assert.equal(reservedServings(id(1), meals, used.uses), 2);
  assert.equal(recordPreparedUse(used, { id: id(13), dishId: id(1), servings: 2, kind: 'eaten', menuWeek: week, entryId: 'fridge-tue' }, now), 'duplicate');
  // An eaten meal stays resolved even though its servings are gone.
  const eatenRows = resolveMenuEntries(entries, catalog, unrestricted, undefined, undefined,
    preparedMenuSources(used.dishes, used.uses, plannedPreparedMeals({ [week]: entries }), week, catalog));
  assert.equal(eatenRows[1].conflict, null);
  // Deleting the planned meal leaves the prepared stock as it is.
  const afterDelete = preparedMenuSources(next.preparedDishes, next.preparedUses, plannedPreparedMeals({ [week]: [entries[0]] }), week, catalog);
  assert.equal(afterDelete.get(ref).available, 2);
  assert.equal(next.preparedDishes.length, 1);
});

test('regenerating the menu keeps meals planned from the fridge', () => {
  const ref = preparedDishRef(id(1));
  const entries = [{ id: 'fridge', day: 'tue', meal: 'lunch', recipeId: soup.id, servings: 2, leftoverOf: ref, source: 'automatic' }];
  const result = regenerateMenu(entries, { slots: [{ day: 'tue', meal: 'lunch' }], recipes: [], servings: 2 }, 'tue');
  assert.ok(result.some(({ id: entryId }) => entryId === 'fridge'));
});

test('10-12. prepared dishes sync as separate records, merge across devices, survive reload and queue offline as small changes', async () => {
  assert.deepEqual(PREPARED_COLLECTIONS, ['preparedDishes', 'preparedDishUses']);
  assert.ok(PREPARED_COLLECTIONS.every((name) => SYNC_COLLECTIONS.includes(name) && isLateCollection(name) && signalCollection(name) === 'cookingHistory'));
  assert.equal(SIGNAL_COLLECTIONS.length, 17, 'the signal document keeps its shape for older clients');
  const { next } = cookFourKeepTwo();
  const manual = createPreparedDish({ id: id(5), recipeId: null, name: 'Вареники', servings: 6, cookedOn: '2026-12-12', expiresOn: null, storage: 'freezer' }, now);
  const cart = withChange(next, recordPreparedUse({ dishes: [...next.preparedDishes, manual], uses: [] },
    { id: id(20), dishId: id(1), servings: 1, kind: 'eaten', menuWeek: week, entryId: 'fridge-tue' }, now));
  const snapshots = { 'smakota-cart': rawSnapshot(cart, 6), 'smakota-planner': rawSnapshot({ menuWeek: week, legacyMenuWeek: week, menuEntries: [] }, 4) };
  const { records, issues } = await encodeRecords(snapshots, week);
  assert.deepEqual(issues, []);
  const prepared = records.filter(({ collection }) => PREPARED_COLLECTIONS.includes(collection));
  assert.deepEqual(prepared.map(({ collection }) => collection).sort(), ['preparedDishUses', 'preparedDishes', 'preparedDishes']);
  assert.ok(prepared.every(matchesUserDocument));
  const device = JSON.parse(projectSnapshots(records, {})['smakota-cart']).data;
  assert.deepEqual(device.preparedDishes, cart.preparedDishes);
  assert.deepEqual(device.preparedUses, cart.preparedUses);
  // Reload: the saved cart restores the same stock, and broken entries are dropped instead of crashing.
  const reloaded = restoreCart(JSON.parse(JSON.stringify({ ...cart, preparedUses: [...cart.preparedUses, { id: id(99), dishId: id(77), servings: 1, kind: 'eaten', at: now.toISOString() }],
    preparedDishes: [...cart.preparedDishes, { id: 'bad id', servings: 2 }] })));
  assert.deepEqual(reloaded.preparedDishes, cart.preparedDishes);
  assert.deepEqual(reloaded.preparedUses, cart.preparedUses);
  // Two devices eat from the same dish offline: each use is its own record, so the union keeps both.
  const deviceA = recordPreparedUse(change(cart), { id: id(21), dishId: id(5), servings: 2, kind: 'eaten' }, now);
  const deviceB = recordPreparedUse(change(cart), { id: id(22), dishId: id(5), servings: 1, kind: 'discarded' }, now);
  const changesA = await snapshotChanges(snapshots, { ...snapshots, 'smakota-cart': rawSnapshot(withChange(cart, deviceA), 6) }, week, 'smakota-cart');
  assert.deepEqual(changesA.map(({ before, after }) => [before, after.collection]), [[null, 'preparedDishUses']], 'an offline use queues one new record');
  const recordsB = (await encodeRecords({ ...snapshots, 'smakota-cart': rawSnapshot(withChange(cart, deviceB), 6) }, week)).records;
  const merged = JSON.parse(projectSnapshots([...recordsB, ...changesA.map(({ after }) => after)], {})['smakota-cart']).data;
  assert.equal(remainingServings(merged.preparedDishes.find(({ id: dishId }) => dishId === id(5)), merged.preparedUses), 3);
  // Invalid documents are rejected by the shared schema (and by the generated rules).
  const dishRecord = prepared.find(({ collection }) => collection === 'preparedDishes');
  assert.equal(matchesUserDocument({ ...dishRecord, data: { ...dishRecord.data, recipeId: null, name: null } }), false);
  assert.equal(matchesUserDocument({ ...dishRecord, data: { ...dishRecord.data, expiresOn: '2026-12-01' } }), false);
  const useRecord = prepared.find(({ collection }) => collection === 'preparedDishUses');
  assert.equal(matchesUserDocument({ ...useRecord, data: { ...useRecord.data, entryId: null } }), false);
  assert.equal(matchesUserDocument({ ...useRecord, data: { ...useRecord.data, servings: 0 } }), false);
});

test('13. existing pantry lots, old carts and old menus keep working', () => {
  const old = restoreCart({ pantryStock: { potato: { quantity: 1, unit: 'kg' } }, cookingHistory: [] });
  assert.deepEqual([old.preparedDishes, old.preparedUses], [[], []], 'a cart saved before this feature restores without leftovers');
  const lot = makePantryLot(id(30), { ingredientId: 'potato', name: null }, { quantity: 1, unit: 'kg' }, '2026-12-20', now);
  const lotted = withPantryLots(restoreCart({}), { [lot.id]: lot });
  const { next } = cookFourKeepTwo(lotted);
  assert.equal(next.pantryLots[lot.id].stock.quantity, 0.2);
  assert.equal(next.preparedDishes.length, 1);
  const undone = undoCookingState(next, 'cook-1');
  assert.equal(undone.pantryLots[lot.id].stock.quantity, 1);
  // A menu meal that is not from the fridge resolves exactly as before.
  const rows = resolveMenuEntries([{ id: 'a', day: 'mon', meal: 'dinner', recipeId: soup.id, servings: 2 }], catalog, unrestricted);
  assert.equal(rows[0].conflict, null);
});

test('14. dietary restrictions still apply to leftovers in the menu and in recommendations', () => {
  const { next } = cookFourKeepTwo();
  const allergy = { ...unrestricted, selectedAllergens: ['milk'] };
  const ref = preparedDishRef(id(1));
  const rows = resolveMenuEntries([{ id: 'f', day: 'tue', meal: 'lunch', recipeId: soup.id, servings: 1, leftoverOf: ref }], catalog, allergy, undefined, undefined,
    preparedMenuSources(next.preparedDishes, next.preparedUses, [], week, catalog));
  assert.equal(rows[0].recipe, null);
  assert.equal(rows[0].conflict, 'restrictions');
  const leftovers = readyLeftovers(next.preparedDishes, next.preparedUses, [], today);
  const settings = {
    pantry: {}, details: {}, store, today, food: defaults.foodPreferences, goals: defaults.nutritionGoals, preferences: defaults.recommendationPreferences,
    history: [], favoriteIds: [], recipes: catalog, mealsPerDay: null, weeklyBudget: null, leftovers,
  };
  assert.equal(createRecommendationModel({ ...settings, restrictions: allergy }).evaluate(soup), null, 'the economy logic never bypasses an allergy');
  const entry = createRecommendationModel({ ...settings, restrictions: unrestricted }).evaluate(soup);
  assert.deepEqual(entry.leftover, { servings: 2, cookedOn: today, expiresOn: null });
  assert.equal(groupRecommendations([entry])[0].id, 'leftovers');
  // Portions the menu already reserved are not recommended again.
  assert.equal(readyLeftovers(next.preparedDishes, next.preparedUses, [{ week, entryId: 'm', day: 'tue', servings: 2, dishId: id(1) }], today).size, 0);
});

test('15. cooking without leftovers behaves as before and repeated or invalid requests change nothing', () => {
  const state = restoreCart({ pantryStock: { potato: { quantity: 1, unit: 'kg' } } });
  const { draft, ingredients, expected } = cookFourKeepTwo(state);
  const plain = recordCookingState(state, draft, ingredients, expected, null, today);
  assert.deepEqual(plain.preparedDishes, []);
  assert.deepEqual(plain.pantryStock.potato, { quantity: 0.2, unit: 'kg' });
  assert.equal(recordCookingState(plain, draft, ingredients, expected, null, today), plain, 'a repeated submit is ignored');
  const tooMany = createPreparedDish({ id: id(6), recipeId: soup.id, name: null, servings: 5, cookedOn: today, expiresOn: null, storage: 'fridge', cookingId: draft.id }, now);
  assert.equal(recordCookingState(state, draft, ingredients, expected, tooMany, today), state, 'cannot keep more than was cooked');
  assert.equal(recordCookingState(state, draft, ingredients, [], null, today), state, 'stock that moved since the preview is not deducted');
  assert.deepEqual(undoCookingState(plain, 'cook-1').pantryStock, state.pantryStock);
});
