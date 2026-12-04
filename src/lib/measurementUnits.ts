import { isPackageCount, isPositiveQuantity, MAX_BASE_QUANTITY } from '@/src/lib/domainValidation';
import type { PantryUnit } from '@/src/data/pantryStock';
import type { RecipeAmount } from '@/src/types/navigation';

const stockUnits = {
  g: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], l: ['ml', 1000], pcs: ['piece', 1],
} as const;

const packageUnits = new Map<string, PantryUnit>([
  ['г', 'g'], ['g', 'g'], ['кг', 'kg'], ['kg', 'kg'], ['мл', 'ml'], ['ml', 'ml'],
  ['л', 'l'], ['l', 'l'], ['шт', 'pcs'], ['шт.', 'pcs'], ['pc', 'pcs'], ['pcs', 'pcs'],
  ['piece', 'pcs'], ['pieces', 'pcs'],
]);

export function normalizeStock(value: number, unit: PantryUnit): RecipeAmount {
  const [baseUnit, multiplier] = stockUnits[unit];
  return { value: value * multiplier, unit: baseUnit };
}

export function normalizeRecipeAmount(amount: RecipeAmount): RecipeAmount {
  // Metric measuring spoons. Culinary units such as a slice or clove remain distinct.
  if (amount.unit === 'tsp') return { value: amount.value * 5, unit: 'ml' };
  if (amount.unit === 'tbsp') return { value: amount.value * 15, unit: 'ml' };
  return amount;
}

export function readGroceryPackage(label: string): RecipeAmount | null {
  const match = label.toLowerCase().trim().match(/^(\d+(?:[.,]\d+)?)\s*([\p{L}.]+)$/u);
  if (!match) return null;
  const value = Number(match[1].replace(',', '.'));
  const unit = packageUnits.get(match[2]);
  if (!unit || !Number.isFinite(value) || value <= 0 || (unit === 'pcs' && !Number.isInteger(value))) return null;
  const amount = normalizeStock(value, unit);
  return isPositiveQuantity(amount.value) ? amount : null;
}

// Discard floating-point tails before comparing measured amounts or rounding up a pack.
export function normalizeQuantity(value: number): number {
  return Number(value.toPrecision(12));
}

export function quantityShortage(required: number, available: number): number {
  return normalizeQuantity(Math.max(0, normalizeQuantity(required) - normalizeQuantity(available)));
}

export function requiredPackCount(amount: RecipeAmount, pack: RecipeAmount): number | null {
  if (amount.unit !== pack.unit || !Number.isFinite(amount.value) || amount.value < 0 || amount.value > MAX_BASE_QUANTITY ||
    !isPositiveQuantity(pack.value)) return null;
  const count = Math.ceil(normalizeQuantity(amount.value / pack.value));
  return isPackageCount(count) ? count : null;
}
