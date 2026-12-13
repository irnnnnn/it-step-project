import { useCookbook } from '@/src/context/CookbookContext';
import { useMemo } from 'react';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { PLANNER_RECIPES, type PlannerRecipe } from '@/src/data/plannerRecipes';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { MenuEntryDialog } from '@/src/components/menu/MenuEntryDialog';
import { getResolvedMenuSelections, resolveMenuEntries, getMenuSlots, getRecipeMenuDraft } from '@/src/lib/mealPlan';
import { createMenuBudgetEvaluator, withMenuConflicts } from '@/src/lib/menuBudget';

const publicCatalog = new Map(PLANNER_RECIPES.map((item) => [item.id, item]));

export function ScheduleSubstitutedRecipe({ recipe, servings, onClose, onSave }: {
  recipe: PlannerRecipe; servings: number; onClose: () => void; onSave: () => void;
}) {
  const { planningPantryStock, datedPlanningPantry, selectedStore, setSelectedStoreId, budgetBasket, preparedMenuBatches } = useCart();
  const { menuEntries, recipeRestrictions, selectedMeals, selectedDays, weeklyBudget, saveMenuEntry } = usePlanner();
  const store = selectedStore ?? SUPERMARKETS[0];
  const evaluate = useMemo(() => createMenuBudgetEvaluator(planningPantryStock, store, budgetBasket, datedPlanningPantry), [planningPantryStock, datedPlanningPantry, store, budgetBasket]);
  const { personalCatalog } = useCookbook();
  const catalog = useMemo(() => new Map([...publicCatalog, ...personalCatalog]), [personalCatalog]);
  const rows = useMemo(() => resolveMenuEntries(menuEntries, catalog, recipeRestrictions, undefined, preparedMenuBatches),
    [menuEntries, catalog, recipeRestrictions, preparedMenuBatches]);
  const existing = useMemo(() => getResolvedMenuSelections(rows, undefined, preparedMenuBatches), [rows, preparedMenuBatches]);
  return <MenuEntryDialog fixedRecipe recipes={[recipe]} weeklyBudget={weeklyBudget}
    initial={getRecipeMenuDraft(recipe, getMenuSlots(selectedDays, selectedMeals), menuEntries, servings)}
    estimateChange={(chosen, quantity) => withMenuConflicts(evaluate([...existing, { recipe: chosen, servings: quantity }]), rows.filter(({ conflict }) => conflict).length)}
    onClose={onClose} onSave={async (draft) => {
      if (!selectedStore) setSelectedStoreId(store.id);
      if (!await saveMenuEntry(draft)) return false;
      onSave();
      return true;
    }} />;
}
