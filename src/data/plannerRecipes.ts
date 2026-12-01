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
  SupermarketInfo,
} from '@/src/types/supermarket';
import { getStoreProductByPantryId } from '@/src/data/supermarkets';

export interface PlannerRecipe extends DemoRecipe {
  meals: MealTypeId[];
  diets: DietStyleId[];
  vibes: RecipeVibeId[];
  allergens: AllergenId[];
  dislikableIngredients: DislikedFoodId[];
  appliances: KitchenApplianceId[];
  pantryIds: string[];
}

export const PLANNER_RECIPES = [
  ...(legacyRecipes as PlannerRecipe[]),
  ...(worldRecipes as PlannerRecipe[]),
];

export function calculateRecipeBuyCostUah(
  recipe: PlannerRecipe,
  pantryIds: string[],
  store: SupermarketInfo | null
): { missingPantryIds: string[]; estimatedBuyUah: number } {
  const available = new Set(pantryIds);
  const missingPantryIds = recipe.pantryIds.filter((id) => !available.has(id));

  if (!store) {
    return { missingPantryIds, estimatedBuyUah: 0 };
  }

  let total = 0;
  for (const pid of missingPantryIds) {
    const prod = getStoreProductByPantryId(store, pid);
    if (prod) {
      total += prod.priceUah;
    }
  }
  return {
    missingPantryIds,
    estimatedBuyUah: Math.round(total * 100) / 100,
  };
}
