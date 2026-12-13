import { getIngredient } from '@/src/data/ingredients';
import { isPantryQuantity, isPantryUnit, UNKNOWN_PANTRY_STOCK, type PantryStock, type PantryUnit } from '@/src/data/pantryStock';
import { isEntityId, isPositiveQuantity } from '@/src/lib/domainValidation';
import { normalizeQuantity, normalizeStock, quantityShortage } from '@/src/lib/measurementUnits';
import { isPantryDate, isPantryExpired, type PantryProductDetails } from '@/src/lib/pantryDetails';
import { asRecord } from '@/src/lib/localStorage';

export type PantryLotProduct = { ingredientId: string; name: null } | { ingredientId: null; name: string };
export type PantryLot = PantryLotProduct & {
  id: string;
  stock: PantryStock;
  acquiredOn: string | null;
  expiresOn: string | null;
  openedOn: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  note: string | null;
};

type PantryBaseUnit = 'g' | 'ml' | 'piece';
const baseUnits = { g: 'g', ml: 'ml', piece: 'pcs' } as const satisfies Record<PantryBaseUnit, PantryUnit>;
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
      ? [legacy('legacy-custom-' + id, { ingredientId: null, name: item.name }, item.stock, item)] : []),
  ];
}

function parseTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !/^20\d{2}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString() === value;
}

export function readPantryLot(value: unknown): PantryLot | null {
  const { id, ingredientId, name, stock, acquiredOn, expiresOn, openedOn, createdAt, updatedAt, note } = asRecord(value);
  const ingredient = typeof ingredientId === 'string' ? getIngredient(ingredientId) : undefined;
  const product = isEntityId(ingredientId) && ingredient?.id === ingredientId && !ingredient.kind && name === null ? { ingredientId, name }
    : ingredientId === null && typeof name === 'string' && name.trim() && name.length <= 160 ? { ingredientId, name: name.trim() } : null;
  // Preserve previously valid IDs inside disjoint migration namespaces.
  if (typeof id !== 'string' || !(['legacy-ingredient-', 'legacy-custom-'].some((prefix) => id.startsWith(prefix) && isEntityId(id.slice(prefix.length))) || isEntityId(id)) || !product ||
    (acquiredOn !== null && !isPantryDate(acquiredOn)) || (expiresOn !== null && !isPantryDate(expiresOn)) ||
    (openedOn !== null && !isPantryDate(openedOn)) || (createdAt !== null && !parseTimestamp(createdAt)) ||
    (updatedAt !== null && !parseTimestamp(updatedAt)) || (createdAt && updatedAt && updatedAt < createdAt) ||
    (note !== null && (typeof note !== 'string' || note.length > 500))) return null;
  const { quantity, unit } = asRecord(stock);
  const amount = isPantryUnit(unit) && isPantryQuantity(quantity, unit) ? { quantity, unit }
    : quantity === null && unit === null ? UNKNOWN_PANTRY_STOCK : null;
  return amount ? { id, ...product, stock: amount, acquiredOn, expiresOn, openedOn, createdAt, updatedAt, note } : null;
}

export function summarizePantryLots(lots: readonly PantryLot[], today: string, soonDays = 3) {
  const summary = { count: lots.length, opened: 0, unknownQuantity: 0, unknownExpiry: 0, expiredCount: 0, nextExpiry: null as string | null,
    amounts: {} as Partial<Record<PantryBaseUnit, { physical: number; usable: number; expiring: number; expired: number; unknownExpiry: number }>> };
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  for (const { stock, openedOn, expiresOn } of lots) {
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
    if (!lot.ingredientId || lot.stock.quantity === null) continue;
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
