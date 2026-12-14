import assert from 'node:assert/strict';
import test from 'node:test';
import {
  confirmStockPurchase, DOUBLE_TAP_MS, isAccidentalSecondTap, isStockPurchaseConfirmed, readStockConfirmations,
  unknownStockSignature, writeStockConfirmations,
} from '../src/lib/shoppingStockStatus.ts';
import { calculateGroceries } from '../src/lib/groceryRequirements.ts';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';

const lot = (id, quantity, extra = {}) => ({ id, ingredientId: 'potato', name: null,
  stock: quantity === null ? { quantity: null, unit: null } : { quantity, unit: 'g' },
  acquiredOn: null, expiresOn: null, openedOn: null, createdAt: null, updatedAt: null, note: null, ...extra });

test('the unknown-stock signature covers only active lots without an amount', () => {
  assert.equal(unknownStockSignature(undefined), '');
  assert.equal(unknownStockSignature([lot('a', 300)]), '');
  assert.equal(unknownStockSignature([lot('b', null), lot('a', null), lot('c', 200)]), 'a|b');
  assert.equal(unknownStockSignature([lot('a', 300, { depleted: true }), lot('b', null)]), 'b');
});

test('a confirmation holds only for the lots it was given for', () => {
  const confirmed = confirmStockPurchase({}, 'potato', 'a');
  assert.equal(isStockPurchaseConfirmed(confirmed, 'potato', 'a'), true);
  assert.equal(isStockPurchaseConfirmed(confirmed, 'potato', 'a|b'), false, 'a new unknown lot asks again');
  assert.equal(isStockPurchaseConfirmed(confirmed, 'carrot', 'a'), false);
  assert.equal(isStockPurchaseConfirmed(confirmed, 'potato', ''), false, 'no unknown lots, nothing to confirm');
  assert.deepEqual(confirmStockPurchase(confirmed, 'carrot', ''), confirmed);
});

test('stored confirmations are read defensively and stay bounded', () => {
  const raw = writeStockConfirmations({ potato: 'a', carrot: 'b' });
  assert.deepEqual(readStockConfirmations(raw), { potato: 'a', carrot: 'b' });
  for (const damaged of [null, '', '{', '[]', '{"version":2,"data":{"potato":"a"}}', '{"version":1,"data":[]}'])
    assert.deepEqual(readStockConfirmations(damaged), {});
  assert.deepEqual(readStockConfirmations('{"version":1,"data":{"potato":"a","bad id!":"x","carrot":5,"onion":""}}'), { potato: 'a' });
  let many = {};
  for (let index = 0; index < 260; index++) many = confirmStockPurchase(many, `item${index}`, 'x');
  assert.equal(Object.keys(many).length, 200);
  assert.equal(many.item259, 'x', 'the newest confirmation is kept');
});

test('an unknown amount at home is never counted as enough', () => {
  const recipe = PLANNER_RECIPES.find(({ id }) => id === 'roasted-chicken-potatoes');
  assert.ok(recipe);
  const potato = recipe.ingredients.find(({ pantryId, ingredientId }) => (ingredientId ?? pantryId) === 'potato');
  assert.ok(potato, 'the recipe uses potatoes');
  const dated = (lots) => ({ today: '2026-12-13', week: '2026-12-14', lots });
  const select = [{ recipe, servings: 4, day: 'mon' }];
  const unknown = calculateGroceries(select, { potato: { quantity: null, unit: null } }, null, dated([lot('home', null)]));
  const need = unknown.needs.find(({ pantryId }) => pantryId === 'potato');
  assert.equal(need.unknownStock, true);
  assert.equal(need.shortage.value, need.required.value, 'the full amount is still bought');
  // Giving the amount recalculates the need from the same lot.
  const known = calculateGroceries(select, { potato: { quantity: 100, unit: 'g' } }, null, dated([lot('home', 100)]));
  const after = known.needs.find(({ pantryId }) => pantryId === 'potato');
  assert.equal(after.unknownStock, undefined);
  assert.equal(after.shortage.value, Math.max(0, need.required.value - 100));
  // An expired unknown lot does not count as stock at home.
  const expired = calculateGroceries(select, { potato: { quantity: null, unit: null } }, null,
    dated([lot('old', null, { expiresOn: '2026-12-01' })]));
  assert.equal(expired.needs.find(({ pantryId }) => pantryId === 'potato').unknownStock, undefined);
});

test('only the very next press at the same point counts as an accidental second tap', () => {
  const first = { x: 40, y: 300, sequence: 7 };
  assert.equal(DOUBLE_TAP_MS > 0 && DOUBLE_TAP_MS <= 500, true, 'the window is short enough for deliberate taps');
  assert.equal(isAccidentalSecondTap(null, first), false, 'no recent tap: the window has closed');
  assert.equal(isAccidentalSecondTap(first, { x: 42, y: 304, sequence: 8 }), true, 'the next line slid under the finger');
  assert.equal(isAccidentalSecondTap(first, { x: 40, y: 380, sequence: 8 }), false, 'a quick tap on another line');
  assert.equal(isAccidentalSecondTap(first, { x: 40, y: 300, sequence: 10 }), false, 'other presses or keys came in between');
});
