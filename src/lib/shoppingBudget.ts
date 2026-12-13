import type { PantryStock } from '@/src/data/pantryStock';
import { isPlainCookingWater } from '@/src/lib/recipeServingCost';
import { getPurchaseBasis, type CartEntry } from '@/src/lib/shoppingBasket';
import type { GroceryNeed } from '@/src/lib/groceryRequirements';
import { getProductPack, getStoreOfferIndex, roundUah } from '@/src/lib/retailMath';
import type { SupermarketInfo } from '@/src/types/supermarket';

export function estimateIngredientShortage(
  needs: readonly GroceryNeed[],
  store: SupermarketInfo,
  stock: Readonly<Record<string, PantryStock>>,
  entries: Readonly<Record<string, CartEntry>>,
) {
  const offers = getStoreOfferIndex(store);
  let amountUah = 0;
  let unpriced = 0;
  for (const need of needs) {
    const { pantryId, label, shortage, manualReview } = need;
    if (shortage?.value === 0 || (label && isPlainCookingWater(label.en))) continue;
    if (!shortage && !manualReview && need.reviewReason !== 'quantity' && (stock[pantryId]?.quantity ?? 0) > 0) continue;
    const entry = entries[pantryId];
    if (shortage && entry?.fulfilled && entry.basis === getPurchaseBasis(need)) continue;
    const offer = offers.get(pantryId);
    const pack = offer && getProductPack(offer, true);
    if (!offer || !pack || !shortage || manualReview || shortage.unit !== pack.unit) {
      unpriced++;
      continue;
    }
    amountUah += offer.priceUah * shortage.value / pack.value;
  }
  return { amountUah: roundUah(amountUah), unpriced };
}
