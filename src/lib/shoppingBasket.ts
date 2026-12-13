import { isPackageCount } from '@/src/lib/domainValidation';
import type { PantryStock } from '@/src/data/pantryStock';
import type { GroceryNeed, GroceryPurchase } from '@/src/lib/groceryRequirements';
import { quantityShortage, readGroceryPackage, requiredPackCount } from '@/src/lib/measurementUnits';
import { getOfferPriceStatus, getProductPack, getStoreOfferIndex, multiplyPack, packCostKopiykas, toKopiykas } from '@/src/lib/retailMath';
import { isPlainCookingWater } from '@/src/lib/recipeServingCost';
import type { RecipeAmount } from '@/src/types/navigation';
import type { ProductCategory, SupermarketId, SupermarketInfo, SupermarketProduct } from '@/src/types/supermarket';

export interface CartEntry {
  quantity?: number;
  amount?: RecipeAmount;
  basis?: string;
  fulfilled?: true;
  checkedQuantity?: number;
  checkedUnit?: string;
  checkedId?: string;
  checkedOfferId?: string;
}

export interface CustomShoppingItem {
  id: string;
  name: string;
  category: Exclude<ProductCategory, 'Усі'> | 'Заморожені продукти' | 'Інше';
  quantity: number;
  checked: boolean;
  checkedId?: string;
}

export interface ShoppingListItemDetail {
  product: SupermarketProduct;
  quantity: number;
  lineTotalUah: number;
  checked: boolean;
  requested: RecipeAmount | null;
  planned?: GroceryPurchase;
}

export interface BasketNeed {
  key: string;
  pantryId: string;
  amount: RecipeAmount | null;
  packageCount?: number;
  need?: GroceryNeed;
}

export function getCheckedOfferId(storeId: SupermarketId, product: SupermarketProduct) {
  return JSON.stringify([storeId, product.package?.id ?? product.id, product.unit]);
}

export function isBasketLineChecked(entry: CartEntry | undefined, storeId: SupermarketId, product: SupermarketProduct, quantity: number) {
  return entry?.checkedQuantity === quantity && entry.checkedUnit === product.unit &&
    (!entry.checkedOfferId || entry.checkedOfferId === getCheckedOfferId(storeId, product));
}

export function getPurchaseBasis(need: GroceryNeed) {
  return need.shortage ? `${need.shortage.value}/${need.shortage.unit}` : undefined;
}

export function getPackAmount(unit: string, quantity: number): RecipeAmount | undefined {
  const pack = readGroceryPackage(unit);
  return pack ? multiplyPack(pack, quantity) : undefined;
}

export function getBasketNeeds(
  needs: readonly GroceryNeed[],
  entries: Readonly<Record<string, CartEntry>>,
  pantry: Readonly<Record<string, PantryStock>>,
): BasketNeed[] {
  const used = new Set<string>();
  const plannedIds = new Set(needs.map(({ pantryId }) => pantryId));
  const demand: BasketNeed[] = [];
  for (const need of needs) {
    const { pantryId, shortage, label } = need;
    if (need.manualReview) {
      demand.push({ key: `${pantryId}:review:${need.required?.unit ?? 'taste'}`, pantryId, amount: null, need });
      continue;
    }
    if (shortage?.value === 0 || (label && isPlainCookingWater(label.en))) continue;
    if (!shortage && need.reviewReason !== 'quantity' && (pantry[pantryId]?.quantity ?? 0) > 0) continue;
    const entry = entries[pantryId];
    const target = entry?.amount;
    const isOverride = Boolean(shortage && entry?.basis && entry.basis === getPurchaseBasis(need));
    const sameUnit = Boolean(target && shortage && target.unit === shortage.unit);
    let amount = shortage;
    let packageCount: number | undefined;
    if (isOverride) {
      used.add(pantryId);
      if (entry?.quantity === 0) continue;
      amount = target ?? shortage;
      packageCount = target ? undefined : entry?.quantity;
    } else if (sameUnit && target && shortage) {
      used.add(pantryId);
      amount = target.value > shortage.value ? target : shortage;
    } else if (shortage && entry?.quantity && !target) {
      used.add(pantryId);
      packageCount = entry.quantity;
    } else if (!shortage && entry?.quantity) {
      used.add(pantryId);
      amount = target ?? null;
      packageCount = target ? undefined : entry.quantity;
    }
    demand.push({ key: `${pantryId}:${shortage?.unit ?? 'taste'}`, pantryId, amount, packageCount, need });
  }
  for (const [pantryId, entry] of Object.entries(entries)) {
    if (used.has(pantryId) || !entry.quantity || (entry.basis && !plannedIds.has(pantryId))) continue;
    demand.push({
      key: `${pantryId}:manual`, pantryId, amount: entry.amount ?? null,
      packageCount: entry.amount ? undefined : entry.quantity,
    });
  }
  return demand;
}

export function priceShoppingBasket(
  store: SupermarketInfo,
  needs: readonly BasketNeed[],
  entries: Readonly<Record<string, CartEntry>>,
) {
  const products = getStoreOfferIndex(store);
  const priced = new Map<string, ShoppingListItemDetail>();
  const missing: BasketNeed[] = [];
  const heldManual = new Map<string, BasketNeed>();
  const manualIds = new Set(needs.filter(({ need }) => !need).map(({ pantryId }) => pantryId));
  for (const item of needs) {
    const { pantryId } = item;
    const product = products.get(pantryId);
    const entry = entries[pantryId];
    const { key, amount, need, packageCount } = item;
    if (need?.manualReview) {
      missing.push(item);
      continue;
    }
    const pack = product ? getProductPack(product) : null;
    const matchingPacks = amount && pack && product?.package?.basis !== 'prepared'
      ? requiredPackCount(amount, pack) : null;
    let quantity = amount
      ? matchingPacks === null ? null : Math.max(matchingPacks, packageCount ?? 0)
      : packageCount;
    if (!need && amount && pack) quantity = requiredPackCount(amount, pack);
    if (need && (product?.package?.basis === 'prepared' || (amount && matchingPacks === null))) {
      // Preserve an explicit purchase independently when it cannot cover the recipe.
      missing.push(item);
      if (entry?.quantity && !manualIds.has(pantryId)) {
        heldManual.set(pantryId, { key: `${pantryId}:manual`, pantryId, amount: entry.amount ?? null, packageCount: entry.quantity });
      }
      continue;
    }
    if (!product || !pack || !isPackageCount(quantity, 1)) {
      missing.push(item);
      continue;
    }
    const plannedQuantity = need?.shortage && pack ? requiredPackCount(need.shortage, pack) : null;
    const planned = need?.required && need.shortage && pack && plannedQuantity
      ? { need: { ...need, required: need.required, shortage: need.shortage }, product, pack, quantity: plannedQuantity }
      : undefined;
    priced.set(key, {
      product, quantity, requested: amount, lineTotalUah: packCostKopiykas(product.priceUah, quantity) / 100, planned,
      checked: isBasketLineChecked(entry, store.id, product, quantity),
    });
  }
  if (heldManual.size) {
    const pricedIds = new Set([...priced.values()].map(({ product }) => product.pantryMatchId));
    const standalone = [...heldManual.values()].filter(({ pantryId }) => !pricedIds.has(pantryId));
    const manual = priceShoppingBasket(store, standalone, entries);
    for (const [key, item] of manual.priced) priced.set(key, item);
    missing.push(...manual.missing);
  }
  return { priced, missing };
}

export function getUnitPrice(product: SupermarketProduct) {
  const pack = getProductPack(product);
  if (pack?.unit === 'piece') return { priceUah: product.priceUah / pack.value, unit: 'piece' } as const;
  if (pack?.unit !== 'g' && pack?.unit !== 'ml') return null;
  return { priceUah: product.priceUah * 1000 / pack.value, unit: pack.unit === 'g' ? 'kg' : 'l' } as const;
}

export function sumShoppingPrices(items: Iterable<ShoppingListItemDetail>) {
  return Array.from(items).reduce((sum, item) => sum + toKopiykas(item.lineTotalUah), 0) / 100;
}

export function getPackRemainder(amount: RecipeAmount, pack: RecipeAmount, quantity: number): RecipeAmount | null {
  return amount.unit === pack.unit ? { unit: pack.unit, value: quantityShortage(pack.value * quantity, amount.value) } : null;
}

function getComparableScope(needs: readonly BasketNeed[], priced: ReadonlyMap<string, ShoppingListItemDetail>) {
  return JSON.stringify(needs.map(({ key, amount, packageCount }) => {
    const product = priced.get(key)?.product;
    return product && [product.package?.basis ?? 'as_sold', amount && !packageCount ? null : getProductPack(product)];
  }));
}

export function compareShoppingBaskets(
  stores: readonly SupermarketInfo[],
  needs: readonly BasketNeed[],
  entries: Readonly<Record<string, CartEntry>>,
) {
  const projections = stores.map((store) => ({ store, ...priceShoppingBasket(store, needs, entries) }));
  const complete = projections.filter(({ missing }) => !missing.length && needs.length > 0);
  const groups = new Map<string, typeof complete>();
  for (const projection of complete) {
    const scope = getComparableScope(needs, projection.priced);
    const group = groups.get(scope) ?? [];
    group.push(projection);
    groups.set(scope, group);
  }
  const compatible = [...groups.values()].sort((a, b) => b.length - a.length)[0] ?? [];
  const comparable = compatible.length >= 2 ? compatible : [];
  const commonKeys = new Set(needs.filter((need) => projections.length > 0 && projections.every(({ priced }) =>
    priced.has(need.key) && getComparableScope([need], priced) === getComparableScope([need], projections[0].priced))).map(({ key }) => key));
  const comparableCount = comparable.length >= 2 ? needs.length : commonKeys.size;
  const usingCommonSubset = comparable.length < 2 && commonKeys.size > 0 && commonKeys.size < needs.length;
  const quotes = projections.map(({ store, priced, missing }) => {
    const items = [...priced.values()];
    const checkedDates = items.flatMap(({ product }) => {
      if (getOfferPriceStatus(product) !== 'verified') return [];
      const date = product.price?.asOf ?? product.priceSource?.checkedOn;
      return date && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) ? [date] : [];
    }).sort();
    const comparable = usingCommonSubset
      ? [...priced.entries()].filter(([key]) => commonKeys.has(key)).map(([, item]) => item)
      : !compatible.some(({ store: candidate }) => candidate.id === store.id) ? [] : items;
    const verifiedCount = needs.filter(({ key }) => getOfferPriceStatus(priced.get(key)?.product) === 'verified').length;
    return {
      storeId: store.id,
      totalUah: sumShoppingPrices(items),
      missing: missing.length,
      pricedCount: items.length,
      coveredCount: needs.filter(({ key }) => priced.has(key)).length,
      verifiedCount,
      referenceCount: items.filter(({ product }) => getOfferPriceStatus(product) === 'estimate').length,
      firstCheckedOn: checkedDates[0],
      lastCheckedOn: checkedDates.at(-1),
      complete: !missing.length && needs.length > 0,
      comparableUah: comparable.length > 0 ? sumShoppingPrices(comparable) : null,
    };
  });
  const totals = quotes.flatMap(({ comparableUah }) => comparableUah === null ? [] : [comparableUah]);
  const cheapestUah = comparable.length >= 2 && totals.length >= 2 ? Math.min(...totals) : null;
  return { quotes, comparableCount, requestedCount: needs.length, usingCommonSubset, cheapestUah, needs, projections };
}

export function optimizeBasketAcrossStores(
  { projections, needs }: ReturnType<typeof compareShoppingBaskets>,
  maximumStores: number,
  tripCostUah: number,
) {
  if (!needs.length || needs.some(({ amount, packageCount }) => !amount || packageCount) ||
    !Number.isSafeInteger(maximumStores) || maximumStores < 1 || !Number.isFinite(tripCostUah) || tripCostUah < 0 ||
    !Number.isSafeInteger(toKopiykas(tripCostUah) * projections.length)) return null;
  const options = projections.map(({ store, priced }) => ({
    storeId: store.id,
    lines: needs.map(({ key }) => {
      const line = priced.get(key);
      return line && line.product.package?.basis !== 'prepared' && getOfferPriceStatus(line.product) === 'verified' ? line : undefined;
    }),
  }));
  if (needs.some((_, index) => options.every(({ lines }) => !lines[index]))) return null;

  const fee = toKopiykas(tripCostUah);
  const candidates = [];
  for (let mask = 1; mask < (1 << options.length); mask++) {
    const subset = options.filter((_, index) => mask & (1 << index));
    if (subset.length > maximumStores) continue;
    const groups = new Map<SupermarketId, ShoppingListItemDetail[]>();
    let packs = 0;
    let covered = 0;
    for (let index = 0; index < needs.length; index++) {
      const matching = subset.flatMap(({ storeId, lines }) => {
        const line = lines[index];
        return line ? [{ storeId, line }] : [];
      }).sort((a, b) => a.line.lineTotalUah - b.line.lineTotalUah);
      const choice = matching[0];
      if (!choice) break;
      const group = groups.get(choice.storeId) ?? [];
      group.push(choice.line);
      groups.set(choice.storeId, group);
      packs += toKopiykas(choice.line.lineTotalUah);
      covered++;
    }
    if (covered === needs.length) {
      candidates.push({ totalUah: (packs + fee * groups.size) / 100, packsUah: packs / 100,
        tripUah: fee * groups.size / 100, groups });
    }
  }
  return candidates.sort((a, b) => a.totalUah - b.totalUah || a.groups.size - b.groups.size)[0] ?? null;
}
