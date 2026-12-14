import { isEntityId, isPositiveQuantity, isPackageCount, MAX_PACKAGES } from '@/src/lib/domainValidation';
import { canonicalIngredientId, getIngredient } from '@/src/data/ingredients';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { rememberPantryItems, type PantryStock } from '@/src/data/pantryStock';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { PRODUCT_CATEGORY_EN } from '@/src/data/translations';
import { pantryItemIds, restoreCookingHistory, type CookedDish } from '@/src/lib/inventoryTransactions';
import { asRecord, parseStoredState, readIds, readInteger } from '@/src/lib/localStorage';
import { restorePantryData, type UnmatchedPantryStock } from '@/src/lib/pantryMigration';
import { getCheckedOfferId, getPackAmount, type CartEntry, type CustomShoppingItem } from '@/src/lib/shoppingBasket';
import type { SupermarketId } from '@/src/types/supermarket';
import { restorePantryDetails, type PantryProductDetails } from '@/src/lib/pantryDetails';
import { groupPantryLots, projectLegacyPantryLots, projectPantryLotStock, restorePantryLots, type PantryLots } from '@/src/lib/pantryLots';
import { isMenuWeek } from '@/src/lib/menuWeeks';
import { restoreActualPrices, restoreTrips, type ActualPrice, type ShoppingTrip } from '@/src/lib/shoppingTrips';
import { restorePreparedDishes, restorePreparedUses, type PreparedDish, type PreparedUse } from '@/src/lib/preparedDishes';

export interface CartState {
  selectedStoreId: SupermarketId | null;
  pantryLots: PantryLots | null;
  pantryStock: Record<string, PantryStock>;
  pantryDetails: Record<string, PantryProductDetails>;
  unmatchedPantryStock: UnmatchedPantryStock[];
  recentPantryIds: string[];
  pantryAddCounts: Readonly<Record<string, number>>;
  entries: Record<string, CartEntry>;
  weeklyEntries: Record<string, Record<string, CartEntry>>;
  unpricedPurchaseChecks: Readonly<Record<string, string>>;
  customItems: CustomShoppingItem[];
  cookingHistory: CookedDish[];
  /** Actual paid prices of checked lines, keyed by `${source}:${id}` and bound to the check token. */
  actualPrices: Readonly<Record<string, ActualPrice>>;
  /** Completed shopping trips, newest first. History only: never re-added to pantry stock. */
  shoppingTrips: ShoppingTrip[];
  /** Cooked food kept for later. Its ingredients were deducted once, by the cooking record. */
  preparedDishes: PreparedDish[];
  /** Eaten or written-off portions of prepared dishes. */
  preparedUses: PreparedUse[];
}

export const CART_STORAGE_KEY = 'smakota-cart';
export const CART_STORAGE_VERSION = 6;
export const CART_READ_VERSIONS = [1, 2, 3, 4, 5, CART_STORAGE_VERSION];
const allStoreProducts = new Map(SUPERMARKETS.flatMap((store) => store.products.map((product) => [product.pantryMatchId, product] as const)));
const legacyProductIds = new Map(SUPERMARKETS.flatMap((store) => store.products.map((product) => [product.id, product.pantryMatchId] as const)));

export function restoreCart(saved: Record<string, unknown>): CartState {
  const store = SUPERMARKETS.find(({ id }) => id === saved.selectedStoreId);
  const currentEntries = asRecord(saved.entries);
  const legacy = currentEntries !== saved.entries;
  const savedEntries = legacy ? asRecord(saved.items) : currentEntries;
  const entries = new Map<string, CartEntry>();
  const storeProducts = new Map((store ?? SUPERMARKETS[0]).products.map((product) => [product.pantryMatchId, product]));

  for (const [savedId, savedEntry] of Object.entries(savedEntries)) {
    const prefix = legacy ? SUPERMARKETS.find(({ id }) => savedId.startsWith(`${id}-`))?.id : undefined;
    const retiredIngredient = prefix ? savedId.slice(prefix.length + 1) : undefined;
    const canonical = canonicalIngredientId(legacy
      ? legacyProductIds.get(savedId) ?? getIngredient(retiredIngredient)?.id ?? savedId
      : savedId);
    // Preserve a second historical entry if an alias and its canonical id coexist.
    const id = canonical !== savedId && (entries.has(canonical) || Object.hasOwn(savedEntries, canonical)) ? savedId : canonical;
    if (!isEntityId(id)) continue;
    const selectedOffer = storeProducts.get(canonical);
    const product = selectedOffer ?? allStoreProducts.get(canonical);
    const item = asRecord(savedEntry);
    const quantity = readInteger(item.quantity, legacy ? 1 : 0, MAX_PACKAGES);
    const checkedQuantity = legacy && item.checked === true
      ? quantity
      : readInteger(item.checkedQuantity, 1, MAX_PACKAGES);
    const checkedUnit = legacy ? product?.unit : item.checkedUnit;
    const storedAmount = asRecord(item.amount);
    const amountUnit = storedAmount.unit;
    const parts = typeof item.basis === 'string' ? item.basis.split('/') : [];
    const legacyPack = Number(parts[2]);
    const legacyPackUnit = parts[3];
    const normalizedUnit = (unit: unknown): unit is 'g' | 'ml' | 'piece' => unit === 'g' || unit === 'ml' || unit === 'piece';
    const amount = normalizedUnit(amountUnit) && isPositiveQuantity(storedAmount.value)
      ? { value: storedAmount.value, unit: amountUnit }
      : quantity && parts.length === 4 && isPositiveQuantity(legacyPack * quantity) && normalizedUnit(legacyPackUnit)
        ? { value: Number((legacyPack * quantity).toPrecision(12)), unit: legacyPackUnit }
        : quantity && product ? getPackAmount(product.unit, quantity) : undefined;

    if ((item.quantity !== undefined && quantity === undefined) ||
        (item.checkedQuantity !== undefined && checkedQuantity === undefined)) {
      if (quantity === undefined && checkedQuantity === undefined) continue;
    }
    entries.set(id, {
      quantity,
      amount,
      basis: parts.length >= 2 ? parts.slice(0, 2).join('/') : undefined,
      ...(item.fulfilled === true && quantity === 0 && parts.length >= 2 && { fulfilled: true }),
      checkedQuantity,
      checkedUnit: typeof checkedUnit === 'string' ? checkedUnit : undefined,
      checkedId: typeof item.checkedId === 'string' ? item.checkedId : undefined,
      checkedOfferId: typeof item.checkedOfferId === 'string' ? item.checkedOfferId
        : checkedQuantity && store && selectedOffer ? getCheckedOfferId(store.id, selectedOffer) : undefined,
    });
  }
  const customIds = new Set<string>();
  const customItems = (Array.isArray(saved.customItems) ? saved.customItems : []).flatMap((raw): CustomShoppingItem[] => {
    const { id, name, category, quantity, checked, checkedId } = asRecord(raw);
    if (!isEntityId(id) || customIds.has(id) || typeof name !== 'string' || !name.trim() || !isPackageCount(quantity, 1)) return [];
    customIds.add(id);
    const group = typeof category === 'string' && (Object.hasOwn(PRODUCT_CATEGORY_EN, category) || category === 'Заморожені продукти')
      ? category as CustomShoppingItem['category'] : 'Інше';
    return [{ id, name: name.trim(), category: group, quantity, checked: checked === true,
      checkedId: typeof checkedId === 'string' ? checkedId : undefined }];
  });

  const pantryAddCounts = Object.fromEntries(Object.entries(asRecord(saved.pantryAddCounts)).flatMap(([id, value]) => {
    const count = readInteger(value, 1, Number.MAX_SAFE_INTEGER);
    return pantryItemIds.has(id) && count !== undefined ? [[id, count]] : [];
  }));

  const restored: CartState = {
    pantryLots: null,
    selectedStoreId: store?.id ?? null,
    ...restorePantryData(saved),
    recentPantryIds: rememberPantryItems(readIds(
      Array.isArray(saved.recentPantryIds) ? saved.recentPantryIds.map((id) => typeof id === 'string' ? canonicalIngredientId(id) : id) : [],
      HOME_PANTRY_ITEMS, [],
    )),
    pantryAddCounts,
    pantryDetails: restorePantryDetails(saved.pantryDetails),
    entries: Object.fromEntries(entries),
    weeklyEntries: Object.fromEntries(Object.entries(asRecord(saved.weeklyEntries)).flatMap(([week, entries]) =>
      isMenuWeek(week) ? [[week, restoreCart({ selectedStoreId: saved.selectedStoreId, entries: asRecord(entries) }).entries]] : [])),
    unpricedPurchaseChecks: Object.fromEntries(Object.entries(asRecord(saved.unpricedPurchaseChecks)).flatMap(([key, token]) =>
      key.length <= 320 && isMenuWeek(key.split('/')[0]) && isEntityId(token) ? [[key, token] as const] : [])),
    customItems,
    cookingHistory: restoreCookingHistory(saved.cookingHistory),
    actualPrices: restoreActualPrices(saved.actualPrices),
    shoppingTrips: restoreTrips(saved.shoppingTrips),
    preparedDishes: restorePreparedDishes(saved.preparedDishes),
    preparedUses: [],
  };
  const dishIds = new Set(restored.preparedDishes.map(({ id }) => id));
  restored.preparedUses = restorePreparedUses(saved.preparedUses).filter(({ dishId }) => dishIds.has(dishId));
  const lots = restorePantryLots(saved.pantryLots);
  return lots ? withPantryLots(restored, lots) : restored;
}

export function getWeekCartEntries(state: CartState, week: string, legacyWeek: string) {
  if (week === legacyWeek) return state.entries;
  const manual = Object.fromEntries(Object.entries(state.entries).filter(([, entry]) => !entry.basis && entry.quantity));
  return { ...manual, ...state.weeklyEntries[week] };
}

export function setWeekCartEntry(state: CartState, week: string, legacyWeek: string, id: string, entry: CartEntry | undefined, planned: boolean): CartState {
  const scoped = week !== legacyWeek && planned;
  if (!scoped && week !== legacyWeek && (state.entries[id]?.basis || (state.entries[id] && !state.entries[id]?.quantity))) {
    // Preserve the initial week's saved override when a manual item uses the same product in another week.
    const entries = { ...state.weeklyEntries[week] };
    if (entry) entries[id] = entry;
    else delete entries[id];
    return { ...state, weeklyEntries: { ...state.weeklyEntries, [week]: entries } };
  }
  const entries = { ...(scoped ? state.weeklyEntries[week] : state.entries) };
  if (entry) entries[id] = entry;
  else delete entries[id];
  return scoped ? { ...state, weeklyEntries: { ...state.weeklyEntries, [week]: entries } } : { ...state, entries };
}

export function readCart(raw: string | null) {
  return restoreCart(parseStoredState(raw, CART_READ_VERSIONS));
}

export function legacyLots(cart: Pick<CartState, 'pantryStock' | 'pantryDetails'>): PantryLots {
  return Object.fromEntries(projectLegacyPantryLots(cart.pantryStock, cart.pantryDetails).map((lot) => [lot.id, lot]));
}

/** Keep legacy-shaped display fields as derived projections for existing UI consumers. */
export function withPantryLots(cart: CartState, pantryLots: PantryLots): CartState {
  const pantryDetails: CartState['pantryDetails'] = {};
  const pantryStock = projectPantryLotStock(pantryLots);
  for (const [id, list] of groupPantryLots(pantryLots)) {
    const { ingredientId, name, openedOn, expiresOn, stock } = list[0];
    if (!ingredientId) {
      pantryDetails[id] = { ingredientId, name, openedOn: list.length === 1 ? openedOn : null, expiresOn: list.length === 1 ? expiresOn : null,
        stock: list.length === 1 ? stock : { quantity: null, unit: null } };
    } else if (list.length === 1 && (openedOn || expiresOn)) {
      pantryDetails[ingredientId] = { ingredientId, name, openedOn, expiresOn, stock: { quantity: null, unit: null } };
    }
  }
  return { ...cart, pantryLots, pantryStock, pantryDetails };
}
