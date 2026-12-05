import assert from 'node:assert/strict';
import test from 'node:test';
import { addToPantry, previewConsumption, restoreCookingHistory, reverseConsumption } from '../src/lib/inventoryTransactions.ts';
import { getPurchasedItems, transferPurchases } from '../src/lib/purchaseTransfers.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { buildPriceCatalog } from '../src/data/products.ts';

test('deducts only compatible measured stock, including repeated ingredients and partial use', () => {
  const stock = { potato: { quantity: 0.6, unit: 'kg' }, oil: { quantity: null, unit: null }, carrot: { quantity: 2, unit: 'pcs' } };
  const preview = previewConsumption(stock, [
    { pantryId: 'potato', amount: { value: 350, unit: 'g' } },
    { pantryId: 'potato', amount: { value: 300, unit: 'g' } },
    { pantryId: 'carrot', amount: { value: 100, unit: 'g' } },
    { pantryId: 'oil', amount: { value: 2, unit: 'tbsp' } },
    { pantryId: 'onion', amount: null },
  ]);
  assert.deepEqual(preview.lines.map(({ deducted }) => deducted), [350, 250, 0, 0, 0]);
  assert.equal(preview.pantryStock.potato, undefined);
  assert.deepEqual(preview.pantryStock.oil, stock.oil);
  assert.deepEqual(preview.pantryStock.carrot, stock.carrot);
  assert.equal(stock.potato.quantity, 0.6);
  assert.deepEqual(reverseConsumption(preview.pantryStock, preview.deductions), stock);
  const afterOtherEdits = { ...preview.pantryStock, potato: { quantity: 100, unit: 'g' } };
  assert.equal(reverseConsumption(afterOtherEdits, preview.deductions).potato.quantity, 700);
  assert.equal(reverseConsumption({ ...afterOtherEdits, potato: { quantity: 2, unit: 'pcs' } }, preview.deductions), null);
});

test('adds store pack quantities exactly once and consumes only the matched receipt', () => {
  const product = SUPERMARKETS[0].products.find(({ pantryMatchId }) => pantryMatchId === 'potato');
  const entries = { potato: { quantity: 2, checkedId: 'receipt-1' }, carrot: { quantity: 1 } };
  const custom = [{ id: 'grain', name: 'Гречка', category: 'Інше', checked: true, checkedId: 'receipt-2', quantity: 2 }];
  const purchased = getPurchasedItems([{ product, checked: true, quantity: 2 }], entries, custom);
  const transfers = [
    { source: 'store', id: 'potato', token: 'receipt-1', pantryId: 'potato', amount: { value: 2000, unit: 'g' } },
    { source: 'custom', id: 'grain', token: 'receipt-2', pantryId: 'buckwheat', amount: { value: 0.5, unit: 'kg' } },
  ];
  const completed = transferPurchases({ potato: { quantity: 0.5, unit: 'kg' } }, entries, custom, purchased, transfers);
  assert.deepEqual(completed, { pantryStock: { potato: { quantity: 2.5, unit: 'kg' }, buckwheat: { quantity: 500, unit: 'g' } },
    entries: { carrot: { quantity: 1 } }, customItems: [] });
  const after = getPurchasedItems([], completed.entries, completed.customItems);
  assert.equal(transferPurchases(completed.pantryStock, completed.entries, completed.customItems, after, transfers), null);
  assert.equal(transferPurchases({}, entries, custom, purchased, [transfers[0], transfers[0]]), null);
  assert.equal(transferPurchases({}, entries, custom, purchased, [{ ...transfers[0], token: 'stale' }]), null);
  assert.equal(transferPurchases({}, entries, custom, purchased, [{ ...transfers[0], amount: { value: 2, unit: 'pcs' } }]), null);
});

test('validates restored cooking history and never mixes weight, volume, and counts', () => {
  const draft = { id: 'a', recipeId: 'ukrainian-borscht', cookedAt: '2026-12-03T10:00:00.000Z', servings: 4, rating: 5, note: 'Менше солі' };
  const used = { pantryId: 'potato', stockUnit: 'kg', value: 250, unit: 'g' };
  assert.deepEqual(restoreCookingHistory([{ ...draft, deductions: [used, { ...used, unit: 'ml' }], reversed: true }, draft, { ...draft, id: 'b', servings: 0 }]),
    [{ ...draft, deductions: [used], reversed: true }]);
  assert.equal(addToPantry({ oil: { quantity: 1, unit: 'l' } }, 'oil', { value: 25, unit: 'g' }), null);
  assert.equal(addToPantry({ oil: { quantity: 1, unit: 'l' } }, 'oil', { value: 2, unit: 'tbsp' }).oil.quantity, 1.03);
});

test('keeps prepared foods out of raw stock and requests measured quantities for reference packs', () => {
  const bulk = SUPERMARKETS.find(({ id }) => id === 'metro').products.find(({ pantryMatchId }) => pantryMatchId === 'white_beans');
  const reference = buildPriceCatalog('atb', 1, {}, '2026-12-05').find(({ pantryMatchId }) => pantryMatchId === 'pork_loin');
  const purchased = getPurchasedItems([bulk, reference].map((product) => ({ product, quantity: 1, checked: true })), {}, []);
  const [beans, loin] = purchased;
  assert.equal(beans.incompatibleForm, true);
  assert.equal(beans.amount, undefined);
  assert.equal(transferPurchases({}, {}, [], purchased, [{ source: 'store', id: beans.id, token: beans.token,
    pantryId: 'white_beans', amount: { value: 350, unit: 'g' } }]), null);
  assert.equal(loin.pantryId, 'pork_loin');
  assert.equal(loin.amount, undefined);
  assert.equal(transferPurchases({}, {}, [], purchased, [{ source: 'store', id: loin.id, token: loin.token,
    pantryId: 'pork_loin', amount: { value: 720, unit: 'g' } }]).pantryStock.pork_loin.quantity, 720);
});
