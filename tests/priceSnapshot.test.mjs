import assert from 'node:assert/strict';
import test from 'node:test';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { mergePriceSnapshots, validatePriceSnapshot } from '../src/lib/priceSnapshot.ts';

const price = { name: 'Картопля', unit: '1 кг', priceUah: 20.15, url: 'https://example.org/catalog' };
const validate = (snapshot) => validatePriceSnapshot(snapshot, SUPERMARKETS, '2026-12-03');

test('merges updated prices while keeping the original dates and links of unchanged records', () => {
  const previous = validate({ checkedOn: '2026-12-01', stores: { atb: { potato: price }, metro: { potato: price } } });
  const next = validate({ checkedOn: '2026-12-02', stores: { atb: { potato: { ...price, priceUah: 19.5 } } } });
  const merged = mergePriceSnapshots(previous, next);
  assert.equal(merged.checkedOn, '2026-12-02');
  assert.equal(merged.stores.atb.potato.priceUah, 19.5);
  assert.equal(merged.stores.metro.potato.checkedOn, '2026-12-01');
  assert.equal(merged.stores.metro.potato.url, price.url);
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
