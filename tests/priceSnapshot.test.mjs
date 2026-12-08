import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPriceCatalog, getRecordedOffers } from '../src/data/products.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { getPriceImportReview, getRecordedPriceStatus, mergePriceSnapshots, validatePriceSnapshot } from '../src/lib/priceSnapshot.ts';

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

test('expires old observations and retains the dated record alongside the reference estimate', () => {
  const observed = getRecordedOffers('atb').get('whipping_cream').price;
  assert.equal(getRecordedPriceStatus(observed, '2026-12-19'), 'verified');
  assert.equal(getRecordedPriceStatus(observed, '2026-12-20'), 'stale');
  const fallback = buildPriceCatalog('atb', 1, {}, '2026-12-20').find(({ pantryMatchId }) => pantryMatchId === 'whipping_cream');
  assert.equal(fallback.price.status, 'estimate');
  assert.equal(fallback.lastRecordedPrice.asOf, observed.asOf);
  assert.equal(fallback.price.asOf, null);
});

test('preserves promotion evidence and excludes promotions with unverified eligibility', () => {
  const row = { ...price, validThrough: '2026-12-05', regularPriceUah: 25, promotionTerms: 'З карткою магазину' };
  const input = { checkedOn: '2026-12-02', stores: { atb: { potato: row } } };
  assert.equal(validate(input).stores.atb.potato.regularPriceUah, 25);
  assert.throws(() => validate({ ...input, stores: { atb: { potato: { ...row, regularPriceUah: 10 } } } }), /regular price/);
  assert.throws(() => validate({ ...input, stores: { atb: { potato: { ...row, currency: 'USD' } } } }), /currency/);
  const record = { status: 'verified', asOf: '2026-12-02', validThrough: row.validThrough, promotion: { terms: row.promotionTerms } };
  assert.equal(getRecordedPriceStatus(record, '2026-12-02'), 'conditional');
  assert.equal(getRecordedPriceStatus(record, '2026-12-06'), 'expired');
});

test('requires review for an anomalous normalized price and leaves the existing observation intact', () => {
  const existing = validate({ checkedOn: '2026-12-01', stores: { atb: { potato: price } } });
  const checkedOn = '2026-12-02';
  const row = { ...price, name: '  Картопля   фасована ', unit: '100 г' };
  const pending = validate({ checkedOn, stores: { atb: { potato: row } } });
  assert.deepEqual(getPriceImportReview(existing, pending), ['atb/potato']);
  assert.equal(existing.stores.atb.potato.unit, '1 кг');
  const confirmed = validate({ checkedOn, stores: { atb: { potato: { ...row, reviewNote: 'Verified the new pack' } } } });
  assert.deepEqual(getPriceImportReview(existing, confirmed), []);
  assert.equal(mergePriceSnapshots(existing, confirmed).stores.atb.potato.name, 'Картопля фасована');
});

test('requires permission for new restricted-source observations and preserves existing observations', () => {
  const snapshot = { checkedOn: '2026-12-02', stores: { atb: { potato: price } } };
  assert.equal(validate(snapshot).stores.atb.potato.priceUah, price.priceUah);
  assert.throws(() => validatePriceSnapshot(snapshot, SUPERMARKETS, '2026-12-03', true), /source permission/);
  snapshot.stores.atb.potato = { ...price, permissionReference: 'Internal reference to written permission' };
  assert.equal(validatePriceSnapshot(snapshot, SUPERMARKETS, '2026-12-03', true).stores.atb.potato.permissionReference,
    'Internal reference to written permission');
});
