import { canonicalIngredientId, getIngredient } from '@/src/data/ingredients';
import { isPantryQuantity, isPantryUnit, UNKNOWN_PANTRY_STOCK, type PantryStock } from '@/src/data/pantryStock';
import { asRecord } from '@/src/lib/localStorage';
import { normalizeStock } from '@/src/lib/measurementUnits';

export interface UnmatchedPantryStock {
  previousId: string;
  stock: PantryStock;
}

function restoreStock(raw: unknown): PantryStock {
  const { quantity, unit } = asRecord(raw);
  return isPantryUnit(unit) && isPantryQuantity(quantity, unit) ? { quantity, unit } : UNKNOWN_PANTRY_STOCK;
}

export function restorePantryData(saved: Record<string, unknown>) {
  const stockRecord = asRecord(saved.pantryStock);
  const entries = stockRecord === saved.pantryStock
    ? Object.entries(stockRecord)
    : (Array.isArray(saved.pantryIds) ? saved.pantryIds : [])
        .filter((id): id is string => typeof id === 'string').map((id) => [id, UNKNOWN_PANTRY_STOCK] as const);
  // Keep canonical entries as the primary unit when a synonym was saved separately.
  const stock = new Map<string, PantryStock>();
  const unmatched = new Map<string, UnmatchedPantryStock>();
  for (const raw of Array.isArray(saved.unmatchedPantryStock) ? saved.unmatchedPantryStock : []) {
    const entry = asRecord(raw);
    if (typeof entry.previousId === 'string' && entry.previousId) {
      unmatched.set(entry.previousId, { previousId: entry.previousId, stock: restoreStock(entry.stock) });
    }
  }

  const direct = entries.filter(([id]) => canonicalIngredientId(id) === id);
  const aliases = entries.filter(([id]) => canonicalIngredientId(id) !== id);
  for (const [previousId, raw] of [...direct, ...aliases]) {
    if (!previousId) continue;
    const id = canonicalIngredientId(previousId);
    const definition = getIngredient(id);
    const savedStock = restoreStock(raw);
    if (!definition || definition.kind) {
      unmatched.set(previousId, { previousId, stock: savedStock });
      continue;
    }
    const current = stock.get(id);
    if (current?.quantity == null) {
      stock.set(id, savedStock);
      continue;
    }
    if (savedStock.quantity === null) continue;
    const a = normalizeStock(current.quantity, current.unit);
    const b = normalizeStock(savedStock.quantity, savedStock.unit);
    const quantity = (a.value + b.value) / normalizeStock(1, current.unit).value;
    if (a.unit === b.unit && isPantryQuantity(quantity, current.unit)) {
      stock.set(id, { quantity: Number(quantity.toPrecision(12)), unit: current.unit });
    } else {
      unmatched.set(previousId, { previousId, stock: savedStock });
    }
  }

  return { pantryStock: Object.fromEntries(stock), unmatchedPantryStock: [...unmatched.values()] };
}
