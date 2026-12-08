import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';
import { ingredientSubstitutionRules } from '../src/data/ingredientSubstitutionRules.ts';
import { calculateGroceries, createGroceryCalculator } from '../src/lib/groceryRequirements.ts';
import { convertInventoryQuantity, previewConsumption, reverseConsumption } from '../src/lib/inventoryTransactions.ts';
import { normalizeRecipeAmount, quantityShortage, requiredPackCount } from '../src/lib/measurementUnits.ts';
import { createMenuBudgetEvaluator } from '../src/lib/menuBudget.ts';
import { buildRecipeCatalog, DEFAULT_RECIPE_FILTERS, filterRecipeCatalog } from '../src/lib/recipeCatalog.ts';
import { getRecipeMatch } from '../src/lib/recipeMatching.ts';
import { calculateRecipeNutritionTotal, formatIngredientAmount, scaleIngredientAmount, scaleStepMeasurements } from '../src/lib/recipePortions.ts';
import { estimateQuantityInUnit, estimateRecipeIngredientCost, estimateRecipeServingCost, getRecipePriceIndex } from '../src/lib/recipeServingCost.ts';
import { applyRecipeSubstitutions } from '../src/lib/recipeSubstitutions.ts';
import { getPurchasedItems } from '../src/lib/purchaseTransfers.ts';
import { packCostKopiykas, roundUah } from '../src/lib/retailMath.ts';
import { getBasketNeeds, getPurchaseBasis, priceShoppingBasket, sumShoppingPrices } from '../src/lib/shoppingBasket.ts';

const amount = (value, unit = 'g') => ({ value, unit });
const stock = (quantity, unit = 'g') => ({ quantity, unit });
const ingredient = (pantryId, quantity) => ({ pantryId, name: pantryId, amount: quantity });
const recipe = (ingredients, baseServings = 4) => ({ ingredients, baseServings, english: { ingredients: [] } });
const product = (pantryMatchId, unit, priceUah) => ({ id: pantryMatchId, pantryMatchId, unit, priceUah });
const find = (id) => PLANNER_RECIPES.find((entry) => entry.id === id);
const preferences = { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' };
const closeTo = (actual, expected) => assert.ok(Math.abs(actual - expected) <= Math.max(1e-9, Math.abs(expected) * 1e-12), `${actual} ≈ ${expected}`);

test('checks proportional servings, ingredients and all four nutrition values for every published recipe', () => {
  assert.equal(PLANNER_RECIPES.length, 500);
  for (const item of PLANNER_RECIPES) {
    for (const servings of [1, item.baseServings, 72]) {
      for (const { amount } of item.ingredients) {
        const scaled = scaleIngredientAmount(amount, item.baseServings, servings);
        if (amount === null) assert.equal(scaled, null);
        else {
          assert.equal(scaled.unit, amount.unit);
          closeTo(scaled.value, amount.value * servings / item.baseServings);
        }
      }
      const total = calculateRecipeNutritionTotal(item.nutrition, servings);
      for (const key of ['kcal', 'proteinG', 'fatG', 'carbsG']) {
        assert.ok(item.nutrition[key] >= 0);
        closeTo(total[key], item.nutrition[key] * servings);
      }
    }
  }
  for (const invalid of [0, -1, 1.5, Infinity, NaN]) {
    assert.throws(() => scaleIngredientAmount(amount(1), 4, invalid), RangeError);
    assert.throws(() => scaleIngredientAmount(amount(1), invalid, 4), RangeError);
  }
});

test('scales both ends of metric ranges without altering timers or unsupported written fractions', () => {
  assert.equal(scaleStepMeasurements('Додайте 150–200 мл, 1/2 г спецій і варіть 15–20 хвилин.', 4, 2, 'uk'),
    'Додайте 75 мл–100 мл, 1/2 г спецій і варіть 15–20 хвилин.');
  assert.equal(formatIngredientAmount(amount(1000.4), 'en', 'measured'), '1.0004 kg');
  assert.equal(formatIngredientAmount(amount(0, 'ml'), 'uk'), '0 мл');
});

test('rounds up just beyond a pack boundary while exact pack math ignores floating tails', () => {
  assert.equal(requiredPackCount(amount(0.1 + 0.2), amount(0.1)), 3);
  assert.equal(requiredPackCount(amount(1000.4), amount(1000)), 2);
  assert.equal(requiredPackCount(amount(0), amount(1000)), 0);
  assert.equal(requiredPackCount(amount(1, 'ml'), amount(1)), null);
  assert.equal(requiredPackCount(amount(10), amount(0)), null);
  assert.equal(requiredPackCount(amount(Number.MAX_VALUE), amount(1)), null);
  assert.equal(quantityShortage(0.1 + 0.2, 0.3), 0);
  assert.equal(roundUah(1.005), 1.01);
  assert.equal(packCostKopiykas(29.99, 3), 8997);
});

test('joins recipe quantities before consuming stock and matches known pack totals in basket, catalog and budget', () => {
  const pantry = { chicken_fillet: stock(0.2, 'kg'), oil: stock(null, null) };
  const store = { products: [product('chicken_fillet', '250 г', 29.99), product('oil', '0,5 л', 31.11)] };
  const first = recipe([ingredient('chicken_fillet', amount(500)), ingredient('oil', amount(2, 'tbsp'))]);
  const second = recipe([ingredient('chicken_fillet', amount(400)), ingredient('oil', amount(1, 'tsp'))]);
  const selections = [{ recipe: first, servings: 4 }, { recipe: second, servings: 2 }];
  const groceries = calculateGroceries(selections, pantry, store);
  assert.deepEqual(groceries.purchases.map(({ need, quantity }) => [need.pantryId, need.shortage.value, quantity]),
    [['chicken_fillet', 500, 2], ['oil', 32.5, 1]]);
  assert.equal(groceries.needs.find(({ pantryId }) => pantryId === 'oil').unknownStock, true);
  const basket = priceShoppingBasket(store, getBasketNeeds(groceries.needs, {}, pantry), {});
  const actual = sumShoppingPrices(basket.priced.values());
  assert.equal(actual, 91.09);
  assert.equal(groceries.estimatedBuyUah, actual);
  assert.equal(createMenuBudgetEvaluator(pantry, store)(selections).amountUah, actual);
  const independent = getRecipeMatch(first, 4, pantry, store);
  assert.equal(independent.estimatedBuyUah, createMenuBudgetEvaluator(pantry, store)(selections.slice(0, 1)).amountUah);
});

test('keeps store pack totals and ingredient-used prices separate and rounds only at the display boundary', () => {
  const item = recipe([ingredient('rice', amount(100))], 3);
  const store = { products: [product('rice', '100 г', 1)] };
  const prices = getRecipePriceIndex(store);
  assert.equal(estimateRecipeServingCost(item, prices).amountUah, 0.33);
  assert.equal(roundUah(estimateRecipeIngredientCost(item, prices, 3).amountUah), 1);
  assert.equal(roundUah(estimateRecipeIngredientCost(item, prices, 6).amountUah), 2);
  const one = [{ recipe: item, servings: 1 }];
  assert.equal(createMenuBudgetEvaluator({}, store)(one).amountUah, 1);
  const toTaste = recipe([ingredient('rice', amount(100)), ingredient('salt', null)]);
  assert.equal(estimateRecipeServingCost(toTaste, prices).unpriced, 1);
  assert.equal(estimateQuantityInUnit('lemon', amount(2, 'piece'), 'ml'), undefined);
});

test('exposes missing prices and does not subtract grocery purchases from a menu estimate as pantry stock', () => {
  const store = { products: [product('rice', '500 г', 19.99), product('salt', '500 г', 2.05)] };
  const item = recipe([ingredient('rice', amount(200)), ingredient('salt', null)]);
  const evaluate = createMenuBudgetEvaluator({}, store, { entries: { 'not-listed': { quantity: 2 }, rice: { quantity: 2 } }, customCount: 1 });
  const quote = evaluate([{ recipe: item, servings: 4 }]);
  assert.equal(quote.amountUah, 42.03);
  assert.equal(quote.reserveUah, 2.05);
  assert.equal(quote.unresolved, 2);
  assert.equal(estimateRecipeServingCost(item, getRecipePriceIndex(store)).unpriced, 1);
});

test('uses canonical numeric package amounts for basket and receipt transfer', () => {
  const item = { ...product('rice', '1 кг', 40), package: { basis: 'as_sold', amount: amount(250) } };
  const amounts = [{ recipe: recipe([ingredient('rice', amount(600))]), servings: 4 }];
  const store = { products: [item] };
  const { needs } = calculateGroceries(amounts, {}, store);
  const keyed = { rice: { quantity: 3, checkedQuantity: 3, checkedUnit: '1 кг' } };
  const basket = priceShoppingBasket(store, getBasketNeeds(needs, keyed, {}), keyed);
  const [row] = basket.priced.values();
  assert.equal(row.quantity, 3);
  const [receipt] = getPurchasedItems([row], keyed, []);
  assert.deepEqual(receipt.amount, amount(750));
});

test('separates a manually purchased prepared pack from an unresolved raw recipe demand', () => {
  const item = { ...product('rice', '250 г', 20), package: { basis: 'prepared', amount: amount(250) } };
  const store = { products: [item] };
  const selections = [{ recipe: recipe([ingredient('rice', amount(400))]), servings: 4 }];
  const { needs } = calculateGroceries(selections, {}, store);
  const entries = { rice: { quantity: 1, amount: amount(250) } };
  const basket = priceShoppingBasket(store, getBasketNeeds(needs, entries, {}), entries);
  const [bought] = basket.priced.values();
  assert.equal(bought.quantity, 1);
  assert.equal(bought.lineTotalUah, 20);
  assert.equal(bought.planned, undefined);
  assert.equal(basket.missing.length, 1);
  assert.equal(basket.missing[0].need.shortage.value, 400);
});

test('preserves unrounded nutrition across substitutions and requires confirmation for incomplete values', () => {
  const source = find('ukrainian-borscht');
  const index = source.ingredients.findIndex(({ pantryId }) => pantryId === 'sour_cream');
  const rule = ingredientSubstitutionRules.find(({ id }) => id === 'plain-greek-yogurt');
  const changed = applyRecipeSubstitutions(source, { [index]: rule.id }, preferences);
  const amountG = source.ingredients[index].amount.value;
  const expectedWhole = source.nutrition.proteinG * source.baseServings + (rule.nutrition.to.proteinG - rule.nutrition.from.proteinG) * amountG / 100;
  closeTo(calculateRecipeNutritionTotal(changed.nutrition, source.baseServings).proteinG, expectedWhole);
  const partial = { ...changed, ingredientVariant: { ...changed.ingredientVariant, nutrition: 'partial' } };
  const catalog = buildRecipeCatalog([partial], {}, SUPERMARKETS[0]);
  assert.equal(filterRecipeCatalog(catalog, DEFAULT_RECIPE_FILTERS, '', 'pantry').entries.length, 1);
  assert.equal(filterRecipeCatalog(catalog, { ...DEFAULT_RECIPE_FILTERS, maxCalories: '9999' }, '', 'pantry').entries.length, 0);
});

test('converts only compatible actual-use units and reverses precise deductions without guessing inventory', () => {
  assert.equal(convertInventoryQuantity(500, 'g', 'kg'), 0.5);
  assert.equal(convertInventoryQuantity(2, 'tbsp', 'ml'), 30);
  assert.equal(convertInventoryQuantity(2, 'clove', 'g'), null);
  assert.equal(convertInventoryQuantity(30, 'ml', 'g'), null);
  assert.deepEqual(normalizeRecipeAmount(amount(0.5, 'tbsp')), amount(7.5, 'ml'));
  const initial = { potato: stock(0.6, 'kg'), oil: stock(null, null) };
  const usage = [
    { pantryId: 'potato', amount: amount(0.5, 'kg') },
    { pantryId: 'potato', amount: amount(160) },
    { pantryId: 'oil', amount: amount(30, 'ml') },
  ];
  const result = previewConsumption(initial, usage);
  assert.deepEqual(result.lines.map(({ deducted }) => deducted), [500, 100, 0]);
  assert.equal(result.lines[2].needsConfirmation, true);
  assert.deepEqual(result.pantryStock, { oil: initial.oil });
  assert.deepEqual(reverseConsumption(result.pantryStock, result.deductions), initial);
});

test('checks priced purchases and weekly estimates for every recipe across all seven stores', () => {
  assert.equal(SUPERMARKETS.length, 7);
  for (const store of SUPERMARKETS) {
    const calculate = createGroceryCalculator({}, store);
    const evaluate = createMenuBudgetEvaluator({}, store);
    const prices = getRecipePriceIndex(store);
    for (const item of PLANNER_RECIPES) {
      const context = `${store.id}/${item.id}`;
      const selections = [{ recipe: item, servings: item.baseServings }];
      const groceries = calculate(selections);
      const basket = priceShoppingBasket(store, getBasketNeeds(groceries.needs, {}, {}), {});
      const subtotal = sumShoppingPrices(basket.priced.values());
      const weekly = evaluate(selections);
      const used = estimateRecipeIngredientCost(item, prices, item.baseServings);
      assert.equal(groceries.estimatedBuyUah, subtotal, context);
      assert.equal(weekly.basketUah, subtotal, context);
      assert.equal(weekly.basketUnpriced, basket.missing.length, context);
      assert.ok(Number.isFinite(weekly.amountUah) && weekly.amountUah >= subtotal, context);
      assert.ok(Number.isFinite(used.amountUah) && used.amountUah >= 0, context);
      for (const { need, pack, quantity } of groceries.purchases) {
        assert.equal(quantityShortage(need.shortage.value, pack.value * quantity), 0, context);
      }
    }
  }
});

test('uses the edited checkout subtotal for planning and keeps an unmeasured allowance separate', () => {
  const store = { products: [product('rice', '250 г', 28), product('milk', '500 г', 32)] };
  const item = recipe([ingredient('rice', amount(650)), ingredient('milk', amount(850, 'ml'))]);
  const pantry = { rice: stock(200) };
  const selections = [{ recipe: item, servings: 4 }];
  const planned = calculateGroceries(selections, pantry, store);
  const entries = { rice: { quantity: 1, amount: amount(250), basis: getPurchaseBasis(planned.purchases[0].need) } };
  const basket = priceShoppingBasket(store, getBasketNeeds(planned.needs, entries, pantry), entries);
  const quote = createMenuBudgetEvaluator(pantry, store, { entries, customCount: 0 })(selections);
  assert.equal(sumShoppingPrices(basket.priced.values()), 28);
  assert.equal(quote.basketUah, 28);
  assert.equal(quote.basketUnpriced, 1);
  assert.equal(quote.reserveUah, 92);
  assert.equal(quote.amountUah, 120);
  assert.equal(quote.status, 'reference');
});

test('distinguishes the thigh fillet, drained ingredients and vanilla extract at the checkout', () => {
  const store = SUPERMARKETS.find(({ id }) => id === 'atb');
  const chicken = find('paprika-chicken-onions');
  const stock = { chicken_thigh: { quantity: 900, unit: 'g' }, chicken_thigh_fillet: { quantity: 0.25, unit: 'kg' } };
  const quote = calculateGroceries([{ recipe: chicken, servings: chicken.baseServings }], stock, store);
  const thigh = quote.purchases.find(({ product }) => product.pantryMatchId === 'chicken_thigh_fillet');
  assert.equal(thigh.need.shortage.value, 470);
  assert.equal(thigh.quantity, 1);
  const tuna = find('tuna-pea-pasta');
  const tunaQuote = calculateGroceries([{ recipe: tuna, servings: tuna.baseServings }], { tuna: { quantity: 300, unit: 'g' } }, store);
  assert.ok(tunaQuote.review.some(({ pantryId, manualReview }) => pantryId === 'tuna' && manualReview));
  assert.ok(!tunaQuote.purchases.some(({ product }) => product.pantryMatchId === 'tuna'));

  const lemon = estimateQuantityInUnit('lemon', amount(30, 'ml'), 'g');
  assert.equal(lemon, undefined);
  assert.ok(find('creme-brulee').ingredients.some(({ ingredientId }) => ingredientId === 'vanilla'));
  assert.ok(find('butter-shortbread-crescents').ingredients.some(({ ingredientId }) => ingredientId === 'vanilla_extract'));
});

test('reserves omitted packs until a purchase fulfils the matching plan need', () => {
  const store = { products: [product('rice', '250 г', 28)] };
  const selections = [{ recipe: recipe([ingredient('rice', amount(450))]), servings: 4 }];
  const basis = getPurchaseBasis(calculateGroceries(selections, {}, store).purchases[0].need);
  const price = (entry) => createMenuBudgetEvaluator({}, store, { entries: { rice: entry }, customCount: 0 })(selections);
  assert.equal(price({ quantity: 0, basis }).basketUah, 0);
  assert.equal(price({ quantity: 0, basis }).reserveUah, 56);
  assert.equal(price({ quantity: 0, basis, fulfilled: true }).amountUah, 0);
});
