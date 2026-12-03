import type { PantryStock, PantryUnit } from '@/src/data/pantryStock';
import type { DemoRecipe, RecipeAmount, RecipeUnit } from '@/src/types/navigation';
import type { DinersState, SupermarketInfo, SupermarketProduct } from '@/src/types/supermarket';
import { scaleIngredientAmount } from '@/src/lib/recipePortions';

export interface RecipeSelection {
  recipe: DemoRecipe;
  servings: number;
}

export interface GroceryNeed {
  pantryId: string;
  label?: { uk: string; en: string };
  required: RecipeAmount | null;
  shortage: RecipeAmount | null;
}

export interface GroceryPurchase {
  need: GroceryNeed & { required: RecipeAmount; shortage: RecipeAmount };
  product: SupermarketProduct;
  pack: RecipeAmount;
  quantity: number;
}

const stockUnits: Record<PantryUnit, readonly [RecipeUnit, number]> = {
  g: ['g', 1],
  kg: ['g', 1000],
  ml: ['ml', 1],
  l: ['ml', 1000],
  pcs: ['piece', 1],
};

const packageUnits: Record<string, PantryUnit> = {
  г: 'g', кг: 'kg', мл: 'ml', л: 'l', шт: 'pcs', 'шт.': 'pcs',
};

export function getPlannedServings({ adults, children }: DinersState): number {
  return Math.max(1, Math.round(adults + children * 0.6));
}

export function normalizeStock(value: number, unit: PantryUnit): RecipeAmount {
  const [baseUnit, multiplier] = stockUnits[unit];
  return { value: value * multiplier, unit: baseUnit };
}

export function normalizeRecipeAmount(amount: RecipeAmount): RecipeAmount {
  // The catalog's measuring teaspoons and tablespoons use metric volumes.
  if (amount.unit === 'tsp') return { value: amount.value * 5, unit: 'ml' };
  if (amount.unit === 'tbsp') return { value: amount.value * 15, unit: 'ml' };
  return amount;
}

export function readGroceryPackage(unit: string): RecipeAmount | null {
  const match = unit.trim().match(/^(\d+(?:[.,]\d+)?)\s*(г|кг|мл|л|шт\.?)$/u);
  if (!match) return null;
  const value = Number(match[1].replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? normalizeStock(value, packageUnits[match[2]]) : null;
}

// Remove floating-point tails before comparing equal stocks or rounding up packages.
function practicalPrecision(value: number): number {
  return Number(value.toPrecision(12));
}

export function calculateGroceries(
  selections: readonly RecipeSelection[],
  pantry: Readonly<Record<string, PantryStock>>,
  store: SupermarketInfo | null = null,
) {
  return createGroceryCalculator(pantry, store)(selections);
}

export function createGroceryCalculator(
  pantry: Readonly<Record<string, PantryStock>>,
  store: SupermarketInfo | null,
) {
  const storeProducts = new Map(store?.products.map((product) =>
    [product.pantryMatchId, { product, pack: readGroceryPackage(product.unit) }] as const
  ));
  return (selections: readonly RecipeSelection[]) => calculateGroceriesWithProducts(selections, pantry, storeProducts);
}

function calculateGroceriesWithProducts(
  selections: readonly RecipeSelection[],
  pantry: Readonly<Record<string, PantryStock>>,
  storeProducts: ReadonlyMap<string, { product: SupermarketProduct; pack: RecipeAmount | null }>,
) {
  const quantities = new Map<string, Map<RecipeUnit, number>>();
  const toTaste = new Set<string>();
  const untracked = new Map<string, NonNullable<GroceryNeed['label']>>();

  for (const { recipe, servings } of selections) {
    for (const [index, ingredient] of recipe.ingredients.entries()) {
      const id = ingredient.pantryId ?? `ingredient:${ingredient.name.toLowerCase().trim()}`;
      if (!ingredient.pantryId && !untracked.has(id)) {
        untracked.set(id, { uk: ingredient.name, en: recipe.english.ingredients[index]?.name ?? ingredient.name });
      }
      const scaled = scaleIngredientAmount(ingredient.amount, recipe.baseServings, servings);
      if (!scaled) {
        toTaste.add(id);
        continue;
      }
      const { value, unit } = normalizeRecipeAmount(scaled);
      const byUnit = quantities.get(id) ?? new Map<RecipeUnit, number>();
      byUnit.set(unit, (byUnit.get(unit) ?? 0) + value);
      quantities.set(id, byUnit);
    }
  }

  const needs: GroceryNeed[] = [];
  const purchases: GroceryPurchase[] = [];
  const review: GroceryNeed[] = [];
  let covered = 0;
  let coverage = 0;
  let total = 0;
  let totalKopiykas = 0;

  for (const [pantryId, byUnit] of quantities) {
    const stock = pantry[pantryId];
    const available = stock?.quantity == null ? null : normalizeStock(stock.quantity, stock.unit);
    const { product, pack } = storeProducts.get(pantryId) ?? {};
    let coveredUnits = 0;
    let coverageByUnit = 0;

    for (const [unit, demand] of byUnit) {
      const value = practicalPrecision(demand);
      const inStock = available?.unit === unit ? available.value : 0;
      const remainder = Math.max(0, practicalPrecision(value - practicalPrecision(inStock)));
      const need = {
        pantryId,
        label: untracked.get(pantryId),
        required: { value, unit },
        shortage: { value: remainder, unit },
      };
      needs.push(need);
      coverageByUnit += (value - remainder) / value;

      if (remainder === 0) {
        coveredUnits++;
      } else if (product && pack?.unit === unit) {
        const quantity = Math.ceil(practicalPrecision(remainder / pack.value));
        purchases.push({ need, product, pack, quantity });
        totalKopiykas += Math.round(quantity * product.priceUah * 100);
      } else {
        review.push(need);
      }
    }

    if (!untracked.has(pantryId)) {
      total++;
      if (coveredUnits === byUnit.size) covered++;
      coverage += coverageByUnit / byUnit.size;
    }
  }

  for (const pantryId of toTaste) {
    // A measured entry for this ingredient already provides the shopping baseline.
    if (quantities.has(pantryId)) continue;
    const need = { pantryId, label: untracked.get(pantryId), required: null, shortage: null };
    needs.push(need);
    review.push(need);
  }

  return { needs, purchases, review, covered, coverage, total, estimatedBuyUah: totalKopiykas / 100 };
}
