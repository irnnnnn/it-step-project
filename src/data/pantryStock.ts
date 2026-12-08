import { isPositiveQuantity, MAX_BASE_QUANTITY } from '@/src/lib/domainValidation';
export const PANTRY_UNITS = {
  g: { uk: 'г', en: 'g', step: 1 },
  kg: { uk: 'кг', en: 'kg', step: 0.1 },
  ml: { uk: 'мл', en: 'mL', step: 1 },
  l: { uk: 'л', en: 'L', step: 0.1 },
  pcs: { uk: 'шт.', en: 'pcs', step: 1 },
} as const;

export type PantryUnit = keyof typeof PANTRY_UNITS;
const supportedStockUnits = { g: ['g', 'kg'], ml: ['ml', 'l'], piece: ['pcs'] } as const;

export function pantryUnitOptions(units?: readonly (keyof typeof supportedStockUnits)[]): PantryUnit[] {
  return units ? units.flatMap((unit): readonly PantryUnit[] => supportedStockUnits[unit]) : Object.keys(PANTRY_UNITS) as PantryUnit[];
}
export type PantryStock =
  | { quantity: number; unit: PantryUnit }
  | { quantity: null; unit: null };

export const UNKNOWN_PANTRY_STOCK = { quantity: null, unit: null } satisfies PantryStock;

export function rememberPantryItems(current: readonly string[], used: readonly string[] = []): string[] {
  return [...new Set([...used, ...current])].slice(0, 24);
}

export function isPantryUnit(value: unknown): value is PantryUnit {
  return typeof value === 'string' && Object.hasOwn(PANTRY_UNITS, value);
}

export function isPantryQuantity(value: unknown, unit?: PantryUnit): value is number {
  return isPositiveQuantity(value, unit === 'kg' || unit === 'l' ? MAX_BASE_QUANTITY / 1000 : MAX_BASE_QUANTITY);
}

export function parsePantryQuantity(input: string, unit?: PantryUnit): number | null {
  const text = input.trim();
  if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text)) return null;
  const value = Number(text.replace(',', '.'));
  return isPantryQuantity(value, unit) ? value : null;
}

const quantityFormats = {
  uk: new Intl.NumberFormat('uk-UA', { maximumSignificantDigits: 15, useGrouping: false }),
  en: new Intl.NumberFormat('en-US', { maximumSignificantDigits: 15, useGrouping: false }),
};

export function formatPantryQuantity(quantity: number, language: 'uk' | 'en'): string {
  return quantityFormats[language].format(quantity);
}
