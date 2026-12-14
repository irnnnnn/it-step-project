import type { PantryStock } from '@/src/data/pantryStock';
import type { PlannerRecipe, RecipeAlternative } from '@/src/data/plannerRecipes';
import type { RecipeStep } from '@/src/types/navigation';
import type { AllergenId, DietStyleId, DislikedFoodId, KitchenApplianceId, SupermarketInfo } from '@/src/types/supermarket';
import { type DatedPantry, createGroceryCalculator } from '@/src/lib/groceryRequirements';
import { createGroceryQuote } from '@/src/lib/menuBudget';
import { getIngredient } from '@/src/data/ingredients';

export interface RecipeRestrictions {
  selectedAllergens: readonly AllergenId[];
  selectedDislikes: readonly DislikedFoodId[];
  avoidedIngredients?: readonly string[];
  selectedDiet: DietStyleId;
  accountDiet?: DietStyleId;
  selectedAppliances?: readonly KitchenApplianceId[];
}

export type RecipeApplianceFilter = 'any' | 'none' | KitchenApplianceId;

export function isCompatibleDiet(recipe: PlannerRecipe, diet: DietStyleId): boolean {
  return diet === 'no_limits' || recipe.diets.includes(diet);
}

export function getCompatibleRecipe<T extends PlannerRecipe>(
  recipe: T,
  restrictions: RecipeRestrictions,
  applianceFilter: RecipeApplianceFilter = 'any',
): T | null {
  const { selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances } = restrictions;
  if (
    recipe.requiresRetiredAppliance ||
    (recipe.personalSource && selectedAllergens.length > 0 && recipe.ingredients.some(({ ingredientId }) => !ingredientId)) ||
    (recipe.personalSource === 'ai' && selectedDislikes.length > 0) ||
    recipe.allergens.some((id) => selectedAllergens.includes(id)) ||
    (selectedAllergens.length > 0 && recipe.ingredients.some(({ ingredientId, pantryId }) =>
      getIngredient(ingredientId ?? pantryId)?.allergens?.some((id) => selectedAllergens.includes(id)))) ||
    recipe.dislikableIngredients.some((id) => selectedDislikes.includes(id)) ||
    (restrictions.avoidedIngredients?.length && recipe.ingredients.some(({ ingredientId, pantryId }) =>
      restrictions.avoidedIngredients?.includes(ingredientId ?? pantryId ?? ''))) ||
    !isCompatibleDiet(recipe, selectedDiet) || (restrictions.accountDiet && !isCompatibleDiet(recipe, restrictions.accountDiet))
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

  const updateSteps = (steps: RecipeStep[] | undefined, language: 'uk' | 'en') => steps?.map((step) => {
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
      (recipe.steps ? recipe.steps.some((step) => step.stepNumber === stepNumber) &&
        recipe.english.steps?.some((step) => step.stepNumber === stepNumber) : recipe.stepNumbers?.includes(stepNumber))
    );
}

export type PantryMatchStatus = 'empty' | 'full' | 'partial' | 'unknown' | 'missing';

export function createRecipeMatcher(pantry: Readonly<Record<string, PantryStock>>, store: SupermarketInfo | null, dated?: DatedPantry) {
  const calculate = createGroceryCalculator(pantry, store, dated);
  const quote = store ? createGroceryQuote(pantry, store) : undefined;
  const emptyPantry = Object.keys(pantry).length === 0;
  return (recipe: PlannerRecipe, servings: number, preferenceScore = 0) => {
    const groceries = calculate([{ recipe, servings }]);
    const { total, covered, unknownQuantities } = groceries;
    const missingIngredients = total - covered;
    const fullyCovered = total > 0 && missingIngredients === 0;
    const coverage = groceries.coverage / Math.max(1, total);

    let pantryStatus: PantryMatchStatus = 'missing';
    if (fullyCovered) pantryStatus = 'full';
    else if (emptyPantry) pantryStatus = 'empty';
    else if (coverage > 0) pantryStatus = 'partial';
    else if (unknownQuantities > 0) pantryStatus = 'unknown';

    const purchaseQuote = quote?.(groceries);
    const unpriced = purchaseQuote?.unresolved ?? new Set(groceries.review.map(({ pantryId }) => pantryId)).size;

    return {
      recipe,
      preferenceScore,
      coverage,
      fullyCovered,
      pantryStatus,
      unknownQuantities,
      missingIngredients,
      requiredIngredients: total,
      percent: fullyCovered ? 100 : Math.min(99, Math.round(coverage * 100)),
      estimatedBuyUah: purchaseQuote?.amountUah ?? groceries.estimatedBuyUah,
      basketUah: purchaseQuote?.basketUah ?? groceries.estimatedBuyUah,
      basketUnpriced: purchaseQuote?.basketUnpriced ?? groceries.review.length,
      basketReference: purchaseQuote?.basketReference ?? 0,
      reserveUah: purchaseQuote?.reserveUah ?? 0,
      unpriced,
    };
  };
}

export function getRecipeMatch(
  recipe: PlannerRecipe,
  servings: number,
  pantry: Readonly<Record<string, PantryStock>>,
  store: SupermarketInfo | null,
  preferenceScore = 0,
) {
  return createRecipeMatcher(pantry, store)(recipe, servings, preferenceScore);
}

export type RecipeMatch = ReturnType<typeof getRecipeMatch>;

const difficultyOrder = { easy: 0, medium: 1, hard: 2 };

export function compareRecipePurchaseCosts(a: RecipeMatch, b: RecipeMatch, direction: 1 | -1 = 1) {
  return Number(a.unpriced > 0) - Number(b.unpriced > 0) ||
    a.unpriced - b.unpriced ||
    direction * (a.estimatedBuyUah - b.estimatedBuyUah);
}

export function compareRecipeMatches(a: RecipeMatch, b: RecipeMatch): number {
  const duration = (recipe: PlannerRecipe) => recipe.cookingTimeMinutes + (recipe.waitingTimeMinutes ?? 0);
  const stableOrder = () => a.recipe.id.localeCompare(b.recipe.id, 'en');
  if (a.pantryStatus === 'empty' && b.pantryStatus === 'empty') {
    return (difficultyOrder[a.recipe.difficulty] ?? 0) - (difficultyOrder[b.recipe.difficulty] ?? 0) ||
      Number(Boolean(b.recipe.vibes?.includes('home_classic'))) - Number(Boolean(a.recipe.vibes?.includes('home_classic'))) ||
      Number(a.unpriced > 0) - Number(b.unpriced > 0) ||
      a.unpriced - b.unpriced ||
      b.preferenceScore - a.preferenceScore ||
      a.missingIngredients - b.missingIngredients ||
      a.estimatedBuyUah - b.estimatedBuyUah ||
      duration(a.recipe) - duration(b.recipe) || stableOrder();
  }

  return Number(b.fullyCovered) - Number(a.fullyCovered) ||
    b.coverage - a.coverage ||
    compareRecipePurchaseCosts(a, b) ||
    b.preferenceScore - a.preferenceScore ||
    duration(a.recipe) - duration(b.recipe) || stableOrder();
}
