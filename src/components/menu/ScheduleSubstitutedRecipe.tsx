import { useMemo } from 'react';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { PLANNER_RECIPES, type PlannerRecipe } from '@/src/data/plannerRecipes';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { MenuEntryDialog } from '@/src/components/menu/MenuEntryDialog';
import { getMenuRecipeSelections, getMenuSlots, getRecipeMenuDraft } from '@/src/lib/mealPlan';
import { createMenuBudgetEvaluator } from '@/src/lib/menuBudget';
import { applyRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';

const catalog = new Map(PLANNER_RECIPES.map((item) => [item.id, item]));

export function ScheduleSubstitutedRecipe({ recipe, servings, onClose, onSave }: {
  recipe: PlannerRecipe; servings: number; onClose: () => void; onSave: () => void;
}) {
  const { planningPantryStock, selectedStore, setSelectedStoreId, getBudgetCartQuantities } = useCart();
  const { menuEntries, recipeSubstitutions, recipeRestrictions, selectedMeals, selectedDays, weeklyBudget, saveMenuEntry } = usePlanner();
  const store = selectedStore ?? SUPERMARKETS[0];
  const evaluate = useMemo(() => createMenuBudgetEvaluator(planningPantryStock, store, getBudgetCartQuantities), [planningPantryStock, store, getBudgetCartQuantities]);
  const existing = useMemo(() => getMenuRecipeSelections(menuEntries, catalog, recipeRestrictions, (source) =>
    applyRecipeSubstitutions(source, recipeSubstitutions[source.id], recipeRestrictions)), [menuEntries, recipeRestrictions, recipeSubstitutions]);
  return <MenuEntryDialog fixedRecipe recipes={[recipe]} weeklyBudget={weeklyBudget}
    initial={getRecipeMenuDraft(recipe, getMenuSlots(selectedDays, selectedMeals), menuEntries, servings)}
    estimateChange={(chosen, quantity) => evaluate([...existing, { recipe: chosen, servings: quantity }])}
    onClose={onClose} onSave={(draft) => {
      if (!selectedStore) setSelectedStoreId(store.id);
      saveMenuEntry(draft);
      onSave();
    }} />;
}
