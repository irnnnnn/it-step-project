import { hasCalendarSensitiveStock } from '@/src/lib/groceryRequirements';
import { WEEK_DAYS } from '@/src/data/planner';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { calculateGroceries, getPlannedServings } from '@/src/lib/groceryRequirements';
import { accountGenerationPreferences } from '@/src/lib/accountPlanning';
import { assessMenuCoverage, fillEmptyMenuSlots, getMenuSlots, getResolvedMenuSelections, isCompleteMeal, resolveMenuEntries, type AutoMenuOptions } from '@/src/lib/mealPlan';
import { createMenuBudgetEvaluator, withMenuConflicts } from '@/src/lib/menuBudget';
import { totalRecipeMinutes } from '@/src/lib/menuPreferences';
import { applyRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';
import type { useCart } from '@/src/context/CartContext';
import type { usePlanner } from '@/src/context/PlannerContext';
import type { usePersonalization } from '@/src/context/PersonalizationContext';
import type { useRecommendations } from '@/src/context/useRecommendations';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import type { PlanRequest } from './contract';
import type { RecipeRestrictions } from '@/src/lib/recipeMatching';
import { assistantCatalog, compatible } from './food';

export function buildAssistantMenu(request: PlanRequest, restrictions: RecipeRestrictions,
  planner: ReturnType<typeof usePlanner>, cart: ReturnType<typeof useCart>, profile: ReturnType<typeof usePersonalization>,
  model: ReturnType<typeof useRecommendations>, personalCatalog: ReadonlyMap<string, PlannerRecipe> = new Map()) {
  const catalog = new Map([...assistantCatalog, ...personalCatalog]);
  const { menuEntries, menuWeek, recipeRestrictions, selectedDays, selectedMeals, diners, plannedServings, weeklyBudget } = planner;
  const days = request.days ? WEEK_DAYS.slice(0, request.days).map(({ id }) => id) : selectedDays;
  const meals = request.meals.length ? request.meals : selectedMeals;
  const alteredDiners = request.adults !== undefined || request.children !== undefined;
  const servings = request.servings ?? (alteredDiners ? getPlannedServings({ adults: request.adults ?? diners.adults,
    children: request.children ?? diners.children }) : plannedServings);
  const budget = request.budget ?? weeklyBudget;
  const store = cart.selectedStore ?? SUPERMARKETS[0];
  const evaluate = createMenuBudgetEvaluator(cart.planningPantryStock, store, cart.budgetBasket, cart.datedPlanningPantry);
  const rows = resolveMenuEntries(menuEntries, catalog, recipeRestrictions, undefined, cart.preparedMenuBatches);
  const existingIncompatible = rows.filter(({ recipe }) => recipe && !compatible(recipe, restrictions)).length;
  const recipes = [...assistantCatalog.values()].flatMap((original) => {
    if (request.maxMinutes && totalRecipeMinutes(original) > request.maxMinutes) return [];
    const recipe = compatible(original, recipeRestrictions, restrictions);
    return recipe ? [applyRecipeSubstitutions(recipe, planner.recipeSubstitutions[recipe.id], recipeRestrictions)]
      .filter((item) => compatible(item, recipeRestrictions, restrictions)) : [];
  });
  const options: AutoMenuOptions = {
    slots: getMenuSlots(days, meals), recipes, servings, evaluate, weeklyBudget: budget, datedStock: hasCalendarSensitiveStock(cart.datedPlanningPantry),
    resolvedEntries: rows, excludedRecipeIds: planner.excludedRecipeIds, children: request.children ?? diners.children,
    selectedVibes: planner.selectedVibes, preferences: accountGenerationPreferences(planner.menuPreferences, profile.food),
    recipePreference: (recipe) => (model.evaluate(recipe)?.score ?? 0) / 8, preparedBatches: cart.preparedMenuBatches,
  };
  const draft = fillEmptyMenuSlots(menuEntries, options);
  const original = new Set(menuEntries.map(({ id }) => id));
  const added = draft.filter(({ id }) => !original.has(id));
  const updated = resolveMenuEntries(draft, catalog, recipeRestrictions, undefined, cart.preparedMenuBatches);
  const selections = getResolvedMenuSelections(updated, undefined, cart.preparedMenuBatches);
  const quote = withMenuConflicts(evaluate(selections), updated.filter(({ conflict }) => conflict).length);
  const eligibleRows = updated.map((row) => row.recipe && !compatible(row.recipe, restrictions)
    ? { ...row, recipe: null, conflict: 'restrictions' as const } : row);
  const coverage = assessMenuCoverage(draft, { ...options, resolvedEntries: eligibleRows, requireCompleteMeals: true });
  const mealsPreview = options.slots.map((slot) => {
    const rows = eligibleRows.filter(({ entry }) => entry.day === slot.day && entry.meal === slot.meal);
    return { ...slot,
      complete: isCompleteMeal(slot.meal, rows.flatMap(({ recipe }) => recipe ? [recipe] : [])),
      dishes: rows.map(({ entry }) => ({ entry, isNew: !original.has(entry.id) })),
    };
  });
  const groceries = calculateGroceries(selections, cart.planningPantryStock, store, cart.datedPlanningPantry);
  return { draft, added, quote, coverage, budget, groceries, store, existingIncompatible, menuWeek, mealsPreview };
}
