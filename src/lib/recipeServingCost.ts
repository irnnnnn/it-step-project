import { getIngredient } from '@/src/data/ingredients';
import { INGREDIENT_PORTION_WEIGHTS } from '@/src/data/ingredientPortionWeights';
import { normalizeRecipeAmount, readGroceryPackage } from '@/src/lib/groceryRequirements';
import type { DemoRecipe, RecipeAmount } from '@/src/types/navigation';
import type { SupermarketInfo } from '@/src/types/supermarket';

export interface RecipeServingCost {
  amountUah: number;
  unpriced: number;
}

export function getRecipePriceIndex(store: SupermarketInfo) {
  return new Map(store.products.map(({ pantryMatchId, unit, priceUah, package: pack }) =>
    [pantryMatchId, { pack: pack?.basis === 'prepared' ? null : pack?.amount ?? readGroceryPackage(unit), priceUah }] as const
  ));
}

function toGrams(pantryId: string, amount: RecipeAmount): number | undefined {
  if (amount.unit === 'g') return amount.value;
  const weight = INGREDIENT_PORTION_WEIGHTS[pantryId]?.[amount.unit];
  return weight === undefined ? undefined : amount.value * weight;
}

export function estimateQuantityInUnit(pantryId: string, amount: RecipeAmount, unit: RecipeAmount['unit']) {
  if (amount.unit === unit) return amount.value;
  const grams = toGrams(pantryId, amount);
  const gramsPerTargetUnit = toGrams(pantryId, { unit, value: 1 });
  return grams === undefined || gramsPerTargetUnit === undefined ? undefined : grams / gramsPerTargetUnit;
}

export function isPlainCookingWater(name: string) {
  return /^(?:(?:iced|cold|hot|warm|boiling) )?water$/i.test(name.trim());
}

export function estimateRecipeServingCost(recipe: DemoRecipe, prices: ReturnType<typeof getRecipePriceIndex>): RecipeServingCost {
  let total = 0;
  let unpriced = 0;

  for (const [index, ingredient] of recipe.ingredients.entries()) {
    if (ingredient.amount === null) continue;
    const pantryId = ingredient.ingredientId ?? ingredient.pantryId;
    if (getIngredient(pantryId)?.kind === 'household') continue;
    if (ingredient.measurementBasis === 'cooked') {
      unpriced++;
      continue;
    }

    // Plain cooking water is a household input and has no store SKU in this catalog.
    if (!pantryId && isPlainCookingWater(recipe.english.ingredients[index]?.name ?? '')) continue;
    const product = pantryId ? prices.get(pantryId) : undefined;
    if (!pantryId || !product?.pack) {
      unpriced++;
      continue;
    }

    const needed = normalizeRecipeAmount(ingredient.amount);
    const amount = estimateQuantityInUnit(pantryId, needed, product.pack.unit);
    if (amount === undefined) {
      unpriced++;
      continue;
    }
    total += amount / product.pack.value * product.priceUah;
  }

  return { amountUah: Math.round(total * 100 / recipe.baseServings) / 100, unpriced };
}
