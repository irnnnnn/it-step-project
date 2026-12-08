import type { DemoRecipe, RecipeStep, RecipeSummary } from '@/src/types/navigation';
import type { PlannerRecipe } from './plannerRecipes';
import { recipeDetailBatches } from './recipeDetailBatches';

type LocalizedSteps = { uk: RecipeStep[]; en: RecipeStep[] };

export function getLoadedRecipe(recipe: RecipeSummary): DemoRecipe | undefined {
  return recipe.steps && recipe.english.steps && (!recipe.ingredientVariant || getLoadedRecipe(recipe.ingredientVariant.source))
    ? recipe as DemoRecipe : undefined;
}

export async function loadRecipeDetails(recipe: RecipeSummary): Promise<DemoRecipe> {
  const loaded = getLoadedRecipe(recipe);
  if (loaded) return loaded;
  const { detailBatch, alternatives } = recipe as PlannerRecipe;
  const loader = detailBatch === undefined ? undefined : recipeDetailBatches[detailBatch];
  const rows = loader ? (await loader()).default as Record<string, LocalizedSteps> : undefined;
  const localized = rows?.[recipe.id];
  if (!localized?.uk.length || !localized.en.length) throw new Error('Recipe instructions unavailable');
  const method = alternatives?.find(({ label }) => label.en === recipe.methodLabel?.en);
  const steps = (language: keyof LocalizedSteps) => localized[language].map((step) => {
    const replacement = method?.steps.find(({ stepNumber }) => stepNumber === step.stepNumber);
    return replacement ? { ...step, instruction: replacement[language] } : step;
  });
  const { ingredientVariant, ...summary } = recipe;
  return {
    ...summary, steps: steps('uk'), english: { ...recipe.english, steps: steps('en') },
    ...(ingredientVariant && {
      ingredientVariant: { ...ingredientVariant, source: await loadRecipeDetails(ingredientVariant.source) },
    }),
  };
}
