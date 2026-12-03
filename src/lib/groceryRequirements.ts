import { getIngredient } from '@/src/data/ingredients';
import { normalizeRecipeAmount, normalizeStock, readGroceryPackage } from '@/src/lib/measurementUnits';
import type { PantryStock } from '@/src/data/pantryStock';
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
  manualReview?: true;
}

export interface GroceryPurchase {
  need: GroceryNeed & { required: RecipeAmount; shortage: RecipeAmount };
  product: SupermarketProduct;
  pack: RecipeAmount;
  quantity: number;
}

export { normalizeRecipeAmount, normalizeStock, readGroceryPackage } from '@/src/lib/measurementUnits';

export function getPlannedServings({ adults, children }: DinersState): number {
  return Math.max(1, Math.round(adults + children * 0.6));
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
    [product.pantryMatchId, { product, pack: product.package?.basis === 'prepared' ? null
      : product.package?.amount ?? readGroceryPackage(product.unit) }] as const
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
  const manual = new Map<string, GroceryNeed>();

  for (const { recipe, servings } of selections) {
    for (const [index, ingredient] of recipe.ingredients.entries()) {
      const canonicalId = ingredient.ingredientId ?? ingredient.pantryId;
      const definition = getIngredient(canonicalId);
      if (definition?.kind === 'household') continue;
      const id = canonicalId ?? `ingredient:${ingredient.name.toLowerCase().trim()}`;
      const translated = recipe.english.ingredients[index];
      const label = { uk: ingredient.name, en: translated?.name ?? ingredient.name };
      const scaled = scaleIngredientAmount(ingredient.amount, recipe.baseServings, servings);
      if (ingredient.measurementBasis === 'cooked' || definition?.kind === 'supply') {
        const prepared = ingredient.measurementBasis === 'cooked';
        const required = scaled ? normalizeRecipeAmount(scaled) : null;
        const key = `${id}/${prepared ? 'cooked' : 'supply'}/${required?.unit ?? ''}`;
        const previous = manual.get(key)?.required;
        if (required && previous) required.value += previous.value;
        manual.set(key, { pantryId: id, required, shortage: required, manualReview: true, label: prepared
          ? { uk: `${label.uk} (після приготування)`, en: `${label.en} (cooked quantity)` } : label });
        continue;
      }
      if (!canonicalId && !untracked.has(id)) untracked.set(id, label);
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

  needs.push(...manual.values());
  review.push(...manual.values());
  return { needs, purchases, review, covered, coverage, total, estimatedBuyUah: totalKopiykas / 100 };
}
