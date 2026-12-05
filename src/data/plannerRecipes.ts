import { getIngredient } from '@/src/data/ingredients';
import homeRecipes from '@/src/data/homeRecipes.json';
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

export type RecipeDifficulty = 'easy' | 'medium' | 'hard';
export type RecipeDishType = 'starter' | 'soup' | 'salad' | 'main' | 'side' | 'dessert' | 'bread' | 'drink' | 'sauce';

export interface PlannerRecipe extends DemoRecipe {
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
}

export type CatalogRecipe = Omit<PlannerRecipe, 'ingredients' | 'pantryIds'> & {
  ingredients: (Omit<DemoRecipe['ingredients'][number], 'pantryId' | 'ingredientId'> & { ingredientId: string })[];
};

export const RAW_RECIPES = [...legacyRecipes, ...worldRecipes, ...homeRecipes] as CatalogRecipe[];

export const PLANNER_RECIPES: PlannerRecipe[] = RAW_RECIPES.map((recipe) => {
  const ingredients = recipe.ingredients.map((ingredient) => ({
    ...ingredient,
    pantryId: getIngredient(ingredient.ingredientId)?.kind ? undefined : ingredient.ingredientId,
  }));
  return { ...recipe, ingredients, pantryIds: [...new Set(ingredients.flatMap(({ pantryId }) => pantryId ? [pantryId] : []))] };
});
