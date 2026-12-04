import type { PantryStock } from '@/src/data/pantryStock';
import { createGroceryCalculator, type calculateGroceries, type GroceryPurchase, type RecipeSelection } from '@/src/lib/groceryRequirements';
import { estimateQuantityInUnit, getRecipePriceIndex, isPlainCookingWater } from '@/src/lib/recipeServingCost';
import { requiredPackCount } from '@/src/lib/measurementUnits';
import { packCostKopiykas } from '@/src/lib/retailMath';
import type { SupermarketInfo } from '@/src/types/supermarket';

export type CartBudgetQuantities = (purchases: readonly GroceryPurchase[]) => ReadonlyMap<string, number | null>;

export interface MenuBudgetQuote {
  status: 'verified' | 'reference' | 'incomplete' | 'unavailable';
  conflicts?: number;
  amountUah: number;
  reserveUah: number;
  unresolved: number;
  estimatedIngredients: number;
  productsToBuy: number;
  unusedPackShares: number;
}

export function createGroceryQuote(
  pantry: Readonly<Record<string, PantryStock>>,
  store: SupermarketInfo,
  getCartQuantities?: CartBudgetQuantities,
) {
  const priceIndex = getRecipePriceIndex(store);
  const measureCost = (quantities: ReadonlyMap<string, number>) => {
    let kopiykas = 0;
    for (const [id, quantity] of quantities) {
      const price = priceIndex.get(id);
      if (price) kopiykas += packCostKopiykas(price.priceUah, quantity);
    }
    return kopiykas;
  };

  return ({ purchases, review }: ReturnType<typeof calculateGroceries>): MenuBudgetQuote => {
    const packShares = new Map(purchases.map(({ need, pack }) => [need.pantryId, need.shortage.value / pack.value]));
    const known = new Map(purchases.map(({ need, quantity }) => [need.pantryId, quantity]));
    const unresolved = new Set<string>();
    const estimatedIngredients = new Set<string>();

    for (const { pantryId, label, shortage, manualReview } of review) {
      if (manualReview) {
        unresolved.add(pantryId);
        continue;
      }
      if (label && isPlainCookingWater(label.en)) continue;
      if (!shortage && (pantry[pantryId]?.quantity ?? 0) > 0) continue;
      const pack = priceIndex.get(pantryId)?.pack;
      if (!pack) {
        unresolved.add(pantryId);
        continue;
      }
      // Reserve a store pack for a missing to-taste ingredient without inventing a recipe quantity.
      const amount = shortage ? estimateQuantityInUnit(pantryId, shortage, pack.unit) : pack.value;
      if (amount === undefined) {
        unresolved.add(pantryId);
        continue;
      }
      estimatedIngredients.add(pantryId);
      packShares.set(pantryId, (packShares.get(pantryId) ?? 0) + amount / pack.value);
    }

    let unusedPackShares = 0;
    const quantities = new Map<string, number>();
    for (const [id, share] of packShares) {
      const packs = requiredPackCount({ value: share, unit: 'piece' }, { value: 1, unit: 'piece' });
      if (packs === null) {
        unresolved.add(id);
        continue;
      }
      quantities.set(id, packs);
      unusedPackShares += Math.max(0, packs - share);
    }
    const productsToBuy = quantities.size;
    for (const [id, count] of getCartQuantities?.(purchases) ?? []) {
      if (count === null || !priceIndex.has(id)) {
        unresolved.add(id);
        continue;
      }
      known.set(id, Math.max(known.get(id) ?? 0, count));
      quantities.set(id, Math.max(quantities.get(id) ?? 0, count));
    }
    const total = measureCost(quantities);
    const isReference = estimatedIngredients.size > 0 || [...quantities].some(([id, count]) => count > 0 && !priceIndex.get(id)?.verified);
    const status = unresolved.size > 0 ? (total > 0 ? 'incomplete' : 'unavailable') : isReference ? 'reference' : 'verified';
    return {
      status, amountUah: total / 100,
      reserveUah: Math.max(0, total - measureCost(known)) / 100,
      unresolved: unresolved.size,
      estimatedIngredients: estimatedIngredients.size,
      productsToBuy,
      unusedPackShares,
    };
  };
}

export function createMenuBudgetEvaluator(
  pantry: Readonly<Record<string, PantryStock>>,
  store: SupermarketInfo,
  getCartQuantities?: CartBudgetQuantities,
) {
  const calculate = createGroceryCalculator(pantry, store);
  const quote = createGroceryQuote(pantry, store, getCartQuantities);
  return (selections: readonly RecipeSelection[]) => quote(calculate(selections));
}

export type MenuBudgetEvaluator = ReturnType<typeof createMenuBudgetEvaluator>;

export function withMenuConflicts(quote: MenuBudgetQuote, conflicts: number): MenuBudgetQuote {
  if (!conflicts) return quote;
  return { ...quote, conflicts, status: quote.amountUah > 0 ? 'incomplete' : 'unavailable' };
}
