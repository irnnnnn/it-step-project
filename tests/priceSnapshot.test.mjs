import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPriceCatalog, getRecordedOffers } from '../src/data/products.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { mergePriceSnapshots, validatePriceSnapshot } from '../src/lib/priceSnapshot.ts';

const price = { name: 'Картопля', unit: '1 кг', priceUah: 20.15, url: 'https://www.atbmarket.com/odesa/catalog/289-ovochi' };
const metroPrice = { ...price, url: 'https://zakaz.ua/uk/odesa/vegetables-zakaz/store_metro/' };
const validate = (snapshot) => validatePriceSnapshot(snapshot, SUPERMARKETS, '2026-12-03');

test('merges updated prices while keeping the original dates and links of unchanged records', () => {
  const previous = validate({ checkedOn: '2026-12-01', stores: { atb: { potato: price }, metro: { potato: metroPrice } } });
  const next = validate({ checkedOn: '2026-12-02', stores: { atb: { potato: { ...price, priceUah: 19.5 } } } });
  const merged = mergePriceSnapshots(previous, next);
  assert.equal(merged.checkedOn, '2026-12-02');
  assert.equal(merged.stores.atb.potato.priceUah, 19.5);
  assert.equal(merged.stores.metro.potato.checkedOn, '2026-12-01');
  assert.equal(merged.stores.metro.potato.url, metroPrice.url);
  assert.throws(() => mergePriceSnapshots(merged, previous), /Older verification date/);
});

test('rejects invalid dates, packs, source links and product identifiers', () => {
  assert.throws(() => validate({ checkedOn: '2026-11-31', stores: {} }), /calendar date/);
  assert.throws(() => validate({ checkedOn: '2027-01-01', stores: {} }), /future/);
  for (const row of [{ ...price, unit: 'package' }, { ...price, url: 'javascript:alert(1)' }, { ...price, priceUah: -5 }]) {
    assert.throws(() => validate({ checkedOn: '2026-12-02', stores: { atb: { potato: row } } }));
  }
  assert.throws(() => validate({ checkedOn: '2026-12-02', stores: { atb: { bogus: price } } }), /Unknown product/);
});


test('keeps dated offers separate from reference prices and switches away from expired promotions', () => {
  const findButter = (date) => buildPriceCatalog('fozzy', 0.94, {}, date).find(({ pantryMatchId }) => pantryMatchId === 'butter');
  const current = findButter('2026-12-03');
  const expired = findButter('2026-12-04');
  assert.equal(current.price.status, 'verified');
  assert.equal(current.price.asOf, '2026-12-01');
  assert.equal(current.price.source.kind, 'aggregator');
  assert.equal(current.price.region, 'UA-51-odesa');
  assert.equal(current.package.amount.value, 180);
  assert.equal(expired.retailProduct.identity, 'reference');
  assert.equal(expired.price.status, 'estimate');
  assert.equal(expired.price.asOf, null);
  assert.equal(expired.priceSource, undefined);
  assert.equal(getRecordedOffers('fozzy').get('butter').price.validThrough, '2026-12-03');
});

test('rejects estimated prices, other regions and mismatched retail sources', () => {
  const stores = { atb: { potato: price } };
  const checkedOn = '2026-12-02';
  assert.throws(() => validate({ checkedOn, stores, status: 'estimate' }), /Only verified/);
  assert.throws(() => validate({ checkedOn, stores, region: 'UA-30-kyiv' }), /region/);
  assert.throws(() => validate({ checkedOn, stores: { metro: { potato: price } } }), /source/);
  const wrongCity = { ...metroPrice, url: metroPrice.url.replace('/odesa/', '/kyiv/') };
  assert.throws(() => validate({ checkedOn, stores: { metro: { potato: wrongCity } } }), /source/);
});

test('stores a verified brand on the retail product independently from the ingredient, pack and price', () => {
  const exact = getRecordedOffers('atb').get('whipping_cream');
  assert.equal(exact.product.ingredientId, 'whipping_cream');
  assert.equal(exact.product.brandId, 'laciata');
  assert.deepEqual(exact.package.amount, { value: 250, unit: 'ml' });
  assert.equal(exact.price.asOf, '2026-12-05');
  const reference = buildPriceCatalog('silpo', 1, {}, '2026-12-05').find(({ pantryMatchId }) => pantryMatchId === 'whipping_cream');
  assert.equal(reference.retailProduct.brandId, undefined);
  assert.equal(reference.price.status, 'estimate');
  assert.throws(() => validate({ checkedOn: '2026-12-02', stores: { atb: { potato: { ...price, brandId: 'made_up' } } } }), /Unknown brand/);
});
