import { INGREDIENT_PORTION_WEIGHTS } from '@/src/data/ingredientPortionWeights';
import { normalizeRecipeAmount, readGroceryPackage } from '@/src/lib/groceryRequirements';
import type { DemoRecipe, RecipeAmount } from '@/src/types/navigation';
import type { SupermarketInfo } from '@/src/types/supermarket';

export interface RecipeServingCost {
  amountUah: number;
  unpriced: number;
}

export function getRecipePriceIndex(store: SupermarketInfo) {
  return new Map(store.products.map(({ pantryMatchId, unit, priceUah }) =>
    [pantryMatchId, { pack: readGroceryPackage(unit), priceUah }] as const
  ));
}

function toGrams(pantryId: string, amount: RecipeAmount): number | undefined {
  if (amount.unit === 'g') return amount.value;
  const weight = INGREDIENT_PORTION_WEIGHTS[pantryId]?.[amount.unit];
  return weight === undefined ? undefined : amount.value * weight;
}

export function estimateRecipeServingCost(recipe: DemoRecipe, prices: ReturnType<typeof getRecipePriceIndex>): RecipeServingCost {
  let total = 0;
  let unpriced = 0;

  for (const [index, ingredient] of recipe.ingredients.entries()) {
    if (ingredient.amount === null) continue;
    const { pantryId } = ingredient;

    // Plain cooking water is a household input and has no store SKU in this catalog.
    if (!pantryId && /^(?:(?:iced|cold|hot|warm|boiling) )?water$/i.test(recipe.english.ingredients[index]?.name?.trim() ?? '')) continue;
    const product = pantryId ? prices.get(pantryId) : undefined;
    if (!pantryId || !product?.pack) {
      unpriced++;
      continue;
    }

    const needed = normalizeRecipeAmount(ingredient.amount);
    let fraction: number;
    if (needed.unit === product.pack.unit) {
      fraction = needed.value / product.pack.value;
    } else {
      const neededGrams = toGrams(pantryId, needed);
      const packGrams = toGrams(pantryId, product.pack);
      if (neededGrams === undefined || packGrams === undefined) {
        unpriced++;
        continue;
      }
      fraction = neededGrams / packGrams;
    }
    total += fraction * product.priceUah;
  }

  return { amountUah: Math.round(total * 100 / recipe.baseServings) / 100, unpriced };
}
