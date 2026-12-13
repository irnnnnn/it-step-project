import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { changeCookbook, getSavedRecipeIds, hasCollectionName, restoreCookbook } from '../src/lib/cookbook.ts';
import { getRecipeSearchFields, normalizeRecipeSearch } from '../src/lib/recipeSearch.ts';

test('restores all catalog IDs and drops malformed cookbook fields independently', () => {
  const recipeIds = PLANNER_RECIPES.map(({ id }) => id);
  const [recipeId] = recipeIds;
  const saved = restoreCookbook({
    favoriteIds: [...recipeIds, null, '', recipeId],
    collections: [
      { id: 'dinners', name: ' Вечері ', recipeIds: [recipeId, recipeId, 1] },
      { id: 'dinners', name: 'Дубль' },
      { id: 'bad', name: '' },
      null,
    ],
    notes: { [recipeId]: 'Менше солі\nБільше зелені', 'bad-note': true, 'empty-note': '' },
  });
  assert.deepEqual(saved.favoriteIds, recipeIds);
  assert.deepEqual(saved.collections, [{ id: 'dinners', name: 'Вечері', recipeIds: [recipeId] }]);
  assert.deepEqual(saved.notes, { [recipeId]: 'Менше солі\nБільше зелені' });
  assert.deepEqual(restoreCookbook(false), { favoriteIds: [], collections: [], notes: {} });
});

test('favorites, collection membership, and personal notes can be edited independently', () => {
  const recipeId = 'ukrainian-borscht';
  let state = restoreCookbook(null);
  const edit = (action) => { state = changeCookbook(state, action); };
  edit({ type: 'favorite', recipeId });
  edit({ type: 'note', recipeId, text: 'Менше солі' });
  edit({ type: 'collection', id: 'dinners', name: 'Вечері', recipeId });
  edit({ type: 'collection', id: 'soups', name: 'Супи' });
  edit({ type: 'membership', id: 'soups', recipeId });
  edit({ type: 'favorite', recipeId });
  assert.deepEqual(state.favoriteIds, []);
  assert.deepEqual([...getSavedRecipeIds(state)], [recipeId]);
  assert.equal(hasCollectionName(state.collections, '  вЕчері '), true);
  edit({ type: 'collection', id: 'dinners', name: 'Супи' });
  assert.equal(state.collections[0].name, 'Вечері');
  edit({ type: 'collection', id: 'dinners', name: 'Сімейні вечері' });
  assert.deepEqual(state.collections[0], { id: 'dinners', name: 'Сімейні вечері', recipeIds: [recipeId] });
  edit({ type: 'deleteCollection', id: 'dinners' });
  assert.deepEqual([...getSavedRecipeIds(state)], [recipeId]);
  edit({ type: 'membership', id: 'soups', recipeId });
  assert.equal(getSavedRecipeIds(state).size, 0);
  assert.equal(state.notes[recipeId], 'Менше солі');
  edit({ type: 'note', recipeId, text: '' });
  assert.deepEqual(state.notes, {});
});

test('recipe search fields support both Ukrainian and English titles', () => {
  const recipe = PLANNER_RECIPES.find(({ id }) => id === 'ukrainian-borscht');
  const fields = getRecipeSearchFields(recipe);
  for (const query of ['  ДОМАШНІЙ БОРЩ  ', 'BORSCHT']) {
    assert.ok(fields.some((field) => field.includes(normalizeRecipeSearch(query))));
  }
});

test('deleting the only collection keeps a catalog recipe saved independently', () => {
  const recipeId = 'ukrainian-borscht';
  const legacy = restoreCookbook({ collections: [{ id: 'family', name: 'Сімейні', recipeIds: [recipeId] }] });
  const saved = changeCookbook(legacy, { type: 'deleteCollection', id: 'family' });
  assert.deepEqual(saved.collections, []);
  assert.deepEqual(saved.favoriteIds, []);
  assert.deepEqual([...getSavedRecipeIds(saved)], [recipeId]);
  assert.deepEqual([...getSavedRecipeIds(changeCookbook(saved, { type: 'removeSaved', recipeId }))], []);
});
