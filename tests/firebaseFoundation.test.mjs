import assert from 'node:assert/strict';
import test from 'node:test';
import { getFirebaseServices, resolveFirebaseConfig } from '../src/lib/firebase/client.ts';
import { previewGuestImport } from '../src/lib/firebase/guestImport.ts';
import { createAccountStorage, readStagedInventoryCommand, stageInventoryCommand } from '../src/lib/firebase/accountStorage.ts';
import { prepareInventoryCommand } from '../src/lib/firebase/operations.ts';

const wrap = (version, data) => JSON.stringify({ version, data });
const monday = '2026-12-07';
const memoryStorage = (initial = {}) => {
  const entries = new Map(Object.entries(initial));
  return { entries, read: (key) => ({ ok: true, value: entries.get(key) ?? null }),
    write: (key, value) => { entries.set(key, value); return true; } };
};
const env = { VITE_FIREBASE_API_KEY: 'AIza' + 'a'.repeat(35), VITE_FIREBASE_PROJECT_ID: 'demo-smakota',
  VITE_FIREBASE_AUTH_DOMAIN: 'demo-smakota.firebaseapp.com', VITE_FIREBASE_APP_ID: '1:123:web:abc' };

test('leaves the site in guest mode when Firebase config is missing or invalid', async () => {
  assert.equal((await getFirebaseServices({})).reason, 'missing-config');
  assert.deepEqual(await getFirebaseServices({ ...env, VITE_FIREBASE_API_KEY: 'placeholder' }),
    { status: 'guest', reason: 'invalid-config' });
  assert.equal(resolveFirebaseConfig(env).projectId, 'demo-smakota');
});

test('previews old guest data with stable IDs without changing local storage', async () => {
  const storage = memoryStorage({
    'smakota-cart': wrap(1, { pantryStock: { potato: { quantity: 2, unit: 'kg' }, rice: { quantity: null, unit: null } },
      items: { 'atb-potato': { quantity: 2, checked: true } }, selectedStoreId: 'atb' }),
    'smakota-planner': wrap(2, { plannedRecipeIds: ['vegetable-ragout', 'vegetable-ragout'], selectedDays: ['mon'], selectedMeals: ['dinner'],
      recipeSubstitutions: { 'vegetable-ragout': { 5: 'canned-tomatoes' } } }),
    'smakota-cookbook': wrap(1, { favoriteIds: ['vegetable-ragout', 'vegetable-ragout'], collections: [
      { id: 'my-book', name: 'Літні страви', recipeIds: ['vegetable-ragout', 'vegetable-ragout'] }],
      notes: { 'vegetable-ragout': 'Трохи менше солі' } }),
    'smakota-lang': 'en', 'smakota-theme': 'dark',
  });
  const before = [...storage.entries];
  const first = await previewGuestImport(storage, monday);
  assert.deepEqual(first, await previewGuestImport(storage, monday));
  assert.deepEqual(first.issues, [{ source: 'smakota-cookbook', reason: 'needs-review' }]);
  assert.deepEqual([...storage.entries], before);
  assert.equal(first.records.filter(({ collection }) => collection === 'menuEntries').length, 1);
  assert.equal(first.records.filter(({ collection }) => collection === 'favorites').length, 1);
  assert.equal(first.records.filter(({ collection }) => collection === 'collectionRecipes').length, 1);
  assert.equal(first.records.filter(({ collection }) => collection === 'substitutions').length, 2);
  assert.equal(first.records.find(({ collection }) => collection === 'settings').data.theme, 'dark');
  const cart = first.records.find(({ collection }) => collection === 'shoppingItems').data;
  assert.equal(cart.checked, true);
  assert.equal(cart.quantity, 2);
  assert.deepEqual(first.inventory.map(({ changes }) => changes[0].stock), [{ quantity: 2, unit: 'kg' }, { quantity: null, unit: null }]);
  assert.ok(first.inventory.every(({ changes }) => changes[0].expectedRevision === null));
});

test('reports unavailable or unsupported guest snapshots without replacing their data', async () => {
  const storage = memoryStorage({ 'smakota-cart': wrap(999, { data: 'future' }), 'smakota-cookbook': 'broken' });
  const prepared = await previewGuestImport({ read: (key) => key === 'smakota-planner' ? { ok: false } : storage.read(key) }, monday);
  assert.deepEqual(prepared.records, []);
  assert.deepEqual(prepared.inventory, []);
  assert.deepEqual(prepared.issues.map(({ reason }) => reason), ['unavailable', 'incompatible-version', 'incompatible-version']);
  assert.equal(storage.entries.get('smakota-cookbook'), 'broken');
});

test('isolates pending commands by UID and retains the original intent during a retry', async () => {
  const memory = memoryStorage({ 'smakota-cart': 'guest' });
  const coordinate = async (_key, action) => action();
  const alice = createAccountStorage('alice', memory, coordinate);
  const bob = createAccountStorage('bob', memory, coordinate);
  const command = { kind: 'purchase', sourceId: 'receipt-1', changes: [
    { ingredientId: 'rice', expectedRevision: 2, stock: { quantity: 1, unit: 'kg' } },
    { ingredientId: 'potato', expectedRevision: null, stock: null },
  ] };
  const result = await stageInventoryCommand(alice, command);
  assert.equal(result.saved, true);
  assert.deepEqual(await stageInventoryCommand(alice, { ...command, changes: [...command.changes].reverse() }), result);
  assert.equal((await stageInventoryCommand(alice, { ...command, changes: [command.changes[0]] })).saved, false);
  assert.equal((await readStagedInventoryCommand(alice, result.id)).status, 'ready');
  assert.equal((await readStagedInventoryCommand(bob, result.id)).status, 'missing');
  assert.equal(memory.entries.get('smakota-cart'), 'guest');
  await assert.rejects(prepareInventoryCommand({ ...command, changes: [command.changes[0], command.changes[0]] }), TypeError);
  await assert.rejects(prepareInventoryCommand({ ...command, changes: [{ ...command.changes[0], stock: { quantity: 10_001, unit: 'kg' } }] }), TypeError);
});
