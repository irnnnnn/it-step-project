import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePlanner } from '@/src/context/PlannerContext';
import { canonicalIngredientId } from '@/src/data/ingredients';
import { restorePantryData, type UnmatchedPantryStock } from '@/src/lib/pantryMigration';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import {
  isPantryQuantity,
  isPantryUnit,
  rememberPantryItems,
  UNKNOWN_PANTRY_STOCK,
  type PantryStock,
} from '@/src/data/pantryStock';
import { getStoreById, SUPERMARKETS } from '@/src/data/supermarkets';
import { PRODUCT_CATEGORY_EN } from '@/src/data/translations';
import { asRecord, parseStoredState, readIds, readInteger, readLocalValue, writeLocalValue } from '@/src/lib/localStorage';
import { calculateGroceries } from '@/src/lib/groceryRequirements';
import { getMenuRecipeSelections } from '@/src/lib/mealPlan';
import { applyRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';
import type { CartBudgetQuantities } from '@/src/lib/menuBudget';
import {
  compareShoppingBaskets, getBasketNeeds, getPackAmount, getPurchaseBasis, priceShoppingBasket, sumShoppingPrices,
  type CartEntry, type CustomShoppingItem, type ShoppingListItemDetail,
} from '@/src/lib/shoppingBasket';
import type { SupermarketId, SupermarketInfo } from '@/src/types/supermarket';
import { newInventoryId, pantryItemIds, previewConsumption, restoreCookingHistory, reverseConsumption,
  type CookedDish, type CookingDraft, type IngredientUse, type PurchaseCandidate, type PurchaseTransfer, type StockDeduction,
} from '@/src/lib/inventoryTransactions';
import { getPurchasedItems, transferPurchases } from '@/src/lib/purchaseTransfers';

export type { ShoppingListItemDetail } from '@/src/lib/shoppingBasket';

interface CartState {
  selectedStoreId: SupermarketId | null;
  pantryStock: Record<string, PantryStock>;
  unmatchedPantryStock: UnmatchedPantryStock[];
  recentPantryIds: string[];
  pantryAddCounts: Readonly<Record<string, number>>;
  entries: Record<string, CartEntry>;
  customItems: CustomShoppingItem[];
  legacyEntries: boolean;
  cookingHistory: CookedDish[];
}

interface CartContextValue {
  selectedStoreId: SupermarketId | null;
  setSelectedStoreId: (storeId: SupermarketId) => void;
  selectedStore: SupermarketInfo | null;
  pantryStock: Record<string, PantryStock>;
  unmatchedPantryStock: UnmatchedPantryStock[];
  recentPantryIds: string[];
  pantryAddCounts: Readonly<Record<string, number>>;
  planningPantryStock: Readonly<Record<string, PantryStock>>;
  addPantryItems: (items: Readonly<Record<string, PantryStock>>) => Promise<number>;
  setPantryStock: (id: string, stock: PantryStock | null) => void;
  clearPantry: () => void;
  cartItems: ShoppingListItemDetail[];
  customItems: CustomShoppingItem[];
  addCustomItem: (item: Pick<CustomShoppingItem, 'name' | 'quantity' | 'category'>) => void;
  updateCustomItem: (id: string, update: Partial<Pick<CustomShoppingItem, 'quantity' | 'checked'>>) => void;
  removeCustomItem: (id: string) => void;
  storeComparison: ReturnType<typeof compareShoppingBaskets>;
  basketMissing: number;
  missingBasketLabels: { uk: string; en: string }[];
  totalItemsCount: number;
  subtotalUah: number;
  getBudgetCartQuantities: CartBudgetQuantities;
  plannedGroceries: ReturnType<typeof calculateGroceries>;
  plannedSubstitutes: ReadonlyMap<string, ReadonlyMap<string, { uk: string; en: string }>>;
  planLoading: boolean;
  planUnavailable: boolean;
  addItem: (productId: string) => void;
  setQuantity: (productId: string, qty: number) => void;
  removeItem: (productId: string) => void;
  toggleChecked: (productId: string) => void;
  clearCart: () => void;
  resetShoppingSetup: (resetPantry: boolean) => void;
  cookingHistory: CookedDish[];
  recordCooking: (draft: CookingDraft, ingredients: IngredientUse[], expected: StockDeduction[]) => Promise<CookedDish | null>;
  undoCookingDeduction: (id: string) => Promise<boolean>;
  saveCookingFeedback: (id: string, rating: number | null, note: string) => Promise<void>;
  purchasedItems: PurchaseCandidate[];
  transferPurchasedItems: (transfers: PurchaseTransfer[]) => Promise<boolean>;
}

const CartContext = createContext<CartContextValue | null>(null);
const CART_STORAGE_KEY = 'smakota-cart';
const CART_STORAGE_VERSION = 5;
const NO_PLANNING_STOCK: Readonly<Record<string, PantryStock>> = Object.freeze({});
const CART_READ_VERSIONS = [1, 2, 3, 4, CART_STORAGE_VERSION];
const allStoreProducts = new Map(SUPERMARKETS.flatMap((store) => store.products.map((product) => [product.pantryMatchId, product] as const)));

function restoreCart(saved: Record<string, unknown>): CartState {
  const store = SUPERMARKETS.find(({ id }) => id === saved.selectedStoreId);
  const legacy = saved.entries === undefined;
  const savedEntries = asRecord(legacy ? saved.items : saved.entries);
  const entries: CartState['entries'] = {};

  const products = legacy ? new Map(store?.products.map((product) => [product.pantryMatchId, product] as const))
    : new Map([...allStoreProducts, ...store?.products.map((product) => [product.pantryMatchId, product] as const) ?? []]);
  for (const product of products.values()) {
    const id = product.pantryMatchId;
    if (!Object.hasOwn(savedEntries, id)) continue;
    const item = asRecord(savedEntries[id]);
    const quantity = readInteger(item.quantity, legacy ? 1 : 0, Number.MAX_SAFE_INTEGER);
    const checkedQuantity = legacy && item.checked === true
      ? quantity
      : readInteger(item.checkedQuantity, 1, Number.MAX_SAFE_INTEGER);
    const checkedUnit = legacy ? product.unit : item.checkedUnit;
    const storedAmount = asRecord(item.amount);
    const amountUnit = storedAmount.unit;
    const parts = typeof item.basis === 'string' ? item.basis.split('/') : [];
    const legacyPack = Number(parts[2]);
    const legacyPackUnit = parts[3];
    const normalizedUnit = (unit: unknown): unit is 'g' | 'ml' | 'piece' => unit === 'g' || unit === 'ml' || unit === 'piece';
    const amount = normalizedUnit(amountUnit) && typeof storedAmount.value === 'number' &&
      Number.isFinite(storedAmount.value) && storedAmount.value > 0
      ? { value: storedAmount.value, unit: amountUnit }
      : quantity && parts.length === 4 && Number.isFinite(legacyPack) && legacyPack > 0 && normalizedUnit(legacyPackUnit)
        ? { value: Number((legacyPack * quantity).toPrecision(12)), unit: legacyPackUnit }
        : quantity ? getPackAmount(product.unit, quantity) : undefined;

    entries[id] = {
      quantity,
      amount,
      basis: parts.length >= 2 ? parts.slice(0, 2).join('/') : undefined,
      checkedQuantity,
      checkedUnit: typeof checkedUnit === 'string' ? checkedUnit : undefined,
      checkedId: typeof item.checkedId === 'string' ? item.checkedId : undefined,
    };
  }
  const customIds = new Set<string>();
  const customItems = (Array.isArray(saved.customItems) ? saved.customItems : []).flatMap((raw): CustomShoppingItem[] => {
    const { id, name, category, quantity, checked, checkedId } = asRecord(raw);
    const count = readInteger(quantity, 1, Number.MAX_SAFE_INTEGER);
    if (typeof id !== 'string' || !id || customIds.has(id) || typeof name !== 'string' || !name.trim() || !count) return [];
    customIds.add(id);
    const group = typeof category === 'string' && Object.hasOwn(PRODUCT_CATEGORY_EN, category)
      ? category as CustomShoppingItem['category'] : 'Інше';
    return [{ id, name: name.trim(), category: group, quantity: count, checked: checked === true,
      checkedId: typeof checkedId === 'string' ? checkedId : undefined }];
  });

  const pantryAddCounts = Object.fromEntries(Object.entries(asRecord(saved.pantryAddCounts)).flatMap(([id, value]) => {
    const count = readInteger(value, 1, Number.MAX_SAFE_INTEGER);
    return pantryItemIds.has(id) && count !== undefined ? [[id, count]] : [];
  }));

  return {
    selectedStoreId: store?.id ?? null,
    ...restorePantryData(saved),
    recentPantryIds: rememberPantryItems(readIds(
      Array.isArray(saved.recentPantryIds) ? saved.recentPantryIds.map((id) => typeof id === 'string' ? canonicalIngredientId(id) : id) : [],
      HOME_PANTRY_ITEMS, [],
    )),
    pantryAddCounts,
    entries,
    customItems,
    legacyEntries: saved.legacyEntries === true || (legacy && Object.keys(entries).length > 0),
    cookingHistory: restoreCookingHistory(saved.cookingHistory),
  };
}

function readCart(raw: string | null) {
  return restoreCart(parseStoredState(raw, CART_READ_VERSIONS));
}

function useStoredCart() {
  const [snapshot, setSnapshot] = useState(() => {
    const raw = readLocalValue(CART_STORAGE_KEY);
    return { raw, data: readCart(raw) };
  });
  const latest = useRef(snapshot);
  const update = useCallback(async (apply: (current: CartState) => CartState) => {
    function commit() {
      const raw = readLocalValue(CART_STORAGE_KEY);
      const current = raw === latest.current.raw ? latest.current.data : readCart(raw);
      const data = apply(current);
      const serialized = JSON.stringify({ version: CART_STORAGE_VERSION, data });
      if (serialized !== raw) writeLocalValue(CART_STORAGE_KEY, serialized);
      const persisted = readLocalValue(CART_STORAGE_KEY) === serialized;
      const next = { raw: persisted ? serialized : raw, data };
      latest.current = next;
      setSnapshot(next);
      return data;
    }

    // Serialize read, validation and write together when several tabs share this cart.
    if (!navigator.locks) return commit();
    let acquired = false;
    try {
      return await navigator.locks.request(CART_STORAGE_KEY, () => {
        acquired = true;
        return commit();
      });
    } catch (error) {
      if (acquired) throw error;
      return commit();
    }
  }, []);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== CART_STORAGE_KEY && event.key !== null) return;
      const raw = readLocalValue(CART_STORAGE_KEY);
      if (raw === latest.current.raw) return;
      const next = { raw, data: readCart(raw) };
      latest.current = next;
      setSnapshot(next);
    }
    window.addEventListener('storage', sync);
    void update((current) => current);
    return () => window.removeEventListener('storage', sync);
  }, [update]);

  return [snapshot.data, update] as const;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { menuEntries, recipeRestrictions, recipeSubstitutions, usePantryForPlan } = usePlanner();
  const [state, setState] = useStoredCart();
  const [catalog, setCatalog] = useState<PlannerRecipe[] | null>(null);
  const [planUnavailable, setPlanUnavailable] = useState(false);
  const { selectedStoreId, pantryStock, unmatchedPantryStock, recentPantryIds, pantryAddCounts, entries, customItems, legacyEntries, cookingHistory } = state;
  const planningPantryStock = usePantryForPlan ? pantryStock : NO_PLANNING_STOCK;
  const selectedStore = getStoreById(selectedStoreId);
  const hasPlan = menuEntries.length > 0;
  const planLoading = hasPlan && !catalog && !planUnavailable;

  useEffect(() => {
    if (!hasPlan || catalog) return;
    let active = true;
    setPlanUnavailable(false);
    import('@/src/data/plannerRecipes').then(({ PLANNER_RECIPES }) => {
      if (active) setCatalog(PLANNER_RECIPES);
    }).catch(() => {
      if (active) setPlanUnavailable(true);
    });
    return () => { active = false; };
  }, [hasPlan, catalog]);

  const recipesById = useMemo(() => new Map((catalog ?? []).map((recipe) => [recipe.id, recipe])), [catalog]);
  const plan = useMemo(() => getMenuRecipeSelections(menuEntries, recipesById, recipeRestrictions, (recipe) =>
    applyRecipeSubstitutions(recipe, recipeSubstitutions[recipe.id], recipeRestrictions)),
  [menuEntries, recipesById, recipeRestrictions, recipeSubstitutions]);

  const plannedSubstitutes = useMemo(() => {
    const labels = new Map<string, Map<string, { uk: string; en: string }>>();
    for (const { recipe } of plan) {
      for (const [index, rule] of Object.entries(recipe.ingredientVariant?.applied ?? {})) {
        const ingredient = recipe.ingredients[Number(index)];
        const english = recipe.english.ingredients[Number(index)];
        if (!ingredient?.pantryId || !english) continue;
        const variants = labels.get(ingredient.pantryId) ?? new Map<string, { uk: string; en: string }>();
        variants.set(rule, {
          uk: [ingredient.name, ingredient.note].filter(Boolean).join(' · '),
          en: [english.name, english.note].filter(Boolean).join(' · '),
        });
        labels.set(ingredient.pantryId, variants);
      }
    }
    return labels;
  }, [plan]);

  const plannedGroceries = useMemo(() =>
    calculateGroceries(plan, planningPantryStock, selectedStore),
  [plan, planningPantryStock, selectedStore]);
  const suggestions = useMemo(() => new Map(
    plannedGroceries.purchases.map((purchase) => [purchase.need.pantryId, purchase])
  ), [plannedGroceries]);
  const basketNeeds = useMemo(() => getBasketNeeds(plannedGroceries.needs, entries, planningPantryStock),
    [plannedGroceries.needs, entries, planningPantryStock]);
  const storeComparison = useMemo(() => compareShoppingBaskets(SUPERMARKETS, basketNeeds, entries), [basketNeeds, entries]);
  const activeProjection = useMemo(() => selectedStore ? priceShoppingBasket(selectedStore, basketNeeds, entries) : null,
    [selectedStore, basketNeeds, entries]);
  const cartItems = useMemo(() => [...(activeProjection?.priced.values() ?? [])], [activeProjection]);
  const purchasedItems = useMemo(() => getPurchasedItems(cartItems, entries, customItems), [cartItems, entries, customItems]);
  const missingBasketLabels = useMemo(() => (activeProjection?.missing ?? []).filter(({ need }) => !need)
    .map(({ pantryId }) => {
      const item = HOME_PANTRY_ITEMS.find(({ id }) => id === pantryId);
      return { uk: item?.label ?? pantryId, en: item?.labelEn ?? item?.label ?? pantryId };
    }), [activeProjection]);
  const activePacks = useMemo(() => new Map((selectedStore ?? SUPERMARKETS[0]).products.map((product) =>
    [product.pantryMatchId, getPackAmount(product.unit, 1)])), [selectedStore]);
  const getBudgetCartQuantities = useCallback<CartBudgetQuantities>((purchases) => {
    const planned = new Map(purchases.map((purchase) => [purchase.need.pantryId, purchase]));
    const quantities = new Map<string, number | null>();
    for (const [id, entry] of Object.entries(entries)) {
      const purchase = planned.get(id);
      if (entry.quantity === undefined || (entry.basis && (!purchase || entry.basis !== getPurchaseBasis(purchase.need)))) continue;
      const pack = activePacks.get(id);
      const amount = entry.amount;
      quantities.set(id, amount && amount.unit !== pack?.unit ? null :
        amount && pack ? Math.ceil(Number((amount.value / pack.value).toPrecision(12))) : entry.quantity);
    }
    return quantities;
  }, [entries, activePacks]);

  useEffect(() => {
    if (!legacyEntries || (hasPlan && !catalog)) return;
    const formerlyGenerated = new Set(menuEntries.flatMap(({ recipeId }) => recipesById.get(recipeId)?.pantryIds ?? []));
    setState((prev) => {
      if (!prev.legacyEntries) return prev;
      const next = { ...prev.entries };
      for (const id of formerlyGenerated) {
        const entry = next[id];
        // The previous planner added one pack per missing ingredient, without recording its source.
        if (entry?.quantity === 1 && !prev.pantryStock[id]) {
          next[id] = { ...entry, quantity: undefined, amount: undefined };
        }
      }
      return { ...prev, entries: next, legacyEntries: false };
    });
  }, [legacyEntries, hasPlan, catalog, recipesById, menuEntries, setState]);

  const setSelectedStoreId = useCallback((newStoreId: SupermarketId) => {
    setState((prev) => prev.selectedStoreId === newStoreId ? prev : { ...prev, selectedStoreId: newStoreId });
  }, [setState]);

  const clearPantry = useCallback(() => {
    setState((prev) => ({ ...prev, pantryStock: {}, unmatchedPantryStock: [] }));
  }, [setState]);

  const addPantryItems = useCallback<CartContextValue['addPantryItems']>(async (items) => {
    let count = 0;
    await setState((prev) => {
      const added = Object.keys(items).filter((id) => pantryItemIds.has(id) && !Object.hasOwn(prev.pantryStock, id));
      count = added.length;
      if (!count) return prev;
      const pantryStock = { ...prev.pantryStock };
      const pantryAddCounts = { ...prev.pantryAddCounts };
      for (const id of added) {
        const { quantity, unit } = items[id];
        pantryStock[id] = isPantryQuantity(quantity) && isPantryUnit(unit) ? { quantity, unit } : UNKNOWN_PANTRY_STOCK;
        pantryAddCounts[id] = Math.min(Number.MAX_SAFE_INTEGER, (pantryAddCounts[id] ?? 0) + 1);
      }
      return { ...prev, pantryStock, pantryAddCounts, recentPantryIds: rememberPantryItems(prev.recentPantryIds, added) };
    });
    return count;
  }, [setState]);

  const setPantryStock = useCallback((id: string, stock: PantryStock | null) => {
    setState((prev) => {
      const pantryStock = { ...prev.pantryStock };
      if (stock === null) {
        delete pantryStock[id];
      } else {
        pantryStock[id] = stock;
      }
      return { ...prev, pantryStock };
    });
  }, [setState]);

  const changeQuantity = useCallback((productId: string, update: (quantity: number) => number) => {
    setState((prev) => {
      const store = getStoreById(prev.selectedStoreId);
      const product = store?.products.find(({ id }) => id === productId);
      if (!product) return prev;
      const id = product.pantryMatchId;
      const planned = suggestions.get(id);
      const latest = getBasketNeeds(plannedGroceries.needs.filter(({ pantryId }) => pantryId === id),
        prev.entries[id] ? { [id]: prev.entries[id] } : {}, usePantryForPlan ? prev.pantryStock : NO_PLANNING_STOCK);
      const row = store && [...priceShoppingBasket(store, latest, prev.entries).priced.values()][0];
      const quantity = update(row ? row.quantity : 0);
      if (!Number.isSafeInteger(quantity)) return prev;

      const entries = { ...prev.entries };
      if (planned) {
        entries[id] = { quantity: Math.max(0, quantity), amount: quantity > 0 ? getPackAmount(product.unit, quantity) : undefined,
          basis: getPurchaseBasis(planned.need) };
      } else if (quantity > 0) {
        entries[id] = { quantity, amount: getPackAmount(product.unit, quantity) };
      } else {
        delete entries[id];
      }
      return { ...prev, entries };
    });
  }, [suggestions, plannedGroceries.needs, usePantryForPlan, setState]);

  const addItem = useCallback((id: string) => changeQuantity(id, (quantity) => quantity + 1), [changeQuantity]);
  const setQuantity = useCallback((id: string, qty: number) => changeQuantity(id, () => qty), [changeQuantity]);
  const removeItem = useCallback((id: string) => setQuantity(id, 0), [setQuantity]);

  const toggleChecked = useCallback((productId: string) => {
    const checkedId = newInventoryId();
    setState((prev) => {
      const product = getStoreById(prev.selectedStoreId)?.products.find(({ id }) => id === productId);
      if (!product) return prev;
      const id = product.pantryMatchId;
      const entry = prev.entries[id];
      const quantity = cartItems.find(({ product: listed }) => listed.id === productId)?.quantity ?? 0;
      if (quantity <= 0) return prev;

      const checked = entry?.checkedQuantity === quantity && entry.checkedUnit === product.unit;
      const next = { ...entry, checkedQuantity: checked ? undefined : quantity, checkedUnit: product.unit, checkedId: checked ? undefined : checkedId };
      return { ...prev, entries: { ...prev.entries, [id]: next } };
    });
  }, [cartItems, setState]);

  const clearCart = useCallback(() => {
    const entries = Object.fromEntries([...suggestions].map(([id, purchase]) =>
      [id, { quantity: 0, basis: getPurchaseBasis(purchase.need) }]
    ));
    setState((prev) => ({ ...prev, entries, customItems: [], legacyEntries: false }));
  }, [suggestions, setState]);

  const resetShoppingSetup = useCallback((resetPantry: boolean) => {
    setState((previous) => ({
      ...restoreCart(resetPantry ? {} : { pantryStock: previous.pantryStock, unmatchedPantryStock: previous.unmatchedPantryStock, recentPantryIds: previous.recentPantryIds, pantryAddCounts: previous.pantryAddCounts }),
      cookingHistory: previous.cookingHistory,
    }));
  }, [setState]);

  const addCustomItem = useCallback<CartContextValue['addCustomItem']>((item) => {
    const name = item.name.trim();
    if (!name || !Number.isSafeInteger(item.quantity) || item.quantity < 1) return;
    const id = globalThis.crypto?.randomUUID?.() ?? `custom-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setState((prev) => ({ ...prev, customItems: [...prev.customItems, { ...item, name, id, checked: false }] }));
  }, [setState]);
  const updateCustomItem = useCallback<CartContextValue['updateCustomItem']>((id, update) => {
    if (update.quantity !== undefined && (!Number.isSafeInteger(update.quantity) || update.quantity < 1)) return;
    const checkedId = newInventoryId();
    setState((prev) => ({ ...prev, customItems: prev.customItems.map((item) => {
      if (item.id !== id) return item;
      const next = { ...item, ...update };
      return { ...next, checkedId: next.checked ? checkedId : undefined };
    }) }));
  }, [setState]);
  const removeCustomItem = useCallback((id: string) => {
    setState((prev) => ({ ...prev, customItems: prev.customItems.filter((item) => item.id !== id) }));
  }, [setState]);

  const recordCooking = useCallback<CartContextValue['recordCooking']>(async (draft, ingredients, expected) => {
    const next = await setState((prev) => {
      if (prev.cookingHistory.some(({ id }) => id === draft.id)) return prev;
      const { deductions, pantryStock } = previewConsumption(prev.pantryStock, ingredients);
      if (JSON.stringify(deductions) !== JSON.stringify(expected)) return prev;
      const record: CookedDish = { ...draft, deductions, reversed: false };
      return { ...prev, pantryStock, cookingHistory: [record, ...prev.cookingHistory] };
    });
    return next.cookingHistory.find(({ id }) => id === draft.id) ?? null;
  }, [setState]);

  const undoCookingDeduction = useCallback<CartContextValue['undoCookingDeduction']>(async (id) => {
    const next = await setState((prev) => {
      const dish = prev.cookingHistory.find((item) => item.id === id);
      if (!dish || dish.reversed || !dish.deductions.length) return prev;
      const pantryStock = reverseConsumption(prev.pantryStock, dish.deductions);
      if (!pantryStock) return prev;
      return { ...prev, pantryStock, cookingHistory: prev.cookingHistory.map((item) => item.id === id ? { ...item, reversed: true } : item) };
    });
    return next.cookingHistory.some((dish) => dish.id === id && dish.reversed);
  }, [setState]);

  const saveCookingFeedback = useCallback<CartContextValue['saveCookingFeedback']>(async (id, rating, note) => {
    await setState((prev) => ({
      ...prev, cookingHistory: prev.cookingHistory.map((item) => item.id === id ? { ...item, rating, note: note.trim() } : item),
    }));
  }, [setState]);

  const transferPurchasedItems = useCallback<CartContextValue['transferPurchasedItems']>(async (transfers) => {
    let transferred = false;
    await setState((prev) => {
      const store = getStoreById(prev.selectedStoreId);
      const stockForPlan = usePantryForPlan ? prev.pantryStock : NO_PLANNING_STOCK;
      const groceries = calculateGroceries(plan, stockForPlan, store);
      const needs = getBasketNeeds(groceries.needs, prev.entries, stockForPlan);
      const rows = store ? [...priceShoppingBasket(store, needs, prev.entries).priced.values()] : [];
      const latest = getPurchasedItems(rows, prev.entries, prev.customItems);
      const result = transferPurchases(prev.pantryStock, prev.entries, prev.customItems, latest, transfers);
      if (!result) return prev;
      if (!usePantryForPlan) {
        // A transferred purchase fulfills its list entry even when this plan ignores pantry stock.
        const planned = new Map(rows.flatMap(({ product, planned }) => planned ? [[product.pantryMatchId, planned.need] as const] : []));
        for (const { source, id } of transfers) {
          const need = source === 'store' ? planned.get(id) : undefined;
          if (need) result.entries[id] = { quantity: 0, basis: getPurchaseBasis(need) };
        }
      }
      transferred = true;
      return { ...prev, ...result, recentPantryIds: rememberPantryItems(prev.recentPantryIds, transfers.map(({ pantryId }) => pantryId)) };
    });
    return transferred;
  }, [plan, usePantryForPlan, setState]);

  const totalItemsCount = [...cartItems, ...customItems].reduce((sum, item) => sum + item.quantity, 0);
  const subtotalUah = sumShoppingPrices(cartItems);
  const basketMissing = activeProjection?.missing.length ?? 0;
  const value = useMemo<CartContextValue>(() => ({
    selectedStoreId, setSelectedStoreId, selectedStore, pantryStock, planningPantryStock, unmatchedPantryStock, recentPantryIds, pantryAddCounts, addPantryItems,
    setPantryStock, clearPantry, cartItems, totalItemsCount, subtotalUah, getBudgetCartQuantities,
    plannedGroceries, plannedSubstitutes, planLoading, planUnavailable: hasPlan && planUnavailable,
    addItem, setQuantity, removeItem, toggleChecked, clearCart, resetShoppingSetup, customItems, addCustomItem, updateCustomItem, removeCustomItem,
    storeComparison, basketMissing, missingBasketLabels,
    cookingHistory, recordCooking, undoCookingDeduction, saveCookingFeedback, purchasedItems, transferPurchasedItems,
  }), [
    selectedStoreId, setSelectedStoreId, selectedStore, pantryStock, planningPantryStock, unmatchedPantryStock, recentPantryIds, pantryAddCounts, addPantryItems,
    setPantryStock, clearPantry, cartItems, totalItemsCount, subtotalUah, getBudgetCartQuantities,
    plannedGroceries, plannedSubstitutes, planLoading, planUnavailable, hasPlan,
    addItem, setQuantity, removeItem, toggleChecked, clearCart, resetShoppingSetup, customItems, addCustomItem, updateCustomItem, removeCustomItem,
    storeComparison, basketMissing, missingBasketLabels,
    cookingHistory, recordCooking, undoCookingDeduction, saveCookingFeedback, purchasedItems, transferPurchasedItems,
  ]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within CartProvider');
  }
  return ctx;
}
