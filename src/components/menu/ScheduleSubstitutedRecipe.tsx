import { useMemo } from 'react';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { PLANNER_RECIPES, type PlannerRecipe } from '@/src/data/plannerRecipes';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { MenuEntryDialog } from '@/src/components/menu/MenuEntryDialog';
import { getResolvedMenuSelections, resolveMenuEntries, getMenuSlots, getRecipeMenuDraft } from '@/src/lib/mealPlan';
import { createMenuBudgetEvaluator, withMenuConflicts } from '@/src/lib/menuBudget';

const catalog = new Map(PLANNER_RECIPES.map((item) => [item.id, item]));

export function ScheduleSubstitutedRecipe({ recipe, servings, onClose, onSave }: {
  recipe: PlannerRecipe; servings: number; onClose: () => void; onSave: () => void;
}) {
  const { planningPantryStock, datedPlanningPantry, selectedStore, setSelectedStoreId, budgetBasket, preparedMenuBatches } = useCart();
  const { menuEntries, recipeRestrictions, selectedMeals, selectedDays, weeklyBudget, saveMenuEntry } = usePlanner();
  const store = selectedStore ?? SUPERMARKETS[0];
  const evaluate = useMemo(() => createMenuBudgetEvaluator(planningPantryStock, store, budgetBasket, datedPlanningPantry), [planningPantryStock, datedPlanningPantry, store, budgetBasket]);
  const rows = useMemo(() => resolveMenuEntries(menuEntries, catalog, recipeRestrictions, undefined, preparedMenuBatches),
    [menuEntries, recipeRestrictions, preparedMenuBatches]);
  const existing = useMemo(() => getResolvedMenuSelections(rows, undefined, preparedMenuBatches), [rows, preparedMenuBatches]);
  return <MenuEntryDialog fixedRecipe recipes={[recipe]} weeklyBudget={weeklyBudget}
    initial={getRecipeMenuDraft(recipe, getMenuSlots(selectedDays, selectedMeals), menuEntries, servings)}
    estimateChange={(chosen, quantity) => withMenuConflicts(evaluate([...existing, { recipe: chosen, servings: quantity }]), rows.filter(({ conflict }) => conflict).length)}
    onClose={onClose} onSave={(draft) => {
      if (!selectedStore) setSelectedStoreId(store.id);
      saveMenuEntry(draft);
      onSave();
    }} />;
}
