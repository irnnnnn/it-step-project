import { canonicalIngredientId, getIngredient } from '@/src/data/ingredients';
import type { GroceryNeed } from '@/src/lib/groceryRequirements';
import type { MenuBudgetQuote } from '@/src/lib/menuBudget';
import { estimateQuantityInUnit, type getRecipePriceIndex } from '@/src/lib/recipeServingCost';
import { roundUah } from '@/src/lib/retailMath';

type PriceIndex = ReturnType<typeof getRecipePriceIndex>;

/**
 * Approximate cost of only the quantities still missing after pantry stock, without rounding up to packs.
 * Pantry stock is already subtracted in each need's shortage, so it is never counted twice.
 */
export function shortageIngredientCost(needs: readonly GroceryNeed[], prices: PriceIndex) {
  let amountUah = 0;
  let unpriced = 0;
  let items = 0;
  for (const need of needs) {
    if (getIngredient(canonicalIngredientId(need.pantryId))?.kind === 'household') continue;
    if (need.shortage && need.shortage.value <= 0) continue;
    items++;
    const price = prices.get(canonicalIngredientId(need.pantryId)) ?? prices.get(need.pantryId);
    const amount = need.shortage && price?.pack && !need.manualReview
      ? estimateQuantityInUnit(need.pantryId, need.shortage, price.pack.unit) : undefined;
    if (amount === undefined || !price?.pack) {
      unpriced++;
      continue;
    }
    amountUah += price.priceUah * amount / price.pack.value;
  }
  return { amountUah: roundUah(amountUah), unpriced, items };
}

export interface MenuBudgetBreakdown {
  /** All dishes of the week, before pantry stock. */
  ingredients: { amountUah: number; incomplete: boolean };
  /** Only missing quantities, after pantry stock, without whole-pack rounding. */
  toBuy: { amountUah: number; incomplete: boolean; items: number };
  /** Whole packs needed for the missing quantities (budget basis). */
  packages: { amountUah: number; incomplete: boolean; status: MenuBudgetQuote['status'] };
  /** Weekly limit minus whole packs; null while the pack estimate is unavailable. */
  remainingUah: number | null;
  /** Lines priced with reference prices only, and lines without any price. */
  referencePriced: number;
  unpriced: number;
}

export function buildMenuBudgetBreakdown(input: {
  ingredientsUah: number;
  ingredientsIncomplete: boolean;
  needs: readonly GroceryNeed[];
  prices: PriceIndex;
  quote: MenuBudgetQuote;
  weeklyBudget: number;
}): MenuBudgetBreakdown {
  const { quote } = input;
  const toBuy = shortageIngredientCost(input.needs, input.prices);
  const packagesIncomplete = quote.status === 'incomplete' || quote.status === 'unavailable';
  return {
    ingredients: { amountUah: roundUah(input.ingredientsUah), incomplete: input.ingredientsIncomplete },
    toBuy: { amountUah: toBuy.amountUah, incomplete: toBuy.unpriced > 0, items: toBuy.items },
    packages: { amountUah: roundUah(quote.amountUah), incomplete: packagesIncomplete, status: quote.status },
    remainingUah: quote.status === 'unavailable' ? null : roundUah(input.weeklyBudget - quote.amountUah),
    referencePriced: quote.basketReference + quote.estimatedIngredients,
    unpriced: Math.max(quote.unresolved, toBuy.unpriced),
  };
}
