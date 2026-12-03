import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { isPantryQuantity, isPantryUnit, type PantryStock, type PantryUnit } from '@/src/data/pantryStock';
import { normalizeRecipeAmount, normalizeStock } from '@/src/lib/groceryRequirements';
import { asRecord, readInteger } from '@/src/lib/localStorage';
import type { RecipeUnit } from '@/src/types/navigation';

type StockById = Record<string, PantryStock>;
export type InventoryUnit = PantryUnit | RecipeUnit;
export type InventoryAmount = { value: number; unit: InventoryUnit };
type BaseAmount = { value: number; unit: 'g' | 'ml' | 'piece' };
export type StockDeduction = BaseAmount & { pantryId: string; stockUnit: PantryUnit };
export type IngredientUse = { pantryId?: string; amount: InventoryAmount | null };
export type CookingDraft = { id: string; recipeId: string; cookedAt: string; servings: number; rating: number | null; note: string };
export type CookedDish = CookingDraft & { deductions: StockDeduction[]; reversed: boolean };
export type PurchaseCandidate = {
  source: 'store' | 'custom'; id: string; token: string; title: string; titleEn: string;
  pantryId?: string; amount?: BaseAmount;
};
export type PurchaseTransfer = Pick<PurchaseCandidate, 'source' | 'id' | 'token'> & {
  pantryId: string; amount: InventoryAmount;
};

export const pantryItemIds = new Set(HOME_PANTRY_ITEMS.map(({ id }) => id));
const round = (value: number) => Number(value.toPrecision(12));
const defaultUnits = { g: 'g', ml: 'ml', piece: 'pcs' } as const;

export function newInventoryId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function inventoryAmount(amount: InventoryAmount): BaseAmount | null {
  if (!isPantryQuantity(amount.value)) return null;
  const normalized = isPantryUnit(amount.unit)
    ? normalizeStock(amount.value, amount.unit)
    : normalizeRecipeAmount({ value: amount.value, unit: amount.unit });
  const { value, unit } = normalized;
  return isPantryQuantity(value) && (unit === 'g' || unit === 'ml' || unit === 'piece') ? { value: round(value), unit } : null;
}

export function addToPantry(pantry: Readonly<StockById>, pantryId: string, amount: InventoryAmount, preferredUnit?: PantryUnit): StockById | null {
  const added = inventoryAmount(amount);
  if (!added || !pantryItemIds.has(pantryId)) return null;
  const current = pantry[pantryId];
  const existing = current?.quantity ? normalizeStock(current.quantity, current.unit) : null;
  if (existing && existing.unit !== added.unit) return null;
  const unit = current?.unit ?? preferredUnit ?? defaultUnits[added.unit];
  if (normalizeStock(1, unit).unit !== added.unit) return null;
  const quantity = round(((existing?.value ?? 0) + added.value) / normalizeStock(1, unit).value);
  return isPantryQuantity(quantity) ? { ...pantry, [pantryId]: { quantity, unit } } : null;
}

export function previewConsumption(pantry: Readonly<StockById>, ingredients: readonly IngredientUse[]) {
  const next = { ...pantry };
  const deductions: StockDeduction[] = [];
  const lines = ingredients.map(({ pantryId, amount }) => {
    const used = amount && inventoryAmount(amount);
    if (!pantryId || !used || !pantryItemIds.has(pantryId)) return { used, deducted: 0 };
    const stock = next[pantryId];
    if (!stock?.quantity) return { used, deducted: 0 };
    const available = normalizeStock(stock.quantity, stock.unit);
    if (available.unit !== used.unit || !isPantryQuantity(available.value)) return { used, deducted: 0 };
    const deducted = round(Math.min(available.value, used.value));
    const remaining = round(Math.max(0, round(available.value) - deducted));
    if (remaining) next[pantryId] = { quantity: round(remaining / normalizeStock(1, stock.unit).value), unit: stock.unit };
    else delete next[pantryId];
    deductions.push({ pantryId, stockUnit: stock.unit, value: deducted, unit: used.unit });
    return { used, deducted };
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
    const { id, recipeId, cookedAt, servings, rating, note, deductions, reversed } = asRecord(raw);
    const portions = readInteger(servings, 1, Number.MAX_SAFE_INTEGER);
    if (typeof id !== 'string' || !id || seen.has(id) || typeof recipeId !== 'string' || !recipeId ||
      typeof cookedAt !== 'string' || !Number.isFinite(Date.parse(cookedAt)) || !portions) return [];
    seen.add(id);
    const validDeductions = (Array.isArray(deductions) ? deductions : []).flatMap((item): StockDeduction[] => {
      const { pantryId, stockUnit, value, unit } = asRecord(item);
      if (typeof pantryId !== 'string' || !pantryItemIds.has(pantryId) || !isPantryUnit(stockUnit) || !isPantryQuantity(value) ||
        (unit !== 'g' && unit !== 'ml' && unit !== 'piece') || normalizeStock(1, stockUnit).unit !== unit) return [];
      return [{ pantryId, stockUnit, value, unit }];
    });
    return [{ id, recipeId, cookedAt, servings: portions, rating: readInteger(rating, 1, 5) ?? null,
      note: typeof note === 'string' ? note : '', deductions: validDeductions, reversed: reversed === true }];
  });
}
