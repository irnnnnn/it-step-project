import assert from 'node:assert/strict';
import test from 'node:test';
import { compareShoppingBaskets, getBasketNeeds, getCheckedOfferId, getPackAmount, getPackRemainder, getPurchaseBasis, getUnitPrice, optimizeBasketAcrossStores, priceShoppingBasket } from '../src/lib/shoppingBasket.ts';

const amount = (value, unit = 'g') => ({ value, unit });
const need = (pantryId, required, short = required, unit = 'g') => ({
  pantryId, required: amount(required, unit), shortage: amount(short, unit),
});
const offer = (id, unit, priceUah, checked = false) => ({
  id, pantryMatchId: id, unit, priceUah,
  ...(checked ? { priceSource: { checkedOn: '2026-12-01', url: 'https://example.org/item' } } : {}),
});
const store = (id, products) => ({ id, products });

test('prices the same shortage at each store, rounded to its own packages', () => {
  const needs = getBasketNeeds([need('rice', 1050, 850)], {}, {});
  const a = store('atb', [offer('rice', '1 кг', 100, true)]);
  const b = store('metro', [offer('rice', '250 г', 23)]);
  const result = compareShoppingBaskets([a, b], needs, {});
  assert.equal(result.cheapestUah, 92);
  assert.equal(result.comparableCount, 1);
  assert.deepEqual(result.quotes.map(({ totalUah, referenceCount }) => [totalUah, referenceCount]), [[100, 0], [92, 1]]);
  assert.equal(result.quotes[0].lastCheckedOn, '2026-12-01');
  assert.equal(result.quotes[1].lastCheckedOn, undefined);
  const [priced] = priceShoppingBasket(b, needs, {}).priced.values();
  assert.equal(priced.quantity, 4);
  assert.deepEqual(priced.requested, amount(850));
  assert.deepEqual(priced.planned.need.required, amount(1050));
  assert.deepEqual(priced.planned.pack, amount(250));
});

test('keeps a manually chosen amount and checked state tied to compatible packages', () => {
  const entries = { rice: { quantity: 2, amount: getPackAmount('500 г', 2), checkedQuantity: 2, checkedUnit: '500 г' } };
  const basket = getBasketNeeds([], entries, {});
  const first = store('atb', [offer('rice', '500 г', 60)]);
  const second = store('metro', [offer('rice', '2 кг', 180)]);
  const third = store('silpo', [offer('rice', '1 л', 30)]);
  const [original] = priceShoppingBasket(first, basket, entries).priced.values();
  const [switched] = priceShoppingBasket(second, basket, entries).priced.values();
  assert.equal(original.checked, true);
  assert.equal(switched.checked, false);
  assert.equal(switched.quantity, 1);
  assert.deepEqual(switched.requested, amount(1000));
  assert.equal(priceShoppingBasket(third, basket, entries).missing.length, 1);
});

test('carries a recipe quantity override between stores and drops it when the shortage changes', () => {
  const originalNeed = need('rice', 550, 350);
  const removed = { rice: { quantity: 0, basis: getPurchaseBasis(originalNeed) } };
  assert.equal(getBasketNeeds([originalNeed], removed, {}).length, 0);
  const updated = getBasketNeeds([need('rice', 550, 450)], removed, {});
  assert.deepEqual(updated[0].amount, amount(450));
  const edited = { rice: { quantity: 1, amount: amount(300), basis: getPurchaseBasis(originalNeed) } };
  const basket = getBasketNeeds([originalNeed], edited, {});
  const [price] = priceShoppingBasket(store('atb', [offer('rice', '200 г', 24)]), basket, edited).priced.values();
  assert.equal(price.quantity, 2);
  assert.deepEqual(price.requested, amount(300));
  assert.deepEqual(price.planned.need.shortage, amount(350));
});

test('ranks full baskets ahead of partial ones and falls back to identical subsets', () => {
  const basket = getBasketNeeds([need('rice', 100), need('milk', 250, 250, 'ml'), need('cucumber', 100)], {}, {});
  const a = store('atb', [offer('rice', '1 кг', 20), offer('milk', '1 л', 40), offer('cucumber', '1 кг', 30)]);
  const b = store('silpo', [offer('rice', '1 кг', 25), offer('milk', '1 л', 30), offer('cucumber', '1 кг', 15)]);
  const c = store('metro', [offer('rice', '1 кг', 1)]);
  const complete = compareShoppingBaskets([a, b, c], basket, {});
  assert.equal(complete.cheapestUah, 70);
  assert.equal(complete.quotes[2].comparableUah, null);
  const partial = compareShoppingBaskets([a, c], basket, {});
  assert.equal(partial.usingCommonSubset, true);
  assert.equal(partial.comparableCount, 1);
  assert.deepEqual(partial.quotes.map(({ comparableUah }) => comparableUah), [20, 1]);
  assert.deepEqual(partial.quotes.map(({ complete, coveredCount }) => [complete, coveredCount]), [[true, 3], [false, 1]]);
  assert.equal(partial.cheapestUah, null);
  assert.equal(compareShoppingBaskets([c, store('varus', [])], basket, {}).cheapestUah, null);
});

test('labels unit prices for weight, volume and piece counts', () => {
  assert.deepEqual(getUnitPrice(offer('rice', '750 г', 45)), { priceUah: 60, unit: 'kg' });
  assert.deepEqual(getUnitPrice(offer('milk', '0,5 л', 30)), { priceUah: 60, unit: 'l' });
  assert.deepEqual(getUnitPrice(offer('eggs', '10 шт.', 70)), { priceUah: 7, unit: 'piece' });
});

test('refuses to rank pack-count-only carts with different effective quantities', () => {
  const entries = { rice: { quantity: 2 } };
  const basket = getBasketNeeds([], entries, {});
  const a = store('atb', [offer('rice', '1 кг', 100, true)]);
  const b = store('metro', [offer('rice', '250 г', 23, true)]);
  assert.equal(compareShoppingBaskets([a, b], basket, entries).cheapestUah, null);
});

test('optimizes fully checked lines with a store limit and user-entered travel costs', () => {
  const needs = getBasketNeeds([need('rice', 1000), need('eggs', 5, 5, 'piece')], {}, {});
  const a = store('atb', [offer('rice', '1 кг', 50, true), offer('eggs', '10 шт.', 100, true)]);
  const b = store('metro', [offer('rice', '400 г', 30, true), offer('eggs', '5 шт.', 50, true)]);
  const cheapEstimate = store('varus', [offer('rice', '1 кг', 2), offer('eggs', '5 шт.', 2)]);
  const comparison = compareShoppingBaskets([a, b, cheapEstimate], needs, {});
  const split = optimizeBasketAcrossStores(comparison, 2, 5);
  assert.equal(split.totalUah, 110);
  assert.deepEqual([...split.groups.keys()], ['atb', 'metro']);
  assert.equal(optimizeBasketAcrossStores(comparison, 1, 5).totalUah, 145);
  assert.equal(optimizeBasketAcrossStores(comparison, 2, 45).groups.size, 1);
  assert.equal(optimizeBasketAcrossStores(comparison, 2, -1), null);
  assert.equal(optimizeBasketAcrossStores(compareShoppingBaskets([cheapEstimate], needs, {}), 2, 0), null);
});

test('calculates leftover quantity in the matching pack family only', () => {
  assert.deepEqual(getPackRemainder(amount(200), amount(1000), 1), amount(800));
  assert.deepEqual(getPackRemainder(amount(600), amount(250), 3), amount(150));
  assert.equal(getPackRemainder(amount(200, 'ml'), amount(1000), 1), null);
});

test('keeps unquantified ingredients visible unless stocked or explicitly added', () => {
  const salt = { pantryId: 'salt', required: null, shortage: null };
  const water = { ...need('ingredient:water', 100), label: { uk: 'Вода', en: 'Water' } };
  assert.equal(getBasketNeeds([salt, water], {}, {}).length, 1);
  assert.equal(getBasketNeeds([salt], {}, { salt: { quantity: 2, unit: 'g' } }).length, 0);
  const basket = getBasketNeeds([salt], { salt: { quantity: 1, amount: amount(1000) } }, {});
  assert.equal(basket.length, 1);
  assert.deepEqual(basket[0].amount, amount(1000));
});

test('keeps a positive quantity edited in the basket when pantry stock changes or covers the recipe', () => {
  const withPantry = need('rice', 550, 350);
  const entry = { rice: { quantity: 2, amount: amount(900), basis: getPurchaseBasis(withPantry) } };
  assert.deepEqual(getBasketNeeds([need('rice', 550)], entry, {})[0].amount, amount(900));
  assert.deepEqual(getBasketNeeds([need('rice', 550, 0)], entry, { rice: { quantity: 550, unit: 'g' } })[0].amount, amount(900));
  assert.equal(getBasketNeeds([need('rice', 1050)], entry, {})[0].amount.value, 1050);
});

test('counts quantity-only legacy basket entries once when the same ingredient is planned', () => {
  const prices = store('atb', [offer('rice', '500 г', 25)]);
  const entries = { rice: { quantity: 2 } };
  const needs = getBasketNeeds([need('rice', 630, 530)], entries, {});
  const basket = priceShoppingBasket(prices, needs, entries);
  assert.equal(basket.priced.size, 1);
  assert.equal([...basket.priced.values()][0].lineTotalUah, 50);
});

test('keeps the unpriceable requirement visible without adding its already-priced pack twice', () => {
  const rice = store('atb', [offer('rice', '500 г', 25)]);
  const entries = { rice: { quantity: 2, amount: amount(1000) } };
  const needs = getBasketNeeds([need('rice', 630), need('rice', 50, 50, 'ml')], entries, {});
  const basket = priceShoppingBasket(rice, needs, entries);
  assert.equal(basket.priced.size, 1);
  assert.equal([...basket.priced.values()][0].lineTotalUah, 50);
  assert.deepEqual(basket.missing.map(({ key }) => key), ['rice:ml']);
});

test('binds a purchase mark to the original store and offer even with the same pack size', () => {
  const first = offer('rice-first', '500 г', 60);
  const second = offer('rice-second', '500 г', 55);
  first.pantryMatchId = second.pantryMatchId = 'rice';
  const entries = { rice: { quantity: 1, amount: amount(500), checkedQuantity: 1, checkedUnit: '500 г',
    checkedOfferId: getCheckedOfferId('atb', first) } };
  const needs = getBasketNeeds([], entries, {});
  assert.equal([...priceShoppingBasket(store('atb', [first]), needs, entries).priced.values()][0].checked, true);
  assert.equal([...priceShoppingBasket(store('metro', [second]), needs, entries).priced.values()][0].checked, false);
  assert.equal([...priceShoppingBasket(store('atb', [second]), needs, entries).priced.values()][0].checked, false);
});
