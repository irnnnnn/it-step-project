import { decodeRecipeIndex } from './decodeRecipeIndex';
import recipeIndex from './recipeIndex.json';
import type { DemoRecipe, RecipeSummary } from '@/src/types/navigation';
import type {
  AllergenId,
  DietStyleId,
  DislikedFoodId,
  KitchenApplianceId,
  MealTypeId,
  RecipeVibeId,
} from '@/src/types/supermarket';

export interface RecipeAlternative {
  appliances: KitchenApplianceId[];
  label: NonNullable<DemoRecipe['methodLabel']>;
  steps: { stepNumber: string; uk: string; en: string }[];
}

export type RecipeDifficulty = 'easy' | 'medium' | 'hard';
export type RecipeDishType = 'starter' | 'soup' | 'salad' | 'main' | 'side' | 'dessert' | 'bread' | 'drink' | 'sauce';

export interface PlannerRecipe extends RecipeSummary {
  origin: string;
  difficulty: RecipeDifficulty;
  dishType: RecipeDishType;
  meals: MealTypeId[];
  diets: DietStyleId[];
  vibes: RecipeVibeId[];
  allergens: AllergenId[];
  dislikableIngredients: DislikedFoodId[];
  appliances: KitchenApplianceId[];
  alternatives?: RecipeAlternative[];
  pantryIds: string[];
  personalSource?: 'own' | 'ai';
  requiresRetiredAppliance?: true;
  detailBatch?: number;
  stepNumbers?: string[];
}

export type CatalogRecipe = Omit<PlannerRecipe, 'ingredients' | 'pantryIds'> & Pick<DemoRecipe, 'steps' | 'english'> & {
  ingredients: (Omit<DemoRecipe['ingredients'][number], 'pantryId' | 'ingredientId'> & { ingredientId: string })[];
};

export const PLANNER_RECIPES = decodeRecipeIndex(recipeIndex as Parameters<typeof decodeRecipeIndex>[0]);
