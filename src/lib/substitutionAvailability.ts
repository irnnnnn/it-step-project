import type { PantryStock } from '@/src/data/pantryStock';
import type { RecipeSelection } from '@/src/lib/groceryRequirements';
import { normalizeQuantity, normalizeRecipeAmount, normalizeStock, quantityShortage } from '@/src/lib/measurementUnits';
import { isPantryExpired } from '@/src/lib/pantryDetails';
import { allocatePantryLots, baseUnits, groupPantryLots, pantryStockForAmount, type PantryBaseUnit, type PantryLot, type PantryLotDemand, type PantryLots } from '@/src/lib/pantryLots';
import { scaleIngredientAmount } from '@/src/lib/recipePortions';
import { menuDate } from '@/src/lib/menuWeeks';
import type { RecipeAmount, RecipeSummary } from '@/src/types/navigation';

export type SubstituteAvailabilityKind = 'enough' | 'partial' | 'reserved' | 'missing' | 'unknown' | 'incompatible';

export interface SubstituteAvailability {
  kind: SubstituteAvailabilityKind;
  /** Usable stock left for this dish after earlier commitments. */
  free?: RecipeAmount;
  /** Stock that other planned dishes, or other lines of this recipe, already need. */
  reserved?: RecipeAmount;
  /** Some stock is expired by the cooking date and was left out. */
  expiredExcluded: boolean;
}

export interface SubstituteAvailabilityInput {
  ingredientId: string;
  /** The substitute quantity for the chosen servings. */
  amount: RecipeAmount;
  /** The cooking date (YYYY-MM-DD). Lots expired or not yet bought on this day are not counted. */
  on: string;
  lots: PantryLots | null;
  /** Usable legacy stock, for accounts without lot records. */
  fallback?: PantryStock;
  /** Other planned dishes. Their needs are served first, by date. */
  planned?: readonly RecipeSelection[];
  menuWeek?: string;
  /** Other quantities of the same product in the dish itself. */
  sameDish?: readonly RecipeAmount[];
}

const pantryUnits = new Set<string>(['g', 'ml', 'piece']);

export function selectionDate(selection: Pick<RecipeSelection, 'day'>, menuWeek: string | undefined, fallback: string): string {
  if (!selection.day || !menuWeek) return fallback;
  const date = menuDate(menuWeek, selection.day).toISOString().slice(0, 10);
  return date < fallback ? fallback : date;
}

/** Demands for one product from planned dishes, in base units, dated by their menu day. */
export function plannedDemands(ingredientId: string, planned: readonly RecipeSelection[], menuWeek: string | undefined, today: string): PantryLotDemand[] {
  return planned.flatMap((selection) => {
    const on = selectionDate(selection, menuWeek, today);
    return selection.recipe.ingredients.flatMap((ingredient) => {
      if ((ingredient.ingredientId ?? ingredient.pantryId) !== ingredientId) return [];
      const scaled = scaleIngredientAmount(ingredient.amount, selection.recipe.baseServings, selection.servings);
      if (!scaled) return [];
      const { value, unit } = normalizeRecipeAmount(scaled);
      return pantryUnits.has(unit) && value > 0 ? [{ ingredientId, value, unit: unit as PantryBaseUnit, on }] : [];
    });
  });
}

/** Other lines of a recipe that use the same product, scaled to the chosen servings. */
export function sameDishAmounts(recipe: RecipeSummary, index: number, ingredientId: string, servings: number): RecipeAmount[] {
  return recipe.ingredients.flatMap((ingredient, position) => {
    if (position === index || (ingredient.ingredientId ?? ingredient.pantryId) !== ingredientId) return [];
    const scaled = scaleIngredientAmount(ingredient.amount, recipe.baseServings, servings);
    return scaled ? [scaled] : [];
  });
}

function remainingLots(lots: PantryLots, demands: readonly PantryLotDemand[]): PantryLots {
  if (!demands.length) return lots;
  const used = new Map<string, number>();
  for (const { deductions } of allocatePantryLots(Object.values(lots), demands)) {
    for (const { lot, quantity } of deductions) used.set(lot.id, (used.get(lot.id) ?? 0) + quantity);
  }
  return Object.fromEntries(Object.entries(lots).map(([id, lot]): [string, PantryLot] => {
    const taken = used.get(id);
    if (!taken || lot.stock.quantity === null) return [id, lot];
    const { value, unit } = normalizeStock(lot.stock.quantity, lot.stock.unit);
    const left = quantityShortage(value, taken);
    return [id, { ...lot, stock: { quantity: left, unit: baseUnits[unit as PantryBaseUnit] } }];
  }));
}

/**
 * How much of a substitute is free for one dish on its cooking date. Planned dishes and other lines of the
 * same recipe keep their share first, so one stock is never promised twice. No unit conversion is attempted.
 */
export function getSubstituteAvailability(input: SubstituteAvailabilityInput): SubstituteAvailability {
  const { ingredientId, amount, on, lots, fallback, planned = [], menuWeek, sameDish = [] } = input;
  const required = normalizeRecipeAmount(amount);
  const unit = required.unit;
  const others = [
    ...plannedDemands(ingredientId, planned, menuWeek, on),
    ...sameDish.flatMap((item) => {
      const { value, unit: base } = normalizeRecipeAmount(item);
      return pantryUnits.has(base) && value > 0 ? [{ ingredientId, value, unit: base as PantryBaseUnit, on }] : [];
    }),
  ].filter((demand) => demand.unit === unit);
  const relevant = lots ? Object.fromEntries(Object.entries(lots).filter(([, lot]) => lot.ingredientId === ingredientId)) : null;
  const hasLots = Boolean(relevant && Object.keys(relevant).length);
  const expiredExcluded = hasLots && Object.values(relevant!).some((lot) =>
    !lot.depleted && lot.stock.quantity !== 0 && isPantryExpired(lot.expiresOn, on));

  let total: PantryStock | undefined;
  let free: PantryStock | undefined;
  if (hasLots && pantryUnits.has(unit)) {
    total = pantryStockForAmount(relevant, ingredientId, amount, on);
    free = pantryStockForAmount(remainingLots(relevant!, others), ingredientId, amount, on);
    if (!total || total.quantity === 0) {
      const unknown = Object.values(relevant!).some((lot) => lot.stock.quantity === null && !isPantryExpired(lot.expiresOn, on));
      const otherUnit = Object.values(relevant!).some((lot) => lot.stock.quantity !== null && !isPantryExpired(lot.expiresOn, on) &&
        normalizeStock(lot.stock.quantity, lot.stock.unit).unit !== unit);
      return { kind: unknown ? 'unknown' : otherUnit ? 'incompatible' : 'missing', expiredExcluded };
    }
  } else {
    if (!fallback) return { kind: 'missing', expiredExcluded };
    if (fallback.quantity === null) return { kind: 'unknown', expiredExcluded };
    if (normalizeStock(fallback.quantity, fallback.unit).unit !== unit) return { kind: 'incompatible', expiredExcluded };
    total = fallback;
    const available = normalizeStock(fallback.quantity, fallback.unit).value;
    const claimed = others.reduce((sum, { value }) => sum + value, 0);
    free = { quantity: quantityShortage(available, claimed), unit: fallback.unit };
  }
  const totalValue = total.quantity === null || !total.unit ? 0 : normalizeStock(total.quantity, total.unit).value;
  const freeValue = free?.quantity == null || !free.unit ? 0 : normalizeStock(free.quantity, free.unit).value;
  const reservedValue = normalizeQuantity(Math.max(0, totalValue - freeValue));
  const result = {
    free: { value: normalizeQuantity(freeValue), unit },
    ...(reservedValue > 0 ? { reserved: { value: reservedValue, unit } } : {}),
    expiredExcluded,
  };
  if (quantityShortage(required.value, freeValue) === 0) return { kind: 'enough', ...result };
  return { kind: freeValue > 0 ? 'partial' : 'reserved', ...result };
}
