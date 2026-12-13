import type { PantryStock } from '@/src/data/pantryStock';
import { createGroceryCalculator, type calculateGroceries, type DatedPantry, type RecipeSelection } from '@/src/lib/groceryRequirements';
import { estimateQuantityInUnit, getRecipePriceIndex } from '@/src/lib/recipeServingCost';
import { normalizeQuantity, quantityShortage, requiredPackCount } from '@/src/lib/measurementUnits';
import { packCostKopiykas, toKopiykas } from '@/src/lib/retailMath';
import { getBasketNeeds, getPurchaseBasis, priceShoppingBasket, sumShoppingPrices, type CartEntry } from '@/src/lib/shoppingBasket';
import type { SupermarketInfo } from '@/src/types/supermarket';

export interface BudgetBasket {
  entries: Readonly<Record<string, CartEntry>>;
  customCount: number;
}

const emptyBasket: BudgetBasket = { entries: {}, customCount: 0 };

export interface MenuBudgetQuote {
  status: 'verified' | 'reference' | 'incomplete' | 'unavailable';
  conflicts?: number;
  amountUah: number;
  basketUah: number;
  basketUnpriced: number;
  basketReference: number;
  reserveUah: number;
  unresolved: number;
  estimatedIngredients: number;
  productsToBuy: number;
  unusedPackShares: number;
}

export function createGroceryQuote(
  pantry: Readonly<Record<string, PantryStock>>,
  store: SupermarketInfo,
  basket: BudgetBasket = emptyBasket,
) {
  const priceIndex = getRecipePriceIndex(store);

  return ({ needs }: ReturnType<typeof calculateGroceries>): MenuBudgetQuote => {
    const { priced, missing } = priceShoppingBasket(store, getBasketNeeds(needs, basket.entries, pantry), basket.entries);
    const basketUah = sumShoppingPrices(priced.values());
    const matchedPacks = new Map<string, number>();
    const pricedIds = new Set<string>();
    const missingShares = new Map<string, number>();
    let unresolvedCount = basket.customCount;
    let basketReference = 0;
    let unusedPackShares = 0;

    for (const { product, quantity } of priced.values()) {
      const id = product.pantryMatchId;
      pricedIds.add(id);
      if (!priceIndex.get(id)?.verified) basketReference++;
      if (priceIndex.get(id)?.pack) matchedPacks.set(id, (matchedPacks.get(id) ?? 0) + quantity);
    }
    const hasOverrides = needs.some((need) => {
      const entry = basket.entries[need.pantryId];
      return entry?.basis && entry.basis === getPurchaseBasis(need);
    });
    const baseline = hasOverrides ? priceShoppingBasket(store, getBasketNeeds(needs, {}, pantry), {}).priced : priced;
    for (const { product, planned } of baseline.values()) {
      if (!planned) continue;
      const id = product.pantryMatchId;
      const entry = basket.entries[id];
      if (entry?.fulfilled && entry.basis === getPurchaseBasis(planned.need)) continue;
      const requiredShares = normalizeQuantity(planned.need.shortage.value / planned.pack.value);
      matchedPacks.set(id, (matchedPacks.get(id) ?? 0) - requiredShares);
    }

    for (const { pantryId, need } of missing) {
      const pack = priceIndex.get(pantryId)?.pack;
      const shortage = need?.shortage;
      // A reference conversion can inform a budget without being a measured purchase.
      const amount = pack && need && !need.manualReview
        ? shortage ? estimateQuantityInUnit(pantryId, shortage, pack.unit) : pack.value
        : undefined;
      if (amount === undefined || !pack) {
        unresolvedCount++;
      } else {
        missingShares.set(pantryId, (missingShares.get(pantryId) ?? 0) + amount / pack.value);
      }
    }

    let reserveKopiykas = 0;
    let productsToBuy = priced.size;
    const allowanceIds = new Set(missingShares.keys());
    for (const [id, surplus] of matchedPacks) {
      if (surplus < 0) allowanceIds.add(id);
    }
    for (const id of allowanceIds) {
      const shares = missingShares.get(id) ?? 0;
      const surplus = matchedPacks.get(id) ?? 0;
      const count = requiredPackCount({ value: quantityShortage(shares, surplus), unit: 'piece' }, { value: 1, unit: 'piece' });
      const price = priceIndex.get(id);
      if (count === null || !price) {
        unresolvedCount++;
        continue;
      }
      reserveKopiykas += packCostKopiykas(price.priceUah, count);
      if (count > 0 && !pricedIds.has(id)) productsToBuy++;
      unusedPackShares += Math.max(0, surplus + count - shares);
    }
    for (const [id, surplus] of matchedPacks) {
      if (!allowanceIds.has(id)) unusedPackShares += Math.max(0, surplus);
    }
    const amountUah = (toKopiykas(basketUah) + reserveKopiykas) / 100;
    const status = unresolvedCount > 0 ? (amountUah > 0 ? 'incomplete' : 'unavailable')
      : basketReference > 0 || missingShares.size > 0 || reserveKopiykas > 0 ? 'reference' : 'verified';

    return {
      status, amountUah, basketUah, basketUnpriced: missing.length + basket.customCount, basketReference,
      reserveUah: reserveKopiykas / 100, unresolved: unresolvedCount,
      estimatedIngredients: missingShares.size, productsToBuy, unusedPackShares,
    };
  };
}

export function createMenuBudgetEvaluator(
  pantry: Readonly<Record<string, PantryStock>>,
  store: SupermarketInfo,
  basket?: BudgetBasket,
  dated?: DatedPantry,
) {
  const calculate = createGroceryCalculator(pantry, store, dated);
  const quote = createGroceryQuote(pantry, store, basket);
  return (selections: readonly RecipeSelection[]) => quote(calculate(selections));
}

export type MenuBudgetEvaluator = ReturnType<typeof createMenuBudgetEvaluator>;

export function withMenuConflicts(quote: MenuBudgetQuote, conflicts: number): MenuBudgetQuote {
  if (!conflicts) return quote;
  return { ...quote, conflicts, status: quote.amountUah > 0 ? 'incomplete' : 'unavailable' };
}
