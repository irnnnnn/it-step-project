import assert from 'node:assert/strict';
import test from 'node:test';
import { CART_STORAGE_VERSION, restoreCart } from '../src/lib/cartStorage.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { finishShoppingTrip, getPurchasedItems, getUnpricedPurchaseRows } from '../src/lib/purchaseTransfers.ts';
import { getBasketNeeds, priceShoppingBasket } from '../src/lib/shoppingBasket.ts';
import { makePantryLot } from '../src/lib/pantryLots.ts';
import {
  actualPriceOf, addTrip, lineTotalKopecks, parseKopecks, priceBases, prunePrices, restoreActualPrices, restoreTrips,
  summarizeSpending, summarizeTrip, TRIP_LIMIT,
} from '../src/lib/shoppingTrips.ts';
import { encodeRecords, projectSnapshots, rawSnapshot, snapshotChanges } from '../src/lib/firebase/syncRecords.ts';
import { COOKBOOK_COLLECTIONS, isLateCollection, matchesUserDocument, PURCHASE_COLLECTIONS, signalCollection, SIGNAL_COLLECTIONS, SYNC_COLLECTIONS } from '../src/lib/firebase/userSchema.ts';

const week = '2026-12-07';
const now = new Date('2026-12-13T10:00:00.000Z');
const offer = (id, name, unit, priceUah) => ({ id, name, pantryMatchId: id, unit, priceUah, category: 'Бакалія та крупи' });
const store = { id: 'atb', products: [offer('rice', 'Рис', '500 г', 50), offer('milk', 'Молоко', '1 л', 40)] };
const rice = { recipe: { baseServings: 2, ingredients: [{ pantryId: 'rice', name: 'Рис', amount: { value: 600, unit: 'g' } }],
  english: { ingredients: [{ name: 'Rice' }] } }, servings: 2 };
const digest = (char) => char.repeat(64);

function basket(entries, pantry = {}) {
  const groceries = calculateGroceries([rice], pantry, store);
  const priced = priceShoppingBasket(store, getBasketNeeds(groceries.needs, entries, pantry), entries);
  return { rows: [...priced.priced.values()], missing: priced.missing };
}

test('parses prices typed by a person and computes the line total exactly once', () => {
  assert.equal(parseKopecks('45'), 4500);
  assert.equal(parseKopecks('45,9'), 4590);
  assert.equal(parseKopecks(' 1 045.99 '), 104599);
  for (const bad of ['', '-1', '4.555', 'abc', '1e3']) assert.equal(parseKopecks(bad), null, bad);
  assert.equal(parseKopecks('0'), 0);

  const purchase = { packages: 3, amount: { value: 1500, unit: 'g' } };
  assert.deepEqual(priceBases(purchase), ['line', 'pack', 'kg']);
  assert.deepEqual(priceBases({ packages: 1, amount: { value: 1000, unit: 'ml' } }), ['line', 'l']);
  assert.deepEqual(priceBases({ packages: null, amount: { value: 6, unit: 'piece' } }), ['line', 'piece']);
  // The whole-line price is taken as is; per-unit prices are multiplied once by the purchased quantity.
  assert.equal(lineTotalKopecks('line', 15000, purchase), 15000);
  assert.equal(lineTotalKopecks('pack', 5000, purchase), 15000);
  assert.equal(lineTotalKopecks('kg', 10000, purchase), 15000);
  assert.equal(lineTotalKopecks('l', 10000, purchase), null);
  assert.equal(lineTotalKopecks('piece', 1200, { amount: { value: 6, unit: 'piece' } }), 7200);
  assert.equal(lineTotalKopecks('pack', 5000, { packages: null }), null);
});

test('budget figures count unknown prices separately and never as zero', () => {
  const summary = summarizeSpending([
    { purchased: true, estimateKopecks: 5000, actualKopecks: 5600 },
    { purchased: true, estimateKopecks: 4000, actualKopecks: null },
    { purchased: true, estimateKopecks: null, actualKopecks: 2500 },
    { purchased: false, estimateKopecks: 3000, actualKopecks: null },
    { purchased: false, estimateKopecks: null, actualKopecks: null },
  ], 200);
  assert.equal(summary.lines, 5);
  assert.equal(summary.purchased, 3);
  assert.equal(summary.estimatedKopecks, 12000);
  assert.equal(summary.estimateUnknown, 2);
  assert.equal(summary.actualKopecks, 8100);
  assert.equal(summary.actualUnknown, 1);
  assert.equal(summary.compared, 1);
  assert.equal(summary.differenceKopecks, 600);
  assert.equal(summary.remainingKopecks, 3000);
  assert.equal(summary.remainingUnknown, 1);
  assert.equal(summary.budgetLeftKopecks, 20000 - 8100 - 3000);
  assert.equal(summary.budgetLeftPartial, true);
  const exact = summarizeSpending([{ purchased: true, estimateKopecks: 5000, actualKopecks: 0 }], 10);
  assert.equal(exact.actualUnknown, 0, 'an explicitly entered zero price is known');
  assert.equal(exact.budgetLeftPartial, false);
  assert.equal(exact.budgetLeftKopecks, 1000);
});

test('an existing list keeps its state after the update and new fields are validated', () => {
  const saved = { selectedStoreId: 'atb', entries: { rice: { quantity: 2, checkedQuantity: 2, checkedId: 'check-1' } },
    customItems: [{ id: 'soap', name: 'Мило', category: 'Інше', quantity: 1, checked: true, checkedId: 'check-2' }] };
  const restored = restoreCart(saved);
  assert.equal(restored.entries.rice.quantity, 2);
  assert.equal(restored.customItems[0].name, 'Мило');
  assert.deepEqual(restored.actualPrices, {});
  assert.deepEqual(restored.shoppingTrips, []);
  assert.equal(CART_STORAGE_VERSION, 6, 'the stored cart version is unchanged, so older tabs can still read it');

  const prices = restoreActualPrices({
    'store:rice': { token: 'check-1', basis: 'pack', priceKopecks: 4990, totalKopecks: 9980 },
    'custom:soap': { token: 'check-2', basis: 'line', priceKopecks: -1, totalKopecks: 0 },
    'other:x': { token: 't', basis: 'line', priceKopecks: 1, totalKopecks: 1 },
  });
  assert.deepEqual(Object.keys(prices), ['store:rice']);
  assert.equal(actualPriceOf(prices, { source: 'store', id: 'rice', token: 'check-1' }).totalKopecks, 9980);
  assert.equal(actualPriceOf(prices, { source: 'store', id: 'rice', token: 'check-3' }), undefined, 'a re-check needs a new price');
  assert.deepEqual(prunePrices(prices, [{ source: 'store', id: 'rice', token: 'other' }]), {});

  const trip = (id, completedAt) => ({ id, completedAt, purchasedOn: null, storeId: 'atb',
    items: [{ source: 'custom', pantryId: null, name: 'Мило', category: 'Інше', packages: 1, amount: null, totalKopecks: null, transferred: false }] });
  const trips = restoreTrips([trip(digest('a'), '2026-12-01T10:00:00.000Z'), trip(digest('b'), '2026-12-05T10:00:00.000Z'),
    trip(digest('a'), '2026-12-09T10:00:00.000Z'), { ...trip(digest('c'), 'yesterday') }]);
  assert.deepEqual(trips.map(({ id }) => id[0]), ['b', 'a']);
  assert.equal(addTrip(trips, trip(digest('b'), '2026-12-10T10:00:00.000Z')), null, 'the same trip is never recorded twice');
  const many = Array.from({ length: TRIP_LIMIT + 3 }, (_, index) => trip(index.toString(16).padStart(64, '0'), `2026-11-${String(index % 28 + 1).padStart(2, '0')}T10:00:00.000Z`));
  assert.equal(restoreTrips(many).length, TRIP_LIMIT);
});

test('finishing a trip adds independent lots, skips household goods, keeps unready lines and records actual prices', () => {
  const entries = { rice: { quantity: 2, checkedQuantity: 2, checkedUnit: '500 г', checkedId: 'check-rice' },
    milk: { quantity: 1, checkedQuantity: 1, checkedUnit: '1 л', checkedId: 'check-milk' } };
  const customItems = [
    { id: 'soap', name: 'Мило', category: 'Інше', quantity: 2, checked: true, checkedId: 'check-soap' },
    { id: 'herbs', name: 'Зелень з ринку', category: 'Овочі та зелень', quantity: 1, checked: true, checkedId: 'check-herbs' },
  ];
  const { rows, missing } = basket(entries);
  const unpriced = getUnpricedPurchaseRows(missing, {}, week, 'atb');
  const purchased = getPurchasedItems(rows, entries, customItems, unpriced);
  assert.deepEqual(purchased.map(({ source, id }) => `${source}:${id}`).sort(), ['custom:herbs', 'custom:soap', 'store:milk', 'store:rice']);
  const existing = makePantryLot('rice-old', { ingredientId: 'rice', name: null }, { quantity: 300, unit: 'g' }, null, new Date('2026-12-01T10:00:00.000Z'));
  const lots = { 'rice-old': existing };
  const prices = { 'store:rice': { token: 'check-rice', basis: 'pack', priceKopecks: 5200, totalKopecks: 10400 },
    'custom:soap': { token: 'check-soap', basis: 'line', priceKopecks: 3500, totalKopecks: 3500 } };
  const transfers = [{ source: 'store', id: 'rice', token: 'check-rice', pantryId: 'rice', amount: { value: 950, unit: 'g' }, expiresOn: '2027-06-01' }];
  const skipped = [{ source: 'custom', id: 'soap', token: 'check-soap' }, { source: 'store', id: 'milk', token: 'check-milk' }];
  const input = { lots, entries, customItems, prices, trips: [], purchased, rows, unpriced, usePantry: true, transfers, skipped,
    lotIds: ['purchase-rice'], tripId: digest('d'), purchasedOn: '2026-12-12', storeId: 'atb', now };
  const result = finishShoppingTrip(input);

  assert.deepEqual(Object.keys(result.pantryLots).sort(), ['purchase-rice', 'rice-old']);
  assert.deepEqual(result.pantryLots['rice-old'], existing, 'the lot already in the fridge is unchanged');
  assert.deepEqual(result.pantryLots['purchase-rice'].stock, { quantity: 950, unit: 'g' }, 'the actual amount is kept');
  assert.equal(result.pantryLots['purchase-rice'].acquiredOn, '2026-12-12');
  assert.equal(result.pantryLots['purchase-rice'].expiresOn, '2027-06-01');
  assert.equal(Object.values(result.pantryLots).some(({ name }) => name === 'Мило'), false, 'household goods stay out of the pantry');
  assert.deepEqual(result.customItems.map(({ id }) => id), ['herbs'], 'an unready line stays on the list');
  assert.equal(result.entries.rice, undefined);
  assert.equal(result.entries.milk, undefined);
  assert.deepEqual(result.actualPrices, {}, 'prices of finished lines move into history');

  const [trip] = result.shoppingTrips;
  assert.equal(trip.purchasedOn, '2026-12-12');
  assert.deepEqual(trip.items.map(({ name, transferred, totalKopecks }) => [name, transferred, totalKopecks]).sort(), [
    ['Мило', false, 3500], ['Молоко', false, null], ['Рис', true, 10400],
  ].sort());
  assert.deepEqual(summarizeTrip(trip), { totalKopecks: 13900, unknownPrices: 1, transferred: 1, status: 'partial' });

  // A repeated click, reload or replay of the same finish is recognised and adds nothing.
  const repeated = { ...input, lots: result.pantryLots, trips: result.shoppingTrips };
  assert.equal(finishShoppingTrip(repeated), 'duplicate');
  assert.equal(finishShoppingTrip({ ...input, lots: result.pantryLots }), 'duplicate', 'an existing purchase lot also blocks a second transfer');
  // A line that was unchecked or re-checked meanwhile is not finished.
  assert.equal(finishShoppingTrip({ ...input, transfers: [{ ...transfers[0], token: 'stale' }] }), null);
  assert.equal(finishShoppingTrip({ ...input, skipped: [...skipped, skipped[0]] }), null);
  assert.equal(finishShoppingTrip({ ...input, purchasedOn: '2026-13-01' }), null);
  assert.equal(finishShoppingTrip({ ...input, transfers: [], skipped: [] }), null);
  // An amount of another kind is refused: grams of rice cannot become millilitres.
  assert.equal(finishShoppingTrip({ ...input, transfers: [{ ...transfers[0], amount: { value: 1, unit: 'l' } }] }), null);
});

test('an unchecked line is never transferred and a skipped menu purchase still covers its need', () => {
  const entries = { rice: { quantity: 2, basis: '600/g', checkedQuantity: 2, checkedUnit: '500 г', checkedId: 'check-rice' } };
  const { rows, missing } = basket(entries);
  const purchased = getPurchasedItems(rows, entries, [], []);
  const base = { lots: {}, entries, customItems: [], prices: {}, trips: [], purchased, rows, unpriced: [], usePantry: true,
    lotIds: [], tripId: digest('e'), purchasedOn: null, storeId: 'atb', now };
  assert.equal(finishShoppingTrip({ ...base, transfers: [], skipped: [{ source: 'store', id: 'milk', token: 'x' }] }), null);
  const result = finishShoppingTrip({ ...base, transfers: [], skipped: [{ source: 'store', id: 'rice', token: 'check-rice' }] });
  assert.deepEqual(result.pantryLots, {}, 'nothing reaches the pantry without a transfer');
  assert.deepEqual(result.entries.rice, { quantity: 0, basis: '600/g', fulfilled: true });
  assert.deepEqual([...result.fulfilled], ['rice']);
  const after = basket(result.entries);
  assert.equal(after.rows.length + after.missing.length, 0, 'the bought menu need does not come back');
  assert.equal(missing.length, 0);
});

test('prices and history sync as separate records under the shopping signal and round-trip to another device', async () => {
  assert.equal(signalCollection('shoppingPurchases'), 'shoppingItems');
  assert.equal(signalCollection('shoppingTrips'), 'shoppingItems');
  assert.equal(signalCollection('shoppingTripItems'), 'shoppingItems');
  assert.equal(SIGNAL_COLLECTIONS.length, 17, 'the signal document keeps its shape for older clients');
  const trip = { id: digest('f'), completedAt: '2026-12-12T09:30:00.000Z', purchasedOn: '2026-12-12', storeId: 'silpo', items: [
    { source: 'store', pantryId: 'rice', name: 'Рис', category: 'Бакалія та крупи', packages: 2, amount: { value: 1000, unit: 'g' }, totalKopecks: 10400, transferred: true },
    { source: 'custom', pantryId: null, name: 'Мило', category: 'Інше', packages: 1, amount: null, totalKopecks: null, transferred: false },
  ] };
  const cart = { selectedStoreId: 'silpo', entries: { potato: { quantity: 1, amount: { value: 1000, unit: 'g' }, checkedQuantity: 1, checkedId: 'check-2' } },
    customItems: [{ id: 'buy-1', name: 'Spices', category: 'Інше', quantity: 2, checked: true, checkedId: 'check-1' }],
    actualPrices: { 'custom:buy-1': { token: 'check-1', basis: 'pack', priceKopecks: 2500, totalKopecks: 5000 } }, shoppingTrips: [trip] };
  const snapshots = { 'smakota-cart': rawSnapshot(cart, 6),
    'smakota-planner': rawSnapshot({ menuWeek: week, legacyMenuWeek: week, menuEntries: [] }, 4) };
  const { records, issues } = await encodeRecords(snapshots, week);
  assert.deepEqual(issues, []);
  const shopping = records.filter(({ collection }) => ['shoppingPurchases', 'shoppingTrips', 'shoppingTripItems'].includes(collection));
  assert.deepEqual(shopping.map(({ collection }) => collection).sort(), ['shoppingPurchases', 'shoppingTripItems', 'shoppingTripItems', 'shoppingTrips']);
  assert.ok(shopping.every(matchesUserDocument));
  const projected = JSON.parse(projectSnapshots(records, {})['smakota-cart']).data;
  assert.deepEqual(projected.actualPrices, cart.actualPrices);
  assert.deepEqual(projected.shoppingTrips, [trip]);
  // A trip whose items have not all arrived is not shown half-complete.
  const partial = JSON.parse(projectSnapshots(records.filter((record) => !(record.collection === 'shoppingTripItems' && record.data.position === 1)), {})['smakota-cart']).data;
  assert.deepEqual(partial.shoppingTrips, []);
  // An offline price edit is an ordinary queued change of one record.
  const edited = { ...cart, actualPrices: { 'custom:buy-1': { token: 'check-1', basis: 'line', priceKopecks: 4800, totalKopecks: 4800 } } };
  const changes = await snapshotChanges(snapshots, { ...snapshots, 'smakota-cart': rawSnapshot(edited, 6) }, week, 'smakota-cart');
  assert.deepEqual(changes.map(({ after }) => after.collection), ['shoppingPurchases']);
  assert.equal(changes[0].after.data.totalKopecks, 4800);
  assert.equal(matchesUserDocument({ collection: 'shoppingTripItems', id: 'abc', data: { ...shopping.find(({ collection }) => collection === 'shoppingTripItems').data, unit: null } }), false);
});

test('shopping and cookbook collections from parallel stages coexist and tolerate older deployed rules', () => {
  for (const name of [...PURCHASE_COLLECTIONS, ...COOKBOOK_COLLECTIONS]) {
    assert.ok(SYNC_COLLECTIONS.includes(name), `${name} is synchronized`);
    assert.ok(isLateCollection(name), `${name} first read tolerates rules deployed before it existed`);
  }
  assert.equal(new Set(SYNC_COLLECTIONS).size, SYNC_COLLECTIONS.length, 'no collection is listed twice');
  for (const name of PURCHASE_COLLECTIONS) assert.equal(signalCollection(name), 'shoppingItems');
  for (const name of COOKBOOK_COLLECTIONS) assert.equal(signalCollection(name), 'collections');
  for (const name of SIGNAL_COLLECTIONS) assert.ok(!isLateCollection(name), `${name} is required by every deployed rules version`);
});
