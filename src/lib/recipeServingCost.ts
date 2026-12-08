import { getIngredient } from '@/src/data/ingredients';
import { INGREDIENT_PORTION_WEIGHTS } from '@/src/data/ingredientPortionWeights';
import { normalizeRecipeAmount } from '@/src/lib/measurementUnits';
import { scaleIngredientAmount } from '@/src/lib/recipePortions';
import { getOfferPriceStatus, getProductPack, getStoreOfferIndex, roundUah } from '@/src/lib/retailMath';
import type { RecipeSummary, RecipeAmount } from '@/src/types/navigation';
import type { SupermarketInfo } from '@/src/types/supermarket';
import type { RecipeSelection } from '@/src/lib/groceryRequirements';

export interface RecipeServingCost {
  amountUah: number;
  unpriced: number;
  usesReference: boolean;
}

export function getRecipePriceIndex(store: SupermarketInfo) {
  return new Map([...getStoreOfferIndex(store)].map(([id, product]) =>
    [id, { pack: getProductPack(product, true), priceUah: product.priceUah,
      verified: getOfferPriceStatus(product) === 'verified' }] as const
  ));
}

function toGrams(pantryId: string, amount: RecipeAmount): number | undefined {
  if (amount.unit === 'g') return amount.value;
  const weight = INGREDIENT_PORTION_WEIGHTS[pantryId]?.[amount.unit];
  return weight === undefined ? undefined : amount.value * weight;
}

export function estimateQuantityInUnit(pantryId: string, amount: RecipeAmount, unit: RecipeAmount['unit']) {
  if (amount.unit === unit) return amount.value;
  // A whole food portion and its liquid form do not establish a usable yield.
  if (amount.unit !== 'g' && unit !== 'g') return undefined;
  const grams = toGrams(pantryId, amount);
  const gramsPerTargetUnit = toGrams(pantryId, { unit, value: 1 });
  return grams === undefined || gramsPerTargetUnit === undefined ? undefined : grams / gramsPerTargetUnit;
}

export function isPlainCookingWater(name: string) {
  return /^(?:(?:iced|cold|hot|warm|boiling) )?water$/i.test(name.trim());
}

// Leave the cost of quantities used unrounded until the serving or menu total is displayed.
export function estimateRecipeIngredientCost(
  recipe: RecipeSummary, prices: ReturnType<typeof getRecipePriceIndex>, servings: number,
): RecipeServingCost {
  let amountUah = 0;
  let unpriced = 0;
  let usesReference = false;

  for (const [index, ingredient] of recipe.ingredients.entries()) {
    const pantryId = ingredient.ingredientId ?? ingredient.pantryId;
    if (getIngredient(pantryId)?.kind === 'household' ||
      (!pantryId && isPlainCookingWater(recipe.english.ingredients[index]?.name ?? ''))) continue;

    const product = pantryId ? prices.get(pantryId) : undefined;
    const scaled = scaleIngredientAmount(ingredient.amount, recipe.baseServings, servings);
    if (!scaled || ingredient.measurementBasis || !pantryId || !product?.pack) {
      unpriced++;
      continue;
    }

    const needed = normalizeRecipeAmount(scaled);
    const amount = estimateQuantityInUnit(pantryId, needed, product.pack.unit);
    if (amount === undefined) {
      unpriced++;
      continue;
    }
    usesReference ||= !product.verified || needed.unit !== product.pack.unit;
    amountUah += amount / product.pack.value * product.priceUah;
  }

  return { amountUah, unpriced, usesReference };
}

export function estimateRecipeServingCost(recipe: RecipeSummary, prices: ReturnType<typeof getRecipePriceIndex>): RecipeServingCost {
  const cost = estimateRecipeIngredientCost(recipe, prices, 1);
  return { ...cost, amountUah: roundUah(cost.amountUah) };
}

export function estimateMenuIngredientCost(selections: readonly RecipeSelection[], prices: ReturnType<typeof getRecipePriceIndex>) {
  let amountUah = 0;
  let unpriced = 0;
  let servings = 0;
  let usesReference = false;
  for (const { recipe, servings: portions } of selections) {
    const cost = estimateRecipeIngredientCost(recipe, prices, portions);
    amountUah += cost.amountUah;
    unpriced += cost.unpriced;
    usesReference ||= cost.usesReference;
    servings += portions;
  }
  return { amountUah: roundUah(amountUah), unpriced, servings, usesReference, perServingUah: servings ? roundUah(amountUah / servings) : null };
}
