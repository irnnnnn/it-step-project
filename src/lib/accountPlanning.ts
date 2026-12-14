import { activeAppliances, MEAL_OPTIONS, WEEK_DAYS } from '@/src/data/planner';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import type { UserPayload } from '@/src/lib/firebase/userSchema';
import { MENU_DIFFICULTY, type MenuPreferences } from '@/src/lib/menuPreferences';
import type { PlannerState } from '@/src/lib/plannerStorage';
import type { RecipeRestrictions } from '@/src/lib/recipeMatching';
import type { SupermarketInfo } from '@/src/types/supermarket';

type Food = UserPayload<'foodPreferences'>;
type Household = UserPayload<'householdDefaults'>;
type Shopping = UserPayload<'shoppingPreferences'>;
type Goal = UserPayload<'nutritionGoals'>['goal'];

export function accountRecipeRestrictions(current: RecipeRestrictions, food: Food, useFoodDefaults = false): RecipeRestrictions {
  return {
    avoidedIngredients: food.avoidedIngredients,
    selectedAllergens: [...new Set([...current.selectedAllergens, ...food.allergens])],
    selectedDislikes: useFoodDefaults ? [...new Set([...current.selectedDislikes, ...food.disliked])] : current.selectedDislikes,
    accountDiet: useFoodDefaults ? food.diet ?? undefined : current.accountDiet,
    selectedDiet: current.selectedDiet,
    selectedAppliances: useFoodDefaults && food.appliances !== null
      ? activeAppliances(food.appliances).filter((id) => !current.selectedAppliances || current.selectedAppliances.includes(id))
      : current.selectedAppliances,
  };
}

export function accountGenerationPreferences(current: MenuPreferences, food: Food): MenuPreferences {
  const maxMinutes = food.maxMinutes || current.maxMinutes;
  return { ...current,
    maxMinutes: current.maxMinutes > 0 && current.maxMinutes < maxMinutes ? current.maxMinutes : maxMinutes,
    maxDifficulty: food.maxDifficulty && MENU_DIFFICULTY[food.maxDifficulty] < MENU_DIFFICULTY[current.maxDifficulty]
      ? food.maxDifficulty : current.maxDifficulty,
  };
}

export function applyAccountMenuDefaults(plan: PlannerState, food: Food, household: Household, shopping: Shopping, goal: Goal = null): PlannerState {
  const currentMeals = household.meals.length ? household.meals : plan.selectedMeals;
  const mealOrder = [...new Set([...currentMeals, ...MEAL_OPTIONS.map(({ id }) => id)])];
  const cookDays = household.cookDays;
  return {
    ...plan,
    diners: { adults: household.adults ?? plan.diners.adults, children: household.children ?? plan.diners.children },
    selectedMeals: household.mealsPerDay === null ? currentMeals : mealOrder.slice(0, household.mealsPerDay),
    selectedDays: cookDays ? Array.from({ length: cookDays }, (_, index) => WEEK_DAYS[Math.floor(index * 7 / cookDays)].id)
      : plan.selectedDays,
    selectedDislikes: food.disliked.length ? food.disliked : plan.selectedDislikes,
    selectedDiet: food.diet ?? plan.selectedDiet,
    selectedAppliances: food.appliances === null ? plan.selectedAppliances : activeAppliances(food.appliances),
    hasSelectedAppliances: food.appliances !== null || plan.hasSelectedAppliances,
    weeklyBudget: shopping.budget ?? plan.weeklyBudget,
    menuPreferences: {
      ...plan.menuPreferences,
      mode: shopping.mode ?? (goal === 'budget' ? 'economy' : plan.menuPreferences.mode),
      useLeftovers: household.useLeftovers ?? (goal === 'less-waste' || plan.menuPreferences.useLeftovers),
      maxMinutes: food.maxMinutes ?? plan.menuPreferences.maxMinutes,
      maxDifficulty: food.maxDifficulty ?? plan.menuPreferences.maxDifficulty,
    },
  };
}

export function personalRecipeScore(recipe: PlannerRecipe, food: Food, goal: Goal = null) {
  const ingredients = new Set(recipe.ingredients.flatMap(({ ingredientId, pantryId }) => ingredientId ?? pantryId ?? []));
  const preference = (food.cuisines.includes(recipe.origin) ? 3 : 0) + food.favorites.filter((ingredient) => ingredients.has(ingredient)).length;
  if (goal === 'quick') return preference + Math.max(0, 3 - (recipe.cookingTimeMinutes + (recipe.waitingTimeMinutes ?? 0)) / 20);
  if (goal === 'protein' && recipe.ingredientVariant?.nutrition !== 'partial' && recipe.nutrition && Number.isFinite(recipe.nutrition.proteinG)) {
    return preference + Math.min(3, recipe.nutrition.proteinG / 12);
  }
  return preference;
}

export function orderPreferredStores(stores: readonly SupermarketInfo[], shopping: Shopping) {
  const ids = [shopping.store, ...shopping.priorities];
  return [...stores].sort((a, b) => {
    const index = (id: SupermarketInfo['id']) => ids.includes(id) ? ids.indexOf(id) : ids.length;
    return index(a.id) - index(b.id);
  });
}
