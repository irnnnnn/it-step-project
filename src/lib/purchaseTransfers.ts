import { isPantryDate } from './pantryDetails';
import { baseUnits, makePantryLot, type PantryLots } from './pantryLots';
import type { PantryStock } from '@/src/data/pantryStock';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { localizeProduct } from '@/src/data/translations';
import { addToPantry, inventoryAmount, pantryItemIds, type PurchaseCandidate, type PurchaseTransfer } from '@/src/lib/inventoryTransactions';
import { getProductPack, multiplyPack } from '@/src/lib/retailMath';
import type { BasketNeed, CartEntry, CustomShoppingItem, ShoppingListItemDetail } from '@/src/lib/shoppingBasket';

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
    if (!amount || (item.amount && (amount.unit !== item.amount.unit || amount.value !== item.amount.value))) return null;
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
) {
  const pantryLots = { ...lots };
  const basket = applyPurchasedItems(entries, customItems, purchased, transfers, ({ pantryId, expiresOn }, amount, index) => {
    const id = lotIds[index];
    if (!id || Object.hasOwn(pantryLots, id)) return false;
    pantryLots[id] = makePantryLot(id, { ingredientId: pantryId, name: null },
      { quantity: amount.value, unit: baseUnits[amount.unit] }, expiresOn ?? null, now);
    return true;
  });
  return basket ? { pantryLots, ...basket } : null;
}
