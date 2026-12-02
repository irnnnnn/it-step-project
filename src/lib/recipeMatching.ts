import type { PantryStock } from '@/src/data/pantryStock';
import type { PlannerRecipe, RecipeAlternative } from '@/src/data/plannerRecipes';
import type { RecipeStep } from '@/src/types/navigation';
import type { AllergenId, DietStyleId, DislikedFoodId, KitchenApplianceId, SupermarketInfo } from '@/src/types/supermarket';
import { calculateGroceries } from '@/src/lib/groceryRequirements';

export interface RecipeRestrictions {
  selectedAllergens: readonly AllergenId[];
  selectedDislikes: readonly DislikedFoodId[];
  selectedDiet: DietStyleId;
  selectedAppliances?: readonly KitchenApplianceId[];
}

export type RecipeApplianceFilter = 'any' | 'none' | KitchenApplianceId;

export function isCompatibleDiet(recipe: PlannerRecipe, diet: DietStyleId): boolean {
  return diet === 'no_limits' || recipe.diets.includes(diet);
}

export function getCompatibleRecipe(
  recipe: PlannerRecipe,
  restrictions: RecipeRestrictions,
  applianceFilter: RecipeApplianceFilter = 'any',
): PlannerRecipe | null {
  const { selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances } = restrictions;
  if (
    recipe.allergens.some((id) => selectedAllergens.includes(id)) ||
    recipe.dislikableIngredients.some((id) => selectedDislikes.includes(id)) ||
    !isCompatibleDiet(recipe, selectedDiet)
  ) return null;

  const matchesAppliances = (appliances: KitchenApplianceId[]) => {
    if (selectedAppliances && !appliances.every((id) => selectedAppliances.includes(id))) return false;
    if (applianceFilter === 'any') return true;
    if (applianceFilter === 'none') return appliances.length === 0;
    return appliances.includes(applianceFilter);
  };
  if (matchesAppliances(recipe.appliances)) return recipe;

  const alternative = recipe.alternatives?.find((method) =>
    matchesAppliances(method.appliances) && hasLocalizedInstructions(recipe, method)
  );
  if (!alternative) return null;

  const updateSteps = (steps: RecipeStep[], language: 'uk' | 'en') => steps.map((step) => {
    const replacement = alternative.steps.find(({ stepNumber }) => stepNumber === step.stepNumber);
    return replacement ? { ...step, instruction: replacement[language] } : step;
  });
  return {
    ...recipe,
    appliances: alternative.appliances,
    methodLabel: alternative.label,
    steps: updateSteps(recipe.steps, 'uk'),
    english: { ...recipe.english, steps: updateSteps(recipe.english.steps, 'en') },
  };
}

function hasLocalizedInstructions(recipe: PlannerRecipe, method: RecipeAlternative): boolean {
  const stepIds = new Set(method.steps.map(({ stepNumber }) => stepNumber));
  return Boolean(method.label.uk.trim() && method.label.en.trim()) &&
    stepIds.size > 0 && stepIds.size === method.steps.length &&
    method.steps.every(({ stepNumber, uk, en }) =>
      uk.trim() && en.trim() &&
      recipe.steps.some((step) => step.stepNumber === stepNumber) &&
      recipe.english.steps.some((step) => step.stepNumber === stepNumber)
    );
}

export function getRecipeMatch(
  recipe: PlannerRecipe,
  servings: number,
  pantry: Readonly<Record<string, PantryStock>>,
  store: SupermarketInfo | null,
  preferenceScore = 0,
) {
  const { needs, review, estimatedBuyUah } = calculateGroceries([{ recipe, servings }], pantry, store);
  const coverageByIngredient = new Map<string, number[]>();
  const hasMeasuredStock = (id: string) => (pantry[id]?.quantity ?? 0) > 0;

  // Each ingredient has equal weight. For to-taste entries only presence can be checked.
  for (const { pantryId, required, shortage } of needs) {
    const share = required && shortage
      ? 1 - shortage.value / required.value
      : Number(hasMeasuredStock(pantryId));
    const shares = coverageByIngredient.get(pantryId) ?? [];
    shares.push(share);
    coverageByIngredient.set(pantryId, shares);
  }

  let coverage = 0;
  let missingIngredients = 0;
  for (const shares of coverageByIngredient.values()) {
    if (shares.some((share) => share < 1)) missingIngredients++;
    coverage += shares.reduce((sum, share) => sum + share, 0) / shares.length;
  }
  const fullyCovered = coverageByIngredient.size > 0 && missingIngredients === 0;
  coverage /= Math.max(1, coverageByIngredient.size);
  const unpriced = review.filter(({ pantryId, required }) => required || !hasMeasuredStock(pantryId)).length;

  return {
    recipe,
    preferenceScore,
    coverage,
    fullyCovered,
    missingIngredients,
    percent: fullyCovered ? 100 : Math.min(99, Math.round(coverage * 100)),
    estimatedBuyUah,
    unpriced,
  };
}

export type RecipeMatch = ReturnType<typeof getRecipeMatch>;

export function compareRecipeMatches(a: RecipeMatch, b: RecipeMatch): number {
  return Number(b.fullyCovered) - Number(a.fullyCovered) ||
    b.coverage - a.coverage ||
    Number(a.unpriced > 0) - Number(b.unpriced > 0) ||
    a.unpriced - b.unpriced ||
    a.estimatedBuyUah - b.estimatedBuyUah ||
    b.preferenceScore - a.preferenceScore ||
    a.recipe.cookingTimeMinutes - b.recipe.cookingTimeMinutes;
}
