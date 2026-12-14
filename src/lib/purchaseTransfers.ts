import { isPantryDate } from './pantryDetails';
import { baseUnits, makePantryLot, type PantryLots } from './pantryLots';
import type { PantryStock } from '@/src/data/pantryStock';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { localizeProduct } from '@/src/data/translations';
import { addToPantry, inventoryAmount, pantryItemIds, type PurchaseCandidate, type PurchaseTransfer } from '@/src/lib/inventoryTransactions';
import { getProductPack, multiplyPack } from '@/src/lib/retailMath';
import { getPurchaseBasis, type BasketNeed, type CartEntry, type CustomShoppingItem, type ShoppingListItemDetail } from '@/src/lib/shoppingBasket';
import type { GroceryNeed } from '@/src/lib/groceryRequirements';
import { quantityShortage } from '@/src/lib/measurementUnits';
import { actualPriceOf, addTrip, TRIP_ITEM_LIMIT, type ActualPrices, type ShoppingTrip, type ShoppingTripItem } from '@/src/lib/shoppingTrips';
import type { SupermarketId } from '@/src/types/supermarket';

const pantryById = new Map(HOME_PANTRY_ITEMS.map((item) => [item.id, item]));

export function getUnpricedPurchaseRows(missing: readonly BasketNeed[], checks: Readonly<Record<string, string>>, week: string, storeId: string) {
  return missing.flatMap(({ key, pantryId, need }) => {
    const pantryItem = pantryById.get(pantryId);
    if (!pantryItem || !need || need.manualReview) return [];
    const id = `${week}/${storeId}/${key}/${need.shortage?.value ?? 'taste'}`;
    return [{ id, pantryId, need, category: pantryItem.category,
      title: need.label?.uk ?? pantryItem.label, titleEn: need.label?.en ?? pantryItem.labelEn, token: checks[id] }];
  });
}

export function getPurchasedItems(rows: readonly ShoppingListItemDetail[], entries: Readonly<Record<string, CartEntry>>, custom: readonly CustomShoppingItem[],
  unpriced: ReturnType<typeof getUnpricedPurchaseRows> = [],
): PurchaseCandidate[] {
  const storeItems = new Map<string, PurchaseCandidate>();
  for (const { product, quantity, checked } of rows) {
    if (!checked) continue;
    const id = product.pantryMatchId;
    const incompatibleForm = product.package?.basis === 'prepared';
    const pack = product.retailProduct?.identity === 'reference' ? null : getProductPack(product, true);
    const amount = pack ? multiplyPack(pack, quantity) : undefined;
    const token = entries[id]?.checkedId ?? JSON.stringify([id, quantity, product.unit]);
    storeItems.set(id, { source: 'store', id, token, title: product.name, titleEn: localizeProduct(product, 'en').name,
      ...(incompatibleForm && { incompatibleForm: true }),
      pantryId: !incompatibleForm && pantryItemIds.has(id) ? id : undefined,
      amount: amount ? inventoryAmount(amount) ?? undefined : undefined });
  }
  return [...storeItems.values(), ...custom.filter(({ checked }) => checked).map((item): PurchaseCandidate => ({
    source: 'custom', id: item.id, token: item.checkedId ?? JSON.stringify([item.id, item.quantity]), title: item.name, titleEn: item.name,
  })), ...unpriced.flatMap(({ id, pantryId, title, titleEn, token }): PurchaseCandidate[] =>
    token ? [{ source: 'unpriced', id, pantryId, title, titleEn, token }] : [])];
}

function applyPurchasedItems(
  entries: Readonly<Record<string, CartEntry>>, customItems: CustomShoppingItem[],
  purchased: readonly PurchaseCandidate[], transfers: readonly PurchaseTransfer[],
  receive: (transfer: PurchaseTransfer, amount: NonNullable<ReturnType<typeof inventoryAmount>>, index: number) => boolean,
  exactAmount = true,
) {
  if (!transfers.length) return null;
  const nextEntries = { ...entries };
  const transferredCustom = new Set<string>();
  const consumed = new Set<string>();
  for (const [index, transfer] of transfers.entries()) {
    const { source, id, token, pantryId, expiresOn } = transfer;
    const item = purchased.find((candidate) => candidate.source === source && candidate.id === id && candidate.token === token);
    const key = `${source}:${id}`;
    if (!item || item.incompatibleForm || consumed.has(key) || !pantryItemIds.has(pantryId) || (item.pantryId && item.pantryId !== pantryId) ||
        (expiresOn != null && !isPantryDate(expiresOn))) return null;
    const amount = inventoryAmount(transfer.amount);
    // When finishing a trip the person confirms the actual amount, which may differ from the pack size but not its kind.
    if (!amount || (item.amount && (amount.unit !== item.amount.unit || (exactAmount && amount.value !== item.amount.value)))) return null;
    if (!receive(transfer, amount, index)) return null;
    consumed.add(key);
    if (source === 'custom') transferredCustom.add(id);
    if (source === 'store') delete nextEntries[id];
  }
  return { entries: nextEntries, customItems: customItems.filter(({ id }) => !transferredCustom.has(id)) };
}

export function transferPurchases(
  pantry: Readonly<Record<string, PantryStock>>, entries: Readonly<Record<string, CartEntry>>, customItems: CustomShoppingItem[],
  purchased: readonly PurchaseCandidate[], transfers: readonly PurchaseTransfer[],
) {
  let pantryStock = { ...pantry };
  const basket = applyPurchasedItems(entries, customItems, purchased, transfers, ({ pantryId }, amount) => {
    const updated = addToPantry(pantryStock, pantryId, amount);
    if (!updated) return false;
    pantryStock = updated;
    return true;
  });
  return basket ? { pantryStock, ...basket } : null;
}

export function transferPurchaseLots(
  lots: PantryLots, entries: Readonly<Record<string, CartEntry>>, customItems: CustomShoppingItem[],
  purchased: readonly PurchaseCandidate[], transfers: readonly PurchaseTransfer[], lotIds: readonly string[], now: Date,
  options: { acquiredOn?: string | null; exactAmount?: boolean } = {},
) {
  const pantryLots = { ...lots };
  const basket = applyPurchasedItems(entries, customItems, purchased, transfers, ({ pantryId, expiresOn }, amount, index) => {
    const id = lotIds[index];
    if (!id || Object.hasOwn(pantryLots, id)) return false;
    const lot = makePantryLot(id, { ingredientId: pantryId, name: null },
      { quantity: amount.value, unit: baseUnits[amount.unit] }, expiresOn ?? null, now);
    pantryLots[id] = options.acquiredOn ? { ...lot, acquiredOn: options.acquiredOn } : lot;
    return true;
  }, options.exactAmount ?? true);
  return basket ? { pantryLots, ...basket } : null;
}

type PurchaseRef = Pick<PurchaseCandidate, 'source' | 'id' | 'token'>;
export type UnpricedPurchaseRow = ReturnType<typeof getUnpricedPurchaseRows>[number];

export interface FinishShoppingInput {
  lots: PantryLots | null;
  entries: Readonly<Record<string, CartEntry>>;
  customItems: CustomShoppingItem[];
  prices: ActualPrices;
  trips: readonly ShoppingTrip[];
  /** The latest purchased lines, recalculated inside the storage transaction. */
  purchased: readonly PurchaseCandidate[];
  rows: readonly ShoppingListItemDetail[];
  unpriced: readonly UnpricedPurchaseRow[];
  usePantry: boolean;
  transfers: readonly PurchaseTransfer[];
  /** Purchased lines that stay out of the pantry: household goods, items eaten right away, anything the person excludes. */
  skipped: readonly PurchaseRef[];
  lotIds: readonly string[];
  tripId: string;
  purchasedOn: string | null;
  storeId: SupermarketId | null;
  now: Date;
}

export const purchaseRefKey = ({ source, id, token }: PurchaseRef) => JSON.stringify([source, id, token]);

/**
 * Finish a shopping trip in one step: purchased food becomes new independent lots, excluded lines stay out of the pantry,
 * every finished line leaves the active list, and one history record keeps the actual prices.
 * Returns 'duplicate' when this exact trip or one of its lots was already saved, and null when the list changed meanwhile.
 */
export function finishShoppingTrip(input: FinishShoppingInput) {
  const { purchased, transfers, skipped, rows, unpriced, prices } = input;
  const finished = [...transfers, ...skipped];
  if (!finished.length || finished.length > TRIP_ITEM_LIMIT) return null;
  if (input.purchasedOn !== null && !isPantryDate(input.purchasedOn)) return null;
  const keys = new Set(finished.map(purchaseRefKey));
  const lineKeys = new Set(finished.map(({ source, id }) => `${source}:${id}`));
  if (keys.size !== finished.length || lineKeys.size !== finished.length) return null;
  const byKey = new Map(purchased.map((item) => [purchaseRefKey(item), item]));
  if (finished.some((ref) => !byKey.has(purchaseRefKey(ref)))) return null;
  if (input.trips.some(({ id }) => id === input.tripId)) return 'duplicate' as const;
  if (input.lots && input.lotIds.some((id) => Object.hasOwn(input.lots!, id))) return 'duplicate' as const;

  let entries: Record<string, CartEntry> = { ...input.entries };
  let customItems = input.customItems;
  let pantryLots = input.lots;
  if (transfers.length) {
    if (!input.lots) return null;
    const moved = transferPurchaseLots(input.lots, entries, customItems, purchased, transfers, input.lotIds, input.now,
      { acquiredOn: input.purchasedOn, exactAmount: false });
    if (!moved) return null;
    ({ entries, customItems, pantryLots } = moved);
  }
  const skippedCustom = new Set(skipped.filter(({ source }) => source === 'custom').map(({ id }) => id));
  customItems = customItems.filter(({ id }) => !skippedCustom.has(id));
  for (const { source, id } of skipped) if (source === 'store') delete entries[id];

  // A confirmed purchase covers its own menu need even when it is not tracked in the pantry.
  const plannedNeeds = new Map(rows.flatMap(({ product, planned }) => planned ? [[product.pantryMatchId, planned.need] as const] : []));
  const unpricedNeeds = new Map(unpriced.map(({ id, need }) => [id, need]));
  const fulfilled = new Set<string>();
  const cover = (pantryId: string, need: GroceryNeed | undefined, acquired: ReturnType<typeof inventoryAmount> | null) => {
    if (!need?.shortage || entries[pantryId]?.quantity) return;
    if (acquired && (need.shortage.unit !== acquired.unit || quantityShortage(need.shortage.value, acquired.value) > 0)) return;
    fulfilled.add(pantryId);
    entries[pantryId] = { quantity: 0, basis: getPurchaseBasis(need), fulfilled: true };
  };
  for (const { source, id, pantryId, amount } of input.usePantry ? [] : transfers) {
    const acquired = inventoryAmount(amount);
    if (acquired) cover(pantryId, source === 'store' ? plannedNeeds.get(id) : source === 'unpriced' ? unpricedNeeds.get(id) : undefined, acquired);
  }
  for (const ref of skipped) {
    const item = byKey.get(purchaseRefKey(ref))!;
    if (ref.source === 'store') cover(ref.id, plannedNeeds.get(ref.id), null);
    if (ref.source === 'unpriced' && item.pantryId) cover(item.pantryId, unpricedNeeds.get(ref.id), null);
  }

  const transferById = new Map(transfers.map((transfer) => [purchaseRefKey(transfer), transfer]));
  const rowById = new Map(rows.map((row) => [row.product.pantryMatchId, row]));
  const customById = new Map(input.customItems.map((item) => [item.id, item]));
  const unpricedById = new Map(unpriced.map((row) => [row.id, row]));
  const items: ShoppingTripItem[] = purchased.filter((item) => keys.has(purchaseRefKey(item))).map((item) => {
    const transfer = transferById.get(purchaseRefKey(item));
    const row = item.source === 'store' ? rowById.get(item.id) : undefined;
    const custom = item.source === 'custom' ? customById.get(item.id) : undefined;
    const line = item.source === 'unpriced' ? unpricedById.get(item.id) : undefined;
    const amount = transfer ? inventoryAmount(transfer.amount) : item.amount ?? null;
    return {
      source: item.source, pantryId: transfer?.pantryId ?? item.pantryId ?? line?.pantryId ?? null, name: item.title.slice(0, 400),
      category: row?.product.category ?? custom?.category ?? line?.category ?? null,
      packages: row?.quantity ?? custom?.quantity ?? null, amount: amount ?? null,
      totalKopecks: actualPriceOf(prices, item)?.totalKopecks ?? null, transferred: Boolean(transfer),
    };
  });
  const shoppingTrips = addTrip(input.trips, { id: input.tripId, completedAt: input.now.toISOString(), purchasedOn: input.purchasedOn,
    storeId: input.storeId, items });
  if (!shoppingTrips) return 'duplicate' as const;
  const actualPrices = Object.fromEntries(Object.entries(prices).filter(([key]) => !lineKeys.has(key)));
  return { entries, customItems, pantryLots, fulfilled, actualPrices, shoppingTrips,
    finishedUnpriced: finished.filter(({ source }) => source === 'unpriced').map(({ id }) => id),
    finishedStore: finished.filter(({ source }) => source === 'store').map(({ id }) => id) };
}
