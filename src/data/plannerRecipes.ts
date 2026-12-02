import legacyRecipes from '@/src/data/legacyRecipes.json';
import worldRecipes from '@/src/data/worldRecipes.json';
import type { DemoRecipe } from '@/src/types/navigation';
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

export interface PlannerRecipe extends DemoRecipe {
  meals: MealTypeId[];
  diets: DietStyleId[];
  vibes: RecipeVibeId[];
  allergens: AllergenId[];
  dislikableIngredients: DislikedFoodId[];
  appliances: KitchenApplianceId[];
  alternatives?: RecipeAlternative[];
  pantryIds: string[];
}

export const PLANNER_RECIPES = [
  ...(legacyRecipes as PlannerRecipe[]),
  ...(worldRecipes as PlannerRecipe[]),
];
