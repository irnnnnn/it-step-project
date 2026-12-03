import type { PantryStock } from '@/src/data/pantryStock';
import { readGroceryPackage, type GroceryNeed, type GroceryPurchase } from '@/src/lib/groceryRequirements';
import { isPlainCookingWater } from '@/src/lib/recipeServingCost';
import type { RecipeAmount } from '@/src/types/navigation';
import type { ProductCategory, SupermarketInfo, SupermarketProduct } from '@/src/types/supermarket';

export interface CartEntry {
  quantity?: number;
  amount?: RecipeAmount;
  basis?: string;
  checkedQuantity?: number;
  checkedUnit?: string;
  checkedId?: string;
}

export interface CustomShoppingItem {
  id: string;
  name: string;
  category: Exclude<ProductCategory, 'Усі'> | 'Інше';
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

interface BasketNeed {
  key: string;
  pantryId: string;
  amount: RecipeAmount | null;
  packageCount?: number;
  need?: GroceryNeed;
}

export function getPurchaseBasis(need: GroceryNeed) {
  return need.shortage ? `${need.shortage.value}/${need.shortage.unit}` : undefined;
}

export function getPackAmount(unit: string, quantity: number): RecipeAmount | undefined {
  const pack = readGroceryPackage(unit);
  return pack ? { value: Number((pack.value * quantity).toPrecision(12)), unit: pack.unit } : undefined;
}

export function getBasketNeeds(
  needs: readonly GroceryNeed[],
  entries: Readonly<Record<string, CartEntry>>,
  pantry: Readonly<Record<string, PantryStock>>,
): BasketNeed[] {
  const used = new Set<string>();
  const demand: BasketNeed[] = [];
  for (const need of needs) {
    const { pantryId, shortage, label } = need;
    if (need.manualReview) {
      demand.push({ key: `${pantryId}:review:${shortage?.unit ?? 'taste'}`, pantryId, amount: shortage, need });
      continue;
    }
    if (shortage?.value === 0 || (label && isPlainCookingWater(label.en))) continue;
    if (!shortage && (pantry[pantryId]?.quantity ?? 0) > 0) continue;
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
    } else if (sameUnit && !entry?.basis && target && shortage) {
      used.add(pantryId);
      amount = target.value > shortage.value ? target : shortage;
    } else if (!shortage && !entry?.basis && entry?.quantity) {
      used.add(pantryId);
      amount = target ?? null;
      packageCount = target ? undefined : entry.quantity;
    }
    demand.push({ key: `${pantryId}:${shortage?.unit ?? 'taste'}`, pantryId, amount, packageCount, need });
  }
  for (const [pantryId, entry] of Object.entries(entries)) {
    if (used.has(pantryId) || entry.basis || !entry.quantity) continue;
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
  const products = new Map(store.products.map((product) => [product.pantryMatchId, product]));
  const priced = new Map<string, ShoppingListItemDetail>();
  const missing: BasketNeed[] = [];
  for (const item of needs) {
    const { key, pantryId, amount, need } = item;
    const product = products.get(pantryId);
    const pack = product ? product.package?.amount ?? readGroceryPackage(product.unit) : null;
    if (need?.manualReview || (need && product?.package?.basis === 'prepared')) {
      missing.push(item);
      continue;
    }
    const quantity = amount && pack?.unit === amount.unit
      ? Math.ceil(Number((amount.value / pack.value).toPrecision(12)))
      : item.packageCount ?? 0;
    if (!product || quantity <= 0) {
      missing.push(item);
      continue;
    }
    const planned = need?.required && need.shortage && pack?.unit === need.shortage.unit
      ? {
          need: { ...need, required: need.required, shortage: need.shortage }, product, pack,
          quantity: Math.ceil(Number((need.shortage.value / pack.value).toPrecision(12))),
        }
      : undefined;
    const entry = entries[pantryId];
    priced.set(key, {
      product, quantity, requested: amount, lineTotalUah: Math.round(product.priceUah * quantity * 100) / 100, planned,
      checked: entry?.checkedQuantity === quantity && entry.checkedUnit === product.unit,
    });
  }
  return { priced, missing };
}

export function getUnitPrice(product: SupermarketProduct) {
  const pack = readGroceryPackage(product.unit);
  if (pack?.unit !== 'g' && pack?.unit !== 'ml') return null;
  return { priceUah: product.priceUah * 1000 / pack.value, unit: pack.unit === 'g' ? 'kg' : 'l' } as const;
}

export function sumShoppingPrices(items: Iterable<ShoppingListItemDetail>) {
  return Array.from(items).reduce((sum, item) => sum + Math.round(item.lineTotalUah * 100), 0) / 100;
}

export function compareShoppingBaskets(
  stores: readonly SupermarketInfo[],
  needs: readonly BasketNeed[],
  entries: Readonly<Record<string, CartEntry>>,
) {
  const projections = stores.map((store) => ({ store, ...priceShoppingBasket(store, needs, entries) }));
  const complete = projections.filter(({ missing }) => !missing.length);
  const commonKeys = new Set(needs.filter(({ key }) => projections.every(({ priced }) => priced.has(key))).map(({ key }) => key));
  const comparableCount = !needs.length ? 0 : complete.length >= 2 ? needs.length : commonKeys.size;
  const usingCommonSubset = complete.length < 2 && commonKeys.size > 0 && commonKeys.size < needs.length;
  const quotes = projections.map(({ store, priced, missing }) => {
    const items = [...priced.values()];
    const comparable = usingCommonSubset
      ? [...priced.entries()].filter(([key]) => commonKeys.has(key)).map(([, item]) => item)
      : missing.length ? [] : items;
    return {
      storeId: store.id,
      totalUah: sumShoppingPrices(items),
      missing: missing.length,
      pricedCount: items.length,
      referenceCount: items.filter(({ product }) => product.price ? product.price.status === 'estimate' : !product.priceSource).length,
      comparableUah: comparable.length > 0 ? sumShoppingPrices(comparable) : null,
    };
  });
  const totals = quotes.flatMap(({ comparableUah }) => comparableUah === null ? [] : [comparableUah]);
  const cheapestUah = totals.length >= 2 ? Math.min(...totals) : null;
  return { quotes, comparableCount, requestedCount: needs.length, usingCommonSubset, cheapestUah };
}
