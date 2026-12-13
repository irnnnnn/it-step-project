import { getIngredient } from '@/src/data/ingredients';
import { formatPantryQuantity, isPantryQuantity, isPantryUnit, PANTRY_UNITS, UNKNOWN_PANTRY_STOCK, type PantryStock, type PantryUnit } from '@/src/data/pantryStock';
import { isEntityId, isPositiveQuantity } from '@/src/lib/domainValidation';
import { normalizeQuantity, normalizeRecipeAmount, normalizeStock, quantityShortage } from '@/src/lib/measurementUnits';
import { isPantryDate, isPantryExpired, type PantryProductDetails } from '@/src/lib/pantryDetails';
import { pantryDate } from './pantryDetails';
import type { RecipeAmount } from '@/src/types/navigation';
import { asRecord } from '@/src/lib/localStorage';

export type PantryLotProduct = { ingredientId: string; name: null } | { ingredientId: null; name: string; customProductId?: string };
export type PantryLot = PantryLotProduct & {
  id: string;
  stock: PantryStock;
  acquiredOn: string | null;
  expiresOn: string | null;
  openedOn: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  note: string | null;
  depleted?: true;
};

export type PantryBaseUnit = 'g' | 'ml' | 'piece';
export const baseUnits = { g: 'g', ml: 'ml', piece: 'pcs' } as const satisfies Record<PantryBaseUnit, PantryUnit>;
const dayMs = 86_400_000;

// Legacy dates belong to the entire legacy quantity. Its composition and purchase date are unknown.
export function projectLegacyPantryLots(
  stock: Readonly<Record<string, PantryStock>>, details: Readonly<Record<string, PantryProductDetails>>,
): PantryLot[] {
  const legacy = (id: string, product: PantryLotProduct, amount: PantryStock, dates?: PantryProductDetails): PantryLot => ({
    id, ...product, stock: amount, expiresOn: dates?.expiresOn ?? null, openedOn: dates?.openedOn ?? null,
    acquiredOn: null, createdAt: null, updatedAt: null, note: null,
  });
  return [
    ...Object.entries(stock).map(([id, amount]) => legacy('legacy-ingredient-' + id, { ingredientId: id, name: null }, amount,
      details[id]?.ingredientId === id ? details[id] : undefined)),
    ...Object.entries(details).flatMap(([id, item]) => item.ingredientId === null && item.name !== null
      ? [legacy('legacy-custom-' + id, { ingredientId: null, name: item.name, customProductId: 'legacy-custom-' + id }, item.stock, item)] : []),
  ];
}

export function isPantryLotId(value: unknown): value is string {
  return typeof value === 'string' && (/^legacy-(ingredient|custom)-[a-z0-9][a-z0-9_-]{0,127}$/i.test(value) || isEntityId(value));
}

export function makePantryLot(id: string, product: PantryLotProduct, stock: PantryStock, expiresOn: string | null, now: Date): PantryLot {
  return { id, ...product, ...(product.ingredientId === null && { customProductId: product.customProductId ?? id }), stock, acquiredOn: pantryDate(now), expiresOn, openedOn: null,
    createdAt: now.toISOString(), updatedAt: now.toISOString(), note: null };
}

function parseTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !/^20\d{2}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString() === value;
}

export function readPantryLot(value: unknown): PantryLot | null {
  const { id, ingredientId, name, stock, acquiredOn, expiresOn, openedOn, createdAt, updatedAt, note, depleted, customProductId } = asRecord(value);
  const ingredient = typeof ingredientId === 'string' ? getIngredient(ingredientId) : undefined;
  const product = isEntityId(ingredientId) && ingredient?.id === ingredientId && !ingredient.kind && name === null && customProductId == null ? { ingredientId, name }
    : ingredientId === null && typeof name === 'string' && name.trim() && name.length <= 160 && (customProductId == null || isPantryLotId(customProductId))
      ? { ingredientId, name: name.trim(), ...(isPantryLotId(customProductId) && { customProductId }) } : null;
  // Preserve previously valid IDs inside disjoint migration namespaces.
  if (!isPantryLotId(id) || !product ||
    (acquiredOn !== null && !isPantryDate(acquiredOn)) || (expiresOn !== null && !isPantryDate(expiresOn)) ||
    (openedOn !== null && !isPantryDate(openedOn)) || (createdAt !== null && !parseTimestamp(createdAt)) ||
    (updatedAt !== null && !parseTimestamp(updatedAt)) || (createdAt && updatedAt && updatedAt < createdAt) ||
    (note !== null && (typeof note !== 'string' || note.length > 500)) || (depleted !== undefined && depleted !== true)) return null;
  const { quantity, unit } = asRecord(stock);
  const amount = isPantryUnit(unit) && isPantryQuantity(quantity, unit) ? { quantity, unit }
    : quantity === null && unit === null ? UNKNOWN_PANTRY_STOCK : null;
  return amount && (!depleted || amount.quantity !== null)
    ? { id, ...product, stock: amount, acquiredOn, expiresOn, openedOn, createdAt, updatedAt, note, ...(depleted && { depleted }) } : null;
}

export function summarizePantryLots(lots: readonly PantryLot[], today: string, soonDays = 3) {
  const summary = { count: 0, opened: 0, unknownQuantity: 0, unknownExpiry: 0, expiredCount: 0, nextExpiry: null as string | null,
    amounts: {} as Partial<Record<PantryBaseUnit, { physical: number; usable: number; expiring: number; expired: number; unknownExpiry: number }>> };
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  for (const { stock, openedOn, expiresOn, depleted } of lots) {
    if (depleted) continue;
    summary.count++;
    const expired = isPantryExpired(expiresOn, today);
    const expiring = expiresOn !== null && !expired && Date.parse(`${expiresOn}T00:00:00Z`) - todayMs <= soonDays * dayMs;
    if (openedOn) summary.opened++;
    if (expired) summary.expiredCount++;
    if (!expiresOn) summary.unknownExpiry++;
    else if (!expired && (!summary.nextExpiry || expiresOn < summary.nextExpiry)) summary.nextExpiry = expiresOn;
    if (stock.quantity === null) {
      summary.unknownQuantity++;
      continue;
    }
    const { value, unit } = normalizeStock(stock.quantity, stock.unit);
    if (unit !== 'g' && unit !== 'ml' && unit !== 'piece') continue;
    const totals = summary.amounts[unit] ??= { physical: 0, usable: 0, expiring: 0, expired: 0, unknownExpiry: 0 };
    totals.physical = normalizeQuantity(totals.physical + value);
    if (expired) totals.expired = normalizeQuantity(totals.expired + value);
    else totals.usable = normalizeQuantity(totals.usable + value);
    if (expiring) totals.expiring = normalizeQuantity(totals.expiring + value);
    if (!expiresOn) totals.unknownExpiry = normalizeQuantity(totals.unknownExpiry + value);
  }
  return summary;
}

export type PantryLotDemand = { ingredientId: string; value: number; unit: PantryBaseUnit; on: string };
export type PantryLotDeduction = { lot: PantryLot; quantity: number; unit: PantryBaseUnit };

/** Quote a chronological allocation. Durable writes must apply it with lot revisions in one transaction. */
export function allocatePantryLots(lots: readonly PantryLot[], demands: readonly PantryLotDemand[]) {
  const seen = new Set<string>();
  const groups = new Map<string, { lot: PantryLot; remaining: number }[]>();
  for (const lot of lots) {
    if (seen.has(lot.id)) throw new TypeError('Duplicate pantry lot ID');
    seen.add(lot.id);
    if (!lot.ingredientId || lot.depleted || lot.stock.quantity === null) continue;
    const { value, unit } = normalizeStock(lot.stock.quantity, lot.stock.unit);
    const key = `${lot.ingredientId}/${unit}`;
    const group = groups.get(key) ?? [];
    group.push({ lot, remaining: value });
    groups.set(key, group);
  }
  const unknownLast = (a: string | null, b: string | null) => a === b ? 0 : a === null ? 1 : b === null ? -1 : a.localeCompare(b);
  for (const group of groups.values()) group.sort(({ lot: a }, { lot: b }) =>
    unknownLast(a.expiresOn, b.expiresOn) || unknownLast(a.acquiredOn, b.acquiredOn) || a.id.localeCompare(b.id));
  const result = demands.map((demand) => ({ demand, shortage: demand.value, deductions: [] as PantryLotDeduction[] }));
  for (const line of [...result].sort((a, b) => a.demand.on.localeCompare(b.demand.on))) {
    const { on, unit, ingredientId, value } = line.demand;
    if (!isPantryDate(on) || !isPositiveQuantity(value) || !Object.hasOwn(baseUnits, unit)) throw new TypeError('Invalid pantry lot demand');
    for (const availability of groups.get(`${ingredientId}/${unit}`) ?? []) {
      if (!line.shortage) break;
      const { lot, remaining } = availability;
      if (!remaining || isPantryExpired(lot.expiresOn, on) || (lot.acquiredOn && lot.acquiredOn > on)) continue;
      const quantity = normalizeQuantity(Math.min(line.shortage, remaining));
      if (!quantity) continue;
      availability.remaining = quantityShortage(remaining, quantity);
      line.shortage = quantityShortage(line.shortage, quantity);
      line.deductions.push({ lot, quantity, unit });
    }
  }
  return result;
}

export type PantryLots = Readonly<Record<string, PantryLot>>;

export function restorePantryLots(value: unknown): PantryLots | null {
  if (value === null || value === undefined || asRecord(value) !== value) return null;
  const entries = Object.entries(value);
  const lots = entries.map(([id, raw]) => {
    const lot = readPantryLot(raw);
    return lot?.id === id ? lot : null;
  });
  return lots.every((lot) => lot !== null) ? Object.fromEntries(lots.map((lot) => [lot.id, lot])) : null;
}

export function groupPantryLots(lots: PantryLots): Map<string, PantryLot[]> {
  const groups = new Map<string, PantryLot[]>();
  for (const lot of Object.values(lots)) {
    if (lot.depleted) continue;
    const key = lot.ingredientId ?? lot.customProductId ?? lot.id;
    const group = groups.get(key) ?? [];
    group.push(lot);
    groups.set(key, group);
  }
  return groups;
}

export function projectPantryLotStock(lots: PantryLots, on?: string): Record<string, PantryStock> {
  const groups = groupPantryLots(lots);
  return Object.fromEntries([...groups].flatMap(([id, entries]): [string, PantryStock][] => {
    if (!entries[0].ingredientId) return [];
    const eligible = on ? entries.filter((lot) => !isPantryExpired(lot.expiresOn, on) && (!lot.acquiredOn || lot.acquiredOn <= on)) : entries;
    if (!eligible.length) return [];
    const known = eligible.flatMap(({ stock }) => stock.quantity === null ? [] : [stock]);
    if (!known.length) return [[id, UNKNOWN_PANTRY_STOCK]];
    const unit = known[0].unit;
    const base = normalizeStock(1, unit);
    const values = known.map(({ quantity, unit }) => normalizeStock(quantity, unit));
    const quantity = normalizeQuantity(values.reduce((sum, value) => sum + value.value, 0) / base.value);
    return [[id, values.every((value) => value.unit === base.unit) && isPantryQuantity(quantity, unit)
      ? { quantity, unit } : UNKNOWN_PANTRY_STOCK]];
  }));
}

export function pantryStockForAmount(
  lots: PantryLots | null, ingredientId: string, amount: RecipeAmount, today: string, fallback?: PantryStock,
): PantryStock | undefined {
  if (!lots) return fallback;
  const { unit } = normalizeRecipeAmount(amount);
  if (unit !== 'g' && unit !== 'ml' && unit !== 'piece') return fallback;
  const eligible = (groupPantryLots(lots).get(ingredientId) ?? []).filter((lot) =>
    !isPantryExpired(lot.expiresOn, today) && (!lot.acquiredOn || lot.acquiredOn <= today));
  let total = 0;
  for (const { stock } of eligible) {
    if (stock.quantity === null) continue;
    const available = normalizeStock(stock.quantity, stock.unit);
    if (available.unit === unit) total += available.value;
  }
  const quantity = normalizeQuantity(total);
  return isPantryQuantity(quantity, baseUnits[unit]) ? { quantity, unit: baseUnits[unit] } : fallback;
}

export function formatPantryLotTotals(
  summary: ReturnType<typeof summarizePantryLots>, language: 'uk' | 'en', kind: 'physical' | 'usable' | 'expired' = 'physical',
): string {
  return (Object.keys(summary.amounts) as PantryBaseUnit[]).map((unit) => {
    const value = summary.amounts[unit]![kind];
    const largerUnit = unit === 'ml' ? 'l' : unit === 'g' ? 'kg' : null;
    const displayUnit = largerUnit && value >= 1000 ? largerUnit : baseUnits[unit];
    const quantity = displayUnit === 'l' || displayUnit === 'kg' ? value / 1000 : value;
    return `${formatPantryQuantity(quantity, language)} ${PANTRY_UNITS[displayUnit][language]}`;
  }).join(' + ');
}
