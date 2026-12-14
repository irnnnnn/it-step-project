import { isEntityId, isBoundedInteger, MAX_PACKAGES } from '@/src/lib/domainValidation';
import { isPantryQuantity } from '@/src/data/pantryStock';
import { asRecord } from '@/src/lib/localStorage';
import { isPantryDate } from '@/src/lib/pantryDetails';
import { STORES } from '@/src/lib/accountOptions';
import type { PurchaseCandidate } from '@/src/lib/inventoryTransactions';
import type { SupermarketId } from '@/src/types/supermarket';

/** What the entered price refers to. The line total is computed once when the price is entered. */
export type PriceBasis = 'line' | 'pack' | 'kg' | 'l' | 'piece';
export const PRICE_BASES: readonly PriceBasis[] = ['line', 'pack', 'kg', 'l', 'piece'];
/** One million hryvnias: far above any grocery line, low enough for exact integer arithmetic. */
export const MAX_KOPECKS = 100_000_000;
export const TRIP_LIMIT = 30;
export const TRIP_ITEM_LIMIT = 100;
export const PURCHASE_SOURCES = ['store', 'custom', 'unpriced'] as const;
export type PurchaseSource = typeof PURCHASE_SOURCES[number];
type BaseAmount = { value: number; unit: 'g' | 'ml' | 'piece' };

/** An actual price is valid only for the exact check-off it was entered for. */
export interface ActualPrice {
  token: string;
  basis: PriceBasis;
  priceKopecks: number;
  totalKopecks: number;
}
export type ActualPrices = Readonly<Record<string, ActualPrice>>;

export interface ShoppingTripItem {
  source: PurchaseSource;
  pantryId: string | null;
  name: string;
  category: string | null;
  packages: number | null;
  amount: BaseAmount | null;
  /** Actual paid line total; null when the price is unknown (never zero by default). */
  totalKopecks: number | null;
  transferred: boolean;
}

export interface ShoppingTrip {
  id: string;
  completedAt: string;
  purchasedOn: string | null;
  storeId: SupermarketId | null;
  items: ShoppingTripItem[];
}

export const purchaseKey = (source: PurchaseSource, id: string) => `${source}:${id}`;

const isKopecks = (value: unknown, min = 0): value is number => isBoundedInteger(value, min, MAX_KOPECKS);
const isSource = (value: unknown): value is PurchaseSource => PURCHASE_SOURCES.some((source) => source === value);
const isBasis = (value: unknown): value is PriceBasis => PRICE_BASES.some((basis) => basis === value);
const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length >= 1 && value.length <= max;
const isStore = (value: unknown): value is SupermarketId => STORES.some((store) => store === value);
const isIsoTime = (value: unknown): value is string => typeof value === 'string' &&
  /^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value));

/** Parse a price typed by a person ("45", "45,90", "45.9") into kopecks; null when it is not a valid price. */
export function parseKopecks(input: string): number | null {
  const text = input.trim().replace(/\s+/g, '').replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return isKopecks(value) ? value : null;
}

/** The price bases that make sense for what was actually bought. */
export function priceBases(purchase: { packages?: number | null; amount?: BaseAmount | null }): PriceBasis[] {
  const bases: PriceBasis[] = ['line'];
  if (purchase.packages && purchase.packages > 1) bases.push('pack');
  if (purchase.amount?.unit === 'g') bases.push('kg');
  if (purchase.amount?.unit === 'ml') bases.push('l');
  if (purchase.amount?.unit === 'piece' && purchase.amount.value > 1) bases.push('piece');
  return bases;
}

/**
 * Convert a price on its basis to the line total exactly once. The stored total is never multiplied again,
 * so a price per pack, kilogram, litre or piece cannot be applied to the quantity twice.
 */
export function lineTotalKopecks(basis: PriceBasis, priceKopecks: number, purchase: { packages?: number | null; amount?: BaseAmount | null }): number | null {
  if (!isKopecks(priceKopecks)) return null;
  const { packages, amount } = purchase;
  const total = basis === 'line' ? priceKopecks
    : basis === 'pack' ? packages && isBoundedInteger(packages, 1, MAX_PACKAGES) ? priceKopecks * packages : null
      : basis === 'kg' ? amount?.unit === 'g' ? Math.round(priceKopecks * amount.value / 1000) : null
        : basis === 'l' ? amount?.unit === 'ml' ? Math.round(priceKopecks * amount.value / 1000) : null
          : amount?.unit === 'piece' && Number.isInteger(amount.value) ? priceKopecks * amount.value : null;
  return total !== null && isKopecks(total) ? total : null;
}

export function readActualPrice(value: unknown): ActualPrice | null {
  const { token, basis, priceKopecks, totalKopecks } = asRecord(value);
  return isText(token, 320) && isBasis(basis) && isKopecks(priceKopecks) && isKopecks(totalKopecks)
    ? { token, basis, priceKopecks, totalKopecks } : null;
}

export function restoreActualPrices(value: unknown): Record<string, ActualPrice> {
  return Object.fromEntries(Object.entries(asRecord(value)).flatMap(([key, raw]) => {
    const [source, ...rest] = key.split(':');
    const price = readActualPrice(raw);
    return isSource(source) && isText(rest.join(':'), 320) && price ? [[key, price]] : [];
  }));
}

/** The actual price of a purchased line, only while it is still checked with the same token. */
export function actualPriceOf(prices: ActualPrices, candidate: Pick<PurchaseCandidate, 'source' | 'id' | 'token'>): ActualPrice | undefined {
  const price = prices[purchaseKey(candidate.source, candidate.id)];
  return price && price.token === candidate.token ? price : undefined;
}

/** Drop prices of lines that are no longer checked with the token the price was entered for. */
export function prunePrices(prices: ActualPrices, live: readonly Pick<PurchaseCandidate, 'source' | 'id' | 'token'>[]): Record<string, ActualPrice> {
  const tokens = new Map(live.map(({ source, id, token }) => [purchaseKey(source, id), token]));
  return Object.fromEntries(Object.entries(prices).filter(([key, price]) => tokens.get(key) === price.token));
}

function readAmount(value: unknown): BaseAmount | null {
  const { value: quantity, unit } = asRecord(value);
  return (unit === 'g' || unit === 'ml' || unit === 'piece') && isPantryQuantity(quantity) ? { value: quantity, unit } : null;
}

export function readTripItem(value: unknown): ShoppingTripItem | null {
  const { source, pantryId, name, category, packages, amount, totalKopecks, transferred } = asRecord(value);
  if (!isSource(source) || (pantryId !== null && !isEntityId(pantryId)) || !isText(name, 400) ||
      (category !== null && !isText(category, 80)) || (packages !== null && !isBoundedInteger(packages, 1, MAX_PACKAGES)) ||
      (totalKopecks !== null && !isKopecks(totalKopecks)) || typeof transferred !== 'boolean') return null;
  const parsedAmount = amount === null ? null : readAmount(amount);
  if (amount !== null && !parsedAmount) return null;
  return { source, pantryId, name, category, packages, amount: parsedAmount, totalKopecks, transferred };
}

export function readTrip(value: unknown): ShoppingTrip | null {
  const { id, completedAt, purchasedOn, storeId, items } = asRecord(value);
  if (!isText(id, 128) || !/^[a-f0-9]{64}$/.test(id) || !isIsoTime(completedAt) || (purchasedOn !== null && !isPantryDate(purchasedOn)) ||
      (storeId !== null && !isStore(storeId)) || !Array.isArray(items) || !items.length || items.length > TRIP_ITEM_LIMIT) return null;
  const parsed = items.map(readTripItem);
  return parsed.every((item): item is ShoppingTripItem => item !== null)
    ? { id, completedAt, purchasedOn, storeId, items: parsed } : null;
}

export function restoreTrips(value: unknown): ShoppingTrip[] {
  const seen = new Set<string>();
  return (Array.isArray(value) ? value : []).flatMap((raw) => {
    const trip = readTrip(raw);
    if (!trip || seen.has(trip.id)) return [];
    seen.add(trip.id);
    return [trip];
  }).sort(compareTrips).slice(0, TRIP_LIMIT);
}

export function compareTrips(a: ShoppingTrip, b: ShoppingTrip) {
  return b.completedAt.localeCompare(a.completedAt) || a.id.localeCompare(b.id);
}

export function addTrip(trips: readonly ShoppingTrip[], trip: ShoppingTrip): ShoppingTrip[] | null {
  if (trips.some(({ id }) => id === trip.id)) return null;
  return [trip, ...trips].sort(compareTrips).slice(0, TRIP_LIMIT);
}

export type TransferStatus = 'none' | 'partial' | 'complete';

export function summarizeTrip(trip: ShoppingTrip) {
  const known = trip.items.filter(({ totalKopecks }) => totalKopecks !== null);
  const transferred = trip.items.filter(({ transferred: moved }) => moved).length;
  const status: TransferStatus = transferred === 0 ? 'none' : transferred === trip.items.length ? 'complete' : 'partial';
  return {
    totalKopecks: known.reduce((sum, { totalKopecks }) => sum + (totalKopecks ?? 0), 0),
    unknownPrices: trip.items.length - known.length,
    transferred,
    status,
  };
}

export interface SpendingLine {
  purchased: boolean;
  /** Reference estimate from saved catalogue prices, not a confirmed store price. */
  estimateKopecks: number | null;
  actualKopecks: number | null;
}

/** Budget figures for the active list. Unknown prices are counted, never treated as zero. */
export function summarizeSpending(lines: readonly SpendingLine[], budgetUah: number) {
  let estimated = 0;
  let estimateUnknown = 0;
  let actual = 0;
  let actualUnknown = 0;
  let remaining = 0;
  let remainingUnknown = 0;
  let compared = 0;
  let difference = 0;
  let purchased = 0;
  for (const line of lines) {
    if (line.estimateKopecks === null) estimateUnknown++;
    else estimated += line.estimateKopecks;
    if (!line.purchased) {
      if (line.estimateKopecks === null) remainingUnknown++;
      else remaining += line.estimateKopecks;
      continue;
    }
    purchased++;
    if (line.actualKopecks === null) {
      actualUnknown++;
      continue;
    }
    actual += line.actualKopecks;
    if (line.estimateKopecks !== null) {
      compared++;
      difference += line.actualKopecks - line.estimateKopecks;
    }
  }
  const budgetKopecks = Math.round(budgetUah * 100);
  return {
    lines: lines.length, purchased,
    estimatedKopecks: estimated, estimateUnknown,
    actualKopecks: actual, actualUnknown,
    remainingKopecks: remaining, remainingUnknown,
    /** Actual minus estimate, only over purchased lines where both are known. */
    differenceKopecks: difference, compared,
    budgetKopecks,
    /** Budget minus what was paid and what is still expected; partial whenever a price is unknown. */
    budgetLeftKopecks: budgetKopecks - actual - remaining,
    budgetLeftPartial: actualUnknown + remainingUnknown > 0,
  };
}
