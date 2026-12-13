import { isPantryQuantity, isPantryUnit, type PantryStock } from '@/src/data/pantryStock';
import { isEntityId } from './domainValidation';
import { asRecord } from './localStorage';

export interface PantryDates { expiresOn: string | null; openedOn: string | null }
export type PantryProductDetails = PantryDates & { ingredientId: string | null; name: string | null; stock: PantryStock };
export const EMPTY_DATES: PantryDates = { expiresOn: null, openedOn: null };
const kyivDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' });

export function pantryDate(now = new Date()) {
  return kyivDay.format(now);
}

// A printed expiry date includes that Kyiv calendar day. Missing dates provide no safety guarantee.
export function isPantryExpired(expiresOn: string | null, today: string): boolean {
  return expiresOn !== null && expiresOn < today;
}

export function usablePantryStock(stock: Readonly<Record<string, PantryStock>>, details: Readonly<Record<string, PantryProductDetails>>, today: string) {
  const expired = Object.values(details).filter(({ ingredientId, expiresOn }) => ingredientId && isPantryExpired(expiresOn, today));
  if (!expired.length) return stock;
  const usable = { ...stock };
  for (const item of expired) if (item.ingredientId) delete usable[item.ingredientId];
  return usable;
}

export function isPantryDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function restorePantryDetails(value: unknown): Record<string, PantryProductDetails> {
  return Object.fromEntries(Object.entries(asRecord(value)).flatMap(([id, input]) => {
    if (!isEntityId(id)) return [];
    const item = asRecord(input);
    const linked = item.ingredientId === id;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!linked && (!name || name.length > 160)) return [];
    const dates = {
      expiresOn: isPantryDate(item.expiresOn) ? item.expiresOn : null,
      openedOn: isPantryDate(item.openedOn) ? item.openedOn : null,
    };
    const { quantity, unit } = asRecord(item.stock);
    const stock: PantryStock = !linked && isPantryUnit(unit) && isPantryQuantity(quantity, unit)
      ? { quantity, unit } : { quantity: null, unit: null };
    return [[id, { ingredientId: linked ? id : null, name: linked ? null : name, stock, ...dates }]];
  }));
}
