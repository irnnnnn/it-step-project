import assert from 'node:assert/strict';
import test from 'node:test';
import { INGREDIENTS } from '../src/data/ingredients.ts';
import { readGroceryPackage } from '../src/lib/measurementUnits.ts';
import { PRODUCT_REFERENCE_SEEDS } from '../src/data/products.ts';
import { HOME_PANTRY_ITEMS } from '../src/data/planner.ts';
import { localizePantryItem } from '../src/data/translations.ts';
import { rememberPantryItems } from '../src/data/pantryStock.ts';
import { getPantryAddSuggestions, groupPantryItems, searchPantryItems } from '../src/lib/pantryCatalog.ts';

test('searches every existing product by its Ukrainian or English label', () => {
  const ids = HOME_PANTRY_ITEMS.map(({ id }) => id);
  const legacyIds = PRODUCT_REFERENCE_SEEDS.slice(0, 244).map(({ ingredientId }) => ingredientId);
  assert.equal(new Set(legacyIds).size, 244);
  assert.ok(legacyIds.every((id) => ids.includes(id)));
  assert.ok(ids.includes('hake'));
  assert.ok(!ids.includes('water'));
  assert.equal(new Set(ids).size, ids.length);
  for (const language of ['uk', 'en']) {
    const groups = groupPantryItems(HOME_PANTRY_ITEMS, language);
    assert.equal(groups.length, 7);
    assert.deepEqual(new Set(groups.flatMap(({ items }) => items.map(({ id }) => id))), new Set(ids));
    for (const item of HOME_PANTRY_ITEMS) {
      const { label } = localizePantryItem(item, language);
      assert.ok(searchPantryItems(label).some(({ id }) => id === item.id), label);
    }
  }
});

test('finds synonyms, normalized word order and both languages within the chosen inventory', () => {
  const cases = [['бульба', 'potato'], ['КУРЯЧА ГРУДКА', 'chicken_fillet'], ['courgette', 'zucchini'],
    ['garbanzo', 'chickpeas'], ['олія оливкова', 'olive_oil'], ['ground-meat', 'minced_meat'], ['кунжутна паста', 'tahini'], ['мерлуза', 'hake'], ['soy sprouts', 'soybean_sprouts']];
  for (const [query, expected] of cases) assert.ok(searchPantryItems(query).some(({ id }) => id === expected), query);
  const stocked = HOME_PANTRY_ITEMS.filter(({ id }) => id === 'potato');
  assert.deepEqual(searchPantryItems('бульба', stocked), stocked);
  assert.deepEqual(searchPantryItems('куряча грудка', stocked), []);
});

test('shows recent and frequent items while covering the full catalog without duplicate suggestions', () => {
  const recentIds = rememberPantryItems(['milk', 'potato', 'apples'], ['milk', 'avocado', 'eggs', 'missing']);
  const { common, frequent, recent, remaining } = getPantryAddSuggestions(recentIds, { potato: 2, milk: 5, salt: 1 });
  assert.equal(common.length, 24);
  assert.deepEqual(frequent.map(({ id }) => id), ['milk', 'potato']);
  assert.deepEqual(recent.map(({ id }) => id), ['avocado', 'eggs', 'apples']);
  const choices = [...common, ...frequent, ...recent, ...remaining].map(({ id }) => id);
  assert.equal(choices.length, new Set(choices).size);
  assert.deepEqual(new Set(choices), new Set(HOME_PANTRY_ITEMS.map(({ id }) => id)));
  assert.equal(rememberPantryItems(HOME_PANTRY_ITEMS.map(({ id }) => id)).length, 24);
});

test('keeps the expanded catalog collapsed by default and finds colloquialisms, inflections and typos', () => {
  assert.equal(new Set(INGREDIENTS.map(({ id }) => id)).size, 501);
  assert.equal(getPantryAddSuggestions([], {}).common.length, 24);
  assert.ok(searchPantryItems('клубніка').some(({ id }) => id === 'strawberries'));
  assert.ok(searchPantryItems('вівсяного напою').some(({ id }) => id === 'oat_drink'));
  assert.ok(searchPantryItems('лохниа').some(({ id }) => id === 'blueberries'));
  assert.ok(searchPantryItems('oat milk').some(({ id }) => id === 'oat_drink'));
});

test('retains compatible package units and milk allergens for lactose-free products', () => {
  const milk = INGREDIENTS.find(({ id }) => id === 'lactose_free_milk');
  assert.ok(milk.allergens.includes('dairy'));
  assert.deepEqual(milk.typicalPackages[0], readGroceryPackage('1 л'));
});
