import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeRecords, projectSnapshots, rawSnapshot, rebaseRecord, snapshotChanges } from '../src/lib/firebase/syncRecords.ts';

const week = '2026-12-07';

test('round trips a populated cart, weekly menu, cookbook, history and progress through typed sync records', async () => {
  const menuEntry = { id: 'entry-1', recipeId: 'vegetable-ragout', day: 'mon', meal: 'dinner', servings: 3, source: 'manual' };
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
  assert.equal(JSON.parse(projected['smakota-planner']).data.menuEntries[0].servings, 3);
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
