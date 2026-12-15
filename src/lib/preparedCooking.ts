import { withPantryLots, type CartState } from '@/src/lib/cartStorage';
import { previewConsumption, reverseConsumption, reverseLotConsumption, type CookedDish, type CookingDraft, type IngredientUse, type StockDeduction } from '@/src/lib/inventoryTransactions';
import { addPreparedDish, removePreparedDish, type PreparedDish } from '@/src/lib/preparedDishes';

/**
 * Records one cooking in a single state change: ingredients are deducted once, for the whole cooked batch, and the portions
 * kept for later become a prepared dish linked by cookingId. Using that dish later never touches the pantry.
 * Returns the previous state unchanged when the cooking is already recorded, the stock moved, or the dish cannot be added.
 */
export function recordCookingState(prev: CartState, draft: CookingDraft, ingredients: IngredientUse[], expected: StockDeduction[],
  kept: PreparedDish | null, today: string): CartState {
  if (prev.cookingHistory.some(({ id }) => id === draft.id)) return prev;
  if (kept && (kept.servings > draft.servings || kept.cookingId !== draft.id || kept.recipeId !== draft.recipeId)) return prev;
  const { deductions, pantryStock, pantryLots } = previewConsumption(prev.pantryStock, ingredients,
    { details: prev.pantryDetails, today, lots: prev.pantryLots });
  if (JSON.stringify(deductions) !== JSON.stringify(expected)) return prev;
  const record: CookedDish = { ...draft, deductions, reversed: false };
  let preparedDishes = prev.preparedDishes;
  if (kept) {
    const added = addPreparedDish({ dishes: prev.preparedDishes, uses: prev.preparedUses }, kept);
    if (!added || added === 'duplicate') return prev;
    preparedDishes = added.dishes;
  }
  const saved = { ...prev, pantryStock, preparedDishes, cookingHistory: [record, ...prev.cookingHistory] };
  return pantryLots ? withPantryLots(saved, pantryLots) : saved;
}

/**
 * Undoes a cooking: the deducted stock comes back exactly once and the kept, untouched portions go away with it.
 * Once any kept portion was eaten or written off the food clearly existed, so undo is refused rather than restoring
 * ingredients that were really used; the user can still correct the dish itself.
 */
export function undoCookingState(prev: CartState, id: string): CartState {
  const dish = prev.cookingHistory.find((item) => item.id === id);
  if (!dish || dish.reversed || !dish.deductions.length) return prev;
  const linked = prev.preparedDishes.find((item) => item.cookingId === id);
  const prepared = linked ? removePreparedDish({ dishes: prev.preparedDishes, uses: prev.preparedUses }, linked.id) : null;
  if (linked && !prepared) return prev;
  const cookingHistory = prev.cookingHistory.map((item) => item.id === id ? { ...item, reversed: true } : item);
  const preparedState = prepared ? { preparedDishes: prepared.dishes, preparedUses: prepared.uses } : {};
  if (prev.pantryLots) {
    const lots = reverseLotConsumption(prev.pantryLots, dish.deductions);
    return lots ? withPantryLots({ ...prev, ...preparedState, cookingHistory }, lots) : prev;
  }
  const pantryStock = reverseConsumption(prev.pantryStock, dish.deductions);
  if (!pantryStock) return prev;
  return { ...prev, ...preparedState, pantryStock, cookingHistory };
}
