import { useMemo } from 'react';
import { PLANNER_RECIPES } from '@/src/data/plannerRecipes';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { getPlannedServings } from '@/src/lib/groceryRequirements';
import type { RecipeRestrictions } from '@/src/lib/recipeMatching';
import { createRecommendationModel } from '@/src/lib/recommendations';
import { useCart } from './CartContext';
import { useCookbook } from './CookbookContext';
import { usePersonalization } from './PersonalizationContext';
import { usePlanner } from './PlannerContext';

const catalog = new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe]));

export function useRecommendations(restrictions: RecipeRestrictions, usePlanStock = false) {
  const { food, goals, recommendations, household, shopping } = usePersonalization();
  const { usableStock, planningPantryStock, currentPantry, datedPlanningPantry, pantryDetails, pantryDay, selectedStore, cookingHistory } = useCart();
  const { cookbook } = useCookbook();
  const { plannedServings, diners, selectedMeals, weeklyBudget } = usePlanner();
  const pantry = usePlanStock ? planningPantryStock : usableStock;
  const dated = usePlanStock ? datedPlanningPantry : currentPantry;
  const servings = usePlanStock ? plannedServings : household.servings ??
    (household.adults !== null || household.children !== null
      ? getPlannedServings({ adults: household.adults ?? diners.adults, children: household.children ?? diners.children })
      : undefined);
  const mealsPerDay = household.mealsPerDay ?? (household.meals.length || (usePlanStock ? selectedMeals.length : 0) || null);
  const budget = usePlanStock ? weeklyBudget : shopping.budget;
  return useMemo(() => createRecommendationModel({
    pantry, dated, details: pantryDetails, store: selectedStore ?? SUPERMARKETS[0], food, goals,
    preferences: recommendations, history: cookingHistory, favoriteIds: cookbook.favoriteIds,
    recipes: catalog, restrictions, servings, mealsPerDay, weeklyBudget: budget, today: pantryDay,
  }), [pantry, dated, pantryDetails, selectedStore, food, goals, recommendations, cookingHistory, cookbook.favoriteIds,
    restrictions, servings, mealsPerDay, budget, pantryDay]);
}
