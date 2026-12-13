import assert from 'node:assert/strict';
import test from 'node:test';
import { legacyLots, readCart, restoreCart, withPantryLots } from '../src/lib/cartStorage.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { previewConsumption, reverseLotConsumption } from '../src/lib/inventoryTransactions.ts';
import { projectPantryLotStock } from '../src/lib/pantryLots.ts';
import { transferPurchaseLots } from '../src/lib/purchaseTransfers.ts';
import { legacyLotRecords, pantryLotFingerprint } from '../src/lib/firebase/pantryRecords.ts';
import { previewGuestImport } from '../src/lib/firebase/guestImport.ts';
import { storedReader, encodeRecords, projectSnapshots, rawSnapshot, snapshotChanges } from '../src/lib/firebase/syncRecords.ts';

const cartKey = 'smakota-cart';
const initial = restoreCart({
  pantryStock: { milk: { quantity: 500, unit: 'ml' }, flour: { quantity: null, unit: null } },
  pantryDetails: {
    milk: { ingredientId: 'milk', name: null, expiresOn: '2026-12-13', openedOn: '2026-12-12', stock: { quantity: null, unit: null } },
    jam: { ingredientId: null, name: 'Варення', expiresOn: null, openedOn: null, stock: { quantity: 400, unit: 'g' } },
  },
});
const purchase = { source: 'store', id: 'milk', token: 'marked-once', pantryId: 'milk', amount: { value: 1000, unit: 'ml' } };
const transfer = { ...purchase, expiresOn: '2026-12-30' };
const now = new Date('2026-12-13T09:00:00Z');
const today = '2026-12-13';
const tomorrow = '2026-12-14';
const milkUsed = [{ pantryId: 'milk', amount: { value: 600, unit: 'ml' } }];
const buyMilk = (lots = legacyLots(initial)) =>
  transferPurchaseLots(lots, { milk: { quantity: 1 } }, [], [purchase], [transfer], ['purchase-a'], now);

test('transfers a fresh package as an independent lot and reload retains both terms', () => {
  const first = buyMilk();
  const lot = first.pantryLots['legacy-ingredient-milk'];
  assert.equal(lot.stock.quantity, 500);
  assert.equal(lot.openedOn, '2026-12-12');
  assert.equal(first.pantryLots['purchase-a'].acquiredOn, today);
  assert.equal(first.pantryLots['purchase-a'].expiresOn, '2026-12-30');
  const restored = readCart(rawSnapshot(withPantryLots(initial, first.pantryLots), 6));
  assert.equal(restored.pantryStock.milk.quantity, 1500);
  assert.equal(projectPantryLotStock(restored.pantryLots, tomorrow).milk.quantity, 1000);
  assert.equal(projectPantryLotStock(restored.pantryLots, tomorrow).flour.quantity, null);
  assert.equal(transferPurchaseLots(restored.pantryLots, first.entries, [], [purchase], [transfer], ['purchase-a'], now), null);
});

test('records FEFO deductions, reverses the exact lots, and preserves newer dates or rejects a changed quantity', () => {
  const { pantryLots: lots } = buyMilk();
  const preview = previewConsumption({}, milkUsed, { today, details: {}, lots });
  assert.deepEqual(preview.deductions.map(({ lotId, value, remaining }) => ({ lotId, value, remaining })), [
    { lotId: 'legacy-ingredient-milk', value: 500, remaining: null }, { lotId: 'purchase-a', value: 100, remaining: 900 },
  ]);
  assert.deepEqual(reverseLotConsumption(preview.pantryLots, preview.deductions), lots);
  const newer = structuredClone(preview.pantryLots);
  newer['purchase-a'].openedOn = tomorrow;
  assert.equal(reverseLotConsumption(newer, preview.deductions)['purchase-a'].openedOn, tomorrow);
  newer['purchase-a'].stock.quantity = 300;
  assert.equal(reverseLotConsumption(newer, preview.deductions), null);
  assert.equal(reverseLotConsumption(lots, preview.deductions), null);
  assert.equal(previewConsumption({}, milkUsed, { today: tomorrow, details: {}, lots }).deductions[0].lotId, 'purchase-a');
});

test('projects an interrupted cloud migration to legacy stock and switches after the manifest is complete', async () => {
  const before = { [cartKey]: rawSnapshot(initial, 5) };
  const { records } = await encodeRecords(before, '2026-12-07');
  const lots = legacyLotRecords(Object.fromEntries(records.map((record) => [record.id + '/' + record.collection, record])));
  assert.equal(lots.length, 3);
  const fingerprint = await pantryLotFingerprint(lots);
  assert.equal(await pantryLotFingerprint([...lots].reverse()), fingerprint);
  const data = { count: lots.length, fingerprint, complete: false, stockVersion: 0, detailsVersion: 0 };
  const marker = { collection: 'pantryMigration', id: 'main', data };
  const interrupted = readCart(projectSnapshots([...records, marker, lots[0]], before)[cartKey]);
  assert.equal(interrupted.pantryLots, null);
  assert.equal(interrupted.pantryStock.milk.quantity, 500);
  const complete = readCart(projectSnapshots([...records, { ...marker, data: { ...data, complete: true } }, ...lots], before)[cartKey]);
  assert.equal(complete.pantryLots['legacy-custom-jam'].name, 'Варення');
  assert.equal(complete.pantryLots['legacy-ingredient-flour'].stock.quantity, null);
  assert.equal(complete.pantryLots['legacy-ingredient-flour'].acquiredOn, null);
  assert.equal(complete.pantryLots['legacy-ingredient-milk'].openedOn, '2026-12-12');
  const after = { [cartKey]: rawSnapshot(withPantryLots(complete, buyMilk(complete.pantryLots).pantryLots), 6) };
  const delta = await snapshotChanges({ [cartKey]: rawSnapshot(complete, 6) }, after, '2026-12-07', cartKey);
  assert.deepEqual(delta.map(({ after }) => after?.collection), ['pantryLots']);
});

test('uses only eligible quantities for recipe matching and shopping after expiry', () => {
  const { pantryLots } = buyMilk();
  const recipe = { baseServings: 1, ingredients: [{ name: 'Молоко', pantryId: 'milk', amount: { value: 1100, unit: 'ml' } }],
    english: { ingredients: [{ name: 'Milk' }] } };
  const dated = { today: tomorrow, week: tomorrow, lots: Object.values(pantryLots) };
  const groceries = calculateGroceries([{ recipe, servings: 1, day: 'mon' }], projectPantryLotStock(pantryLots, tomorrow), null, dated);
  assert.equal(groceries.needs[0].shortage.value, 100);
});

test('flags a damaged guest lot map instead of importing its legacy compatibility totals', async () => {
  const snapshot = { [cartKey]: rawSnapshot({ ...initial, pantryLots: { malformed: { id: 'unrelated' } } }, 6) };
  const preview = await previewGuestImport(storedReader(snapshot), '2026-12-07');
  assert.equal(preview.inventory.length, 0);
  assert.ok(preview.issues.some(({ source }) => source === cartKey));
});
