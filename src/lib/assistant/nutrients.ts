import { getIngredient } from '@/src/data/ingredients';
import type { RecipeNutrition } from '@/src/types/navigation';
import type { GeneratedRecipe } from './contract';

export function generatedAllergens(recipe: GeneratedRecipe) {
  return [...new Set(recipe.ingredients.flatMap(({ id }) => getIngredient(id)?.allergens ?? []))];
}


export function generatedNutrition(recipe: GeneratedRecipe): RecipeNutrition | null {
  if (recipe.ingredients.some(({ id, unit }) => unit !== 'g' || !getIngredient(id)?.nutritionPer100g)) return null;
  const keys = ['kcal', 'proteinG', 'fatG', 'carbsG'] as const;
  const total = (key: typeof keys[number]) => recipe.ingredients.reduce((sum, item) =>
    sum + getIngredient(item.id)!.nutritionPer100g![key] * item.quantity / 100 / recipe.servings, 0);
  return { kcal: total('kcal'), proteinG: total('proteinG'), fatG: total('fatG'), carbsG: total('carbsG') };
}

