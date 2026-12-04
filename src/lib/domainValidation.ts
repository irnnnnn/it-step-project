import type { RecipeUnit } from '@/src/types/navigation';

export const MAX_SERVINGS = 1000;
export const MAX_BASE_QUANTITY = 10_000_000;
export const MAX_PACKAGES = 10_000;
export const MAX_PRICE_UAH = 1_000_000;
export const MAX_INGREDIENTS = 100;

export function isEntityId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,127}$/i.test(value);
}

export function isBoundedInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export const isServingCount = (value: unknown): value is number => isBoundedInteger(value, 1, MAX_SERVINGS);
export const isPackageCount = (value: unknown, min = 0): value is number => isBoundedInteger(value, min, MAX_PACKAGES);
export const isPositiveQuantity = (value: unknown, max = MAX_BASE_QUANTITY): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= max;
export const isStorePrice = (value: unknown): value is number => isPositiveQuantity(value, MAX_PRICE_UAH) &&
  Math.abs(Math.round(value * 100) - value * 100) <= 1e-6;

const recipeUnits = new Set<string>(['g', 'ml', 'piece', 'tsp', 'tbsp', 'clove', 'pinch', 'slice', 'sprig', 'head', 'small_head', 'large_sheet'] satisfies RecipeUnit[]);

export function isRecipeUnit(value: unknown): value is RecipeUnit {
  return typeof value === 'string' && recipeUnits.has(value);
}
