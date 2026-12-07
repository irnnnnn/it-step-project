import { calculateRecipeNutritionTotal } from '@/src/lib/recipePortions';
import type { MenuEntry } from '@/src/lib/mealPlan';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import type { RecipeNutrition } from '@/src/types/navigation';

export function summarizeMenuNutrition(
  rows: readonly { entry: MenuEntry; recipe: PlannerRecipe | null }[],
  people: number,
) {
  const nutrients: RecipeNutrition = { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 };
  let servings = 0;
  let complete = true;
  let hasKnownValues = false;
  for (const { entry, recipe } of rows) {
    servings += entry.servings;
    const nutrition = recipe?.nutrition;
    if (!nutrition || recipe.ingredientVariant?.nutrition === 'partial' ||
        ![nutrition.kcal, nutrition.proteinG, nutrition.fatG, nutrition.carbsG].every((amount) => Number.isFinite(amount) && amount >= 0)) {
      complete = false;
      continue;
    }
    hasKnownValues = true;
    const total = calculateRecipeNutritionTotal(nutrition, entry.servings);
    nutrients.kcal += total.kcal;
    nutrients.proteinG += total.proteinG;
    nutrients.fatG += total.fatG;
    nutrients.carbsG += total.carbsG;
  }
  const plannedDays = new Set(rows.map(({ entry }) => entry.day)).size;
  const denominator = people * plannedDays;
  const dailyPerPerson = hasKnownValues && denominator > 0 ? {
    kcal: nutrients.kcal / denominator,
    proteinG: nutrients.proteinG / denominator,
    fatG: nutrients.fatG / denominator,
    carbsG: nutrients.carbsG / denominator,
  } : undefined;
  return { servings, plannedDays, dailyPerPerson, complete };
}
