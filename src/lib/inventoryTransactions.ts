import { isEntityId, isRecipeUnit, isServingCount } from '@/src/lib/domainValidation';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { isPantryQuantity, isPantryUnit, type PantryStock, type PantryUnit } from '@/src/data/pantryStock';
import { normalizeQuantity, normalizeRecipeAmount, normalizeStock, quantityShortage } from '@/src/lib/measurementUnits';
import { isPantryExpired, type PantryProductDetails } from '@/src/lib/pantryDetails';
import { asRecord, readInteger } from '@/src/lib/localStorage';
import type { RecipeUnit } from '@/src/types/navigation';
import { isMenuWeek } from '@/src/lib/menuWeeks';
import { restoreSubstitutionChoices, type RecipeSubstitutionChoices } from '@/src/lib/recipeSubstitutions';

type StockById = Record<string, PantryStock>;
export type InventoryUnit = PantryUnit | RecipeUnit;
export type InventoryAmount = { value: number; unit: InventoryUnit };
type BaseAmount = { value: number; unit: 'g' | 'ml' | 'piece' };
export type StockDeduction = BaseAmount & { pantryId: string; stockUnit: PantryUnit };
export type IngredientUse = { pantryId?: string; amount: InventoryAmount | null };
export type CookingDraft = {
  id: string; recipeId: string; cookedAt: string; servings: number; rating: number | null; note: string;
  menuEntryId?: string; menuWeek?: string; menuSubstitutions?: RecipeSubstitutionChoices;
};
export type CookedDish = CookingDraft & { deductions: StockDeduction[]; reversed: boolean };
export type PurchaseCandidate = {
  source: 'store' | 'custom' | 'unpriced'; id: string; token: string; title: string; titleEn: string;
  pantryId?: string; amount?: BaseAmount;
  incompatibleForm?: true;
};
export type PurchaseTransfer = Pick<PurchaseCandidate, 'source' | 'id' | 'token'> & {
  pantryId: string; amount: InventoryAmount;
};

export const pantryItemIds = new Set(HOME_PANTRY_ITEMS.map(({ id }) => id));
const defaultUnits = { g: 'g', ml: 'ml', piece: 'pcs' } as const;

export function newInventoryId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function isInventoryQuantity(value: number, unit: InventoryUnit): boolean {
  if (isPantryUnit(unit)) return isPantryQuantity(value, unit);
  if (!isRecipeUnit(unit)) return false;
  const measured = normalizeRecipeAmount({ value, unit });
  return isPantryQuantity(measured.value);
}

export function inventoryAmount(amount: InventoryAmount): BaseAmount | null {
  if (!isPantryQuantity(amount.value)) return null;
  const normalized = isPantryUnit(amount.unit)
    ? normalizeStock(amount.value, amount.unit)
    : normalizeRecipeAmount({ value: amount.value, unit: amount.unit });
  const { value, unit } = normalized;
  return isPantryQuantity(value) && (unit === 'g' || unit === 'ml' || unit === 'piece') ? { value: normalizeQuantity(value), unit } : null;
}

export function convertInventoryQuantity(quantity: number, from: InventoryUnit, to: InventoryUnit): number | null {
  if (from === to && isPantryUnit(from)) return isPantryQuantity(quantity, from) ? quantity : null;
  const amount = inventoryAmount({ value: quantity, unit: from });
  const target = inventoryAmount({ value: 1, unit: to });
  return amount && target && amount.unit === target.unit ? normalizeQuantity(amount.value / target.value) : null;
}

export function addToPantry(pantry: Readonly<StockById>, pantryId: string, amount: InventoryAmount, preferredUnit?: PantryUnit): StockById | null {
  const added = inventoryAmount(amount);
  if (!added || !pantryItemIds.has(pantryId)) return null;
  const current = pantry[pantryId];
  const existing = current?.quantity ? normalizeStock(current.quantity, current.unit) : null;
  if (existing && existing.unit !== added.unit) return null;
  const unit = current?.unit ?? preferredUnit ?? defaultUnits[added.unit];
  if (normalizeStock(1, unit).unit !== added.unit) return null;
  const quantity = normalizeQuantity(((existing?.value ?? 0) + added.value) / normalizeStock(1, unit).value);
  return isPantryQuantity(quantity, unit) ? { ...pantry, [pantryId]: { quantity, unit } } : null;
}

export function previewConsumption(
  pantry: Readonly<StockById>, ingredients: readonly IngredientUse[],
  availability?: { details: Readonly<Record<string, PantryProductDetails>>; today: string },
) {
  const next = { ...pantry };
  const deductions: StockDeduction[] = [];
  const lines = ingredients.map(({ pantryId, amount }) => {
    const used = amount && inventoryAmount(amount);
    if (!pantryId || !pantryItemIds.has(pantryId)) return { used, deducted: 0, needsConfirmation: false };
    const stock = next[pantryId];
    const expiry = availability?.details[pantryId];
    if (amount && stock && availability && expiry?.ingredientId === pantryId && isPantryExpired(expiry.expiresOn, availability.today)) {
      return { used, deducted: 0, needsConfirmation: false, expired: true };
    }
    if (!used || !stock?.quantity) {
      return { used, deducted: 0, needsConfirmation: Boolean(amount && stock && (!used || stock.quantity === null)) };
    }
    const available = normalizeStock(stock.quantity, stock.unit);
    if (available.unit !== used.unit || !isPantryQuantity(available.value)) return { used, deducted: 0, needsConfirmation: true };
    const deducted = normalizeQuantity(Math.min(available.value, used.value));
    const remaining = quantityShortage(available.value, deducted);
    if (remaining) next[pantryId] = { quantity: normalizeQuantity(remaining / normalizeStock(1, stock.unit).value), unit: stock.unit };
    else delete next[pantryId];
    deductions.push({ pantryId, stockUnit: stock.unit, value: deducted, unit: used.unit });
    return { used, deducted, needsConfirmation: false };
  });
  return { pantryStock: next, deductions, lines };
}

export function reverseConsumption(pantry: Readonly<StockById>, deductions: readonly StockDeduction[]): StockById | null {
  let next = { ...pantry };
  for (const deduction of deductions) {
    const restored = addToPantry(next, deduction.pantryId, deduction, deduction.stockUnit);
    if (!restored) return null;
    next = restored;
  }
  return next;
}

export function restoreCookingHistory(value: unknown): CookedDish[] {
  const seen = new Set<string>();
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw): CookedDish[] => {
    const { id, recipeId, cookedAt, servings, rating, note, deductions, reversed, menuWeek, menuEntryId, menuSubstitutions } = asRecord(raw);
    if (typeof id !== 'string' || !id || id.length > 500 || seen.has(id) || !isEntityId(recipeId) ||
      typeof cookedAt !== 'string' || !Number.isFinite(Date.parse(cookedAt)) || !isServingCount(servings)) return [];
    seen.add(id);
    const validDeductions = (Array.isArray(deductions) ? deductions : []).flatMap((item): StockDeduction[] => {
      const { pantryId, stockUnit, value, unit } = asRecord(item);
      if (typeof pantryId !== 'string' || !pantryItemIds.has(pantryId) || !isPantryUnit(stockUnit) || !isPantryQuantity(value) ||
        (unit !== 'g' && unit !== 'ml' && unit !== 'piece') || normalizeStock(1, stockUnit).unit !== unit) return [];
      return [{ pantryId, stockUnit, value, unit }];
    });
    return [{ id, recipeId, cookedAt, servings, rating: readInteger(rating, 1, 5) ?? null,
      note: typeof note === 'string' ? note : '', deductions: validDeductions, reversed: reversed === true,
      ...(isEntityId(menuEntryId) && isMenuWeek(menuWeek) ? { menuEntryId, menuWeek } : {}),
      ...(menuSubstitutions === undefined ? {} : { menuSubstitutions: restoreSubstitutionChoices(recipeId, menuSubstitutions) }),
    }];
  });
}

export function getCookedMenuBatches(history: readonly CookedDish[], week: string, legacyWeek: string) {
  const batches = new Map<string, CookedDish>();
  for (const dish of history) {
    const id = dish.menuWeek === week ? dish.menuEntryId : !dish.menuWeek && week === legacyWeek
      ? /^smakota-cooking:.*:entry:([a-z0-9_-]+)$/i.exec(dish.id)?.[1] : undefined;
    if (id && !batches.has(id)) batches.set(id, dish);
  }
  return batches;
}
