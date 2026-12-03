import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePlanner } from '@/src/context/PlannerContext';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import {
  isPantryQuantity,
  isPantryUnit,
  UNKNOWN_PANTRY_STOCK,
  type PantryStock,
} from '@/src/data/pantryStock';
import { getStoreById, SUPERMARKETS } from '@/src/data/supermarkets';
import { PRODUCT_CATEGORY_EN } from '@/src/data/translations';
import { asRecord, readIds, readInteger, readStoredState, writeStoredState } from '@/src/lib/localStorage';
import { calculateGroceries } from '@/src/lib/groceryRequirements';
import { getMenuRecipeSelections } from '@/src/lib/mealPlan';
import type { CartBudgetQuantities } from '@/src/lib/menuBudget';
import {
  compareShoppingBaskets, getBasketNeeds, getPackAmount, getPurchaseBasis, priceShoppingBasket, sumShoppingPrices,
  type CartEntry, type CustomShoppingItem, type ShoppingListItemDetail,
} from '@/src/lib/shoppingBasket';
import type { SupermarketId, SupermarketInfo } from '@/src/types/supermarket';

export type { ShoppingListItemDetail } from '@/src/lib/shoppingBasket';

interface CartState {
  selectedStoreId: SupermarketId | null;
  pantryStock: Record<string, PantryStock>;
  entries: Record<string, CartEntry>;
  customItems: CustomShoppingItem[];
  legacyEntries: boolean;
}

interface CartContextValue {
  selectedStoreId: SupermarketId | null;
  setSelectedStoreId: (storeId: SupermarketId) => void;
  selectedStore: SupermarketInfo | null;
  pantryStock: Record<string, PantryStock>;
  pantryIds: string[];
  setPantryStock: (id: string, stock: PantryStock | null) => void;
  togglePantryId: (id: string) => void;
  setPantryIds: React.Dispatch<React.SetStateAction<string[]>>;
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
  planLoading: boolean;
  planUnavailable: boolean;
  addItem: (productId: string) => void;
  setQuantity: (productId: string, qty: number) => void;
  removeItem: (productId: string) => void;
  toggleChecked: (productId: string) => void;
  clearCart: () => void;
  resetShoppingSetup: (resetPantry: boolean) => void;
}

const CartContext = createContext<CartContextValue | null>(null);
const CART_STORAGE_KEY = 'smakota-cart';
const CART_STORAGE_VERSION = 4;

function restorePantryStock(saved: Record<string, unknown>): CartState['pantryStock'] {
  if (saved.pantryStock === undefined) {
    const ids = readIds(saved.pantryIds, HOME_PANTRY_ITEMS, ['onion', 'oil']);
    return Object.fromEntries(ids.map((id) => [id, UNKNOWN_PANTRY_STOCK]));
  }

  const savedStock = asRecord(saved.pantryStock);
  const stock: CartState['pantryStock'] = {};
  for (const { id } of HOME_PANTRY_ITEMS) {
    if (!Object.hasOwn(savedStock, id)) continue;
    const { quantity, unit } = asRecord(savedStock[id]);
    stock[id] = isPantryQuantity(quantity) && isPantryUnit(unit)
      ? { quantity, unit }
      : UNKNOWN_PANTRY_STOCK;
  }
  return stock;
}

function restoreCart(saved: Record<string, unknown>): CartState {
  const store = SUPERMARKETS.find(({ id }) => id === saved.selectedStoreId);
  const legacy = saved.entries === undefined;
  const savedEntries = asRecord(legacy ? saved.items : saved.entries);
  const entries: CartState['entries'] = {};

  for (const product of store?.products ?? []) {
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
    };
  }
  const customIds = new Set<string>();
  const customItems = (Array.isArray(saved.customItems) ? saved.customItems : []).flatMap((raw): CustomShoppingItem[] => {
    const { id, name, category, quantity, checked } = asRecord(raw);
    const count = readInteger(quantity, 1, Number.MAX_SAFE_INTEGER);
    if (typeof id !== 'string' || !id || customIds.has(id) || typeof name !== 'string' || !name.trim() || !count) return [];
    customIds.add(id);
    const group = typeof category === 'string' && Object.hasOwn(PRODUCT_CATEGORY_EN, category)
      ? category as CustomShoppingItem['category'] : 'Інше';
    return [{ id, name: name.trim(), category: group, quantity: count, checked: checked === true }];
  });

  return {
    selectedStoreId: store?.id ?? null,
    pantryStock: restorePantryStock(saved),
    entries,
    customItems,
    legacyEntries: saved.legacyEntries === true || (legacy && Object.keys(entries).length > 0),
  };
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { menuEntries, recipeRestrictions } = usePlanner();
  const [state, setState] = useState(() => restoreCart(readStoredState(CART_STORAGE_KEY, [1, 2, 3, CART_STORAGE_VERSION])));
  const [catalog, setCatalog] = useState<PlannerRecipe[] | null>(null);
  const [planUnavailable, setPlanUnavailable] = useState(false);
  const { selectedStoreId, pantryStock, entries, customItems, legacyEntries } = state;
  const pantryIds = useMemo(() => Object.keys(pantryStock), [pantryStock]);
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
  const plan = useMemo(() => getMenuRecipeSelections(menuEntries, recipesById, recipeRestrictions),
    [menuEntries, recipesById, recipeRestrictions]);

  const plannedGroceries = useMemo(() =>
    calculateGroceries(plan, pantryStock, selectedStore),
  [plan, pantryStock, selectedStore]);
  const suggestions = useMemo(() => new Map(
    plannedGroceries.purchases.map((purchase) => [purchase.need.pantryId, purchase])
  ), [plannedGroceries]);
  const basketNeeds = useMemo(() => getBasketNeeds(plannedGroceries.needs, entries, pantryStock),
    [plannedGroceries.needs, entries, pantryStock]);
  const storeComparison = useMemo(() => compareShoppingBaskets(SUPERMARKETS, basketNeeds, entries), [basketNeeds, entries]);
  const activeProjection = useMemo(() => selectedStore ? priceShoppingBasket(selectedStore, basketNeeds, entries) : null,
    [selectedStore, basketNeeds, entries]);
  const cartItems = useMemo(() => [...(activeProjection?.priced.values() ?? [])], [activeProjection]);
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
  }, [legacyEntries, hasPlan, catalog, recipesById, menuEntries]);

  useEffect(() => {
    writeStoredState(CART_STORAGE_KEY, { selectedStoreId, pantryStock, entries, customItems, legacyEntries }, CART_STORAGE_VERSION);
  }, [selectedStoreId, pantryStock, entries, customItems, legacyEntries]);

  const setSelectedStoreId = useCallback((newStoreId: SupermarketId) => {
    setState((prev) => prev.selectedStoreId === newStoreId ? prev : { ...prev, selectedStoreId: newStoreId });
  }, []);

  const setPantryIds = useCallback<React.Dispatch<React.SetStateAction<string[]>>>((next) => {
    setState((prev) => {
      const ids = typeof next === 'function' ? next(Object.keys(prev.pantryStock)) : next;
      const pantryStock = Object.fromEntries(
        ids.map((id) => [id, prev.pantryStock[id] ?? UNKNOWN_PANTRY_STOCK])
      );
      return { ...prev, pantryStock };
    });
  }, []);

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
  }, []);

  const togglePantryId = useCallback((id: string) => {
    setPantryIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, [setPantryIds]);

  const changeQuantity = useCallback((productId: string, update: (quantity: number) => number) => {
    setState((prev) => {
      const store = getStoreById(prev.selectedStoreId);
      const product = store?.products.find(({ id }) => id === productId);
      if (!product) return prev;
      const id = product.pantryMatchId;
      const planned = suggestions.get(id);
      const latest = getBasketNeeds(plannedGroceries.needs.filter(({ pantryId }) => pantryId === id),
        prev.entries[id] ? { [id]: prev.entries[id] } : {}, prev.pantryStock);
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
  }, [suggestions, plannedGroceries.needs]);

  const addItem = useCallback((id: string) => changeQuantity(id, (quantity) => quantity + 1), [changeQuantity]);
  const setQuantity = useCallback((id: string, qty: number) => changeQuantity(id, () => qty), [changeQuantity]);
  const removeItem = useCallback((id: string) => setQuantity(id, 0), [setQuantity]);

  const toggleChecked = useCallback((productId: string) => {
    setState((prev) => {
      const product = getStoreById(prev.selectedStoreId)?.products.find(({ id }) => id === productId);
      if (!product) return prev;
      const id = product.pantryMatchId;
      const entry = prev.entries[id];
      const quantity = cartItems.find(({ product: listed }) => listed.id === productId)?.quantity ?? 0;
      if (quantity <= 0) return prev;

      const checked = entry?.checkedQuantity === quantity && entry.checkedUnit === product.unit;
      const next = { ...entry, checkedQuantity: checked ? undefined : quantity, checkedUnit: product.unit };
      return { ...prev, entries: { ...prev.entries, [id]: next } };
    });
  }, [cartItems]);

  const clearCart = useCallback(() => {
    const entries = Object.fromEntries([...suggestions].map(([id, purchase]) =>
      [id, { quantity: 0, basis: getPurchaseBasis(purchase.need) }]
    ));
    setState((prev) => ({ ...prev, entries, customItems: [], legacyEntries: false }));
  }, [suggestions]);

  const resetShoppingSetup = useCallback((resetPantry: boolean) => {
    setState((previous) => restoreCart(resetPantry ? {} : { pantryStock: previous.pantryStock }));
  }, []);

  const addCustomItem = useCallback<CartContextValue['addCustomItem']>((item) => {
    const name = item.name.trim();
    if (!name || !Number.isSafeInteger(item.quantity) || item.quantity < 1) return;
    const id = globalThis.crypto?.randomUUID?.() ?? `custom-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setState((prev) => ({ ...prev, customItems: [...prev.customItems, { ...item, name, id, checked: false }] }));
  }, []);
  const updateCustomItem = useCallback<CartContextValue['updateCustomItem']>((id, update) => {
    if (update.quantity !== undefined && (!Number.isSafeInteger(update.quantity) || update.quantity < 1)) return;
    setState((prev) => ({ ...prev, customItems: prev.customItems.map((item) => item.id === id ? { ...item, ...update } : item) }));
  }, []);
  const removeCustomItem = useCallback((id: string) => {
    setState((prev) => ({ ...prev, customItems: prev.customItems.filter((item) => item.id !== id) }));
  }, []);

  const totalItemsCount = [...cartItems, ...customItems].reduce((sum, item) => sum + item.quantity, 0);
  const subtotalUah = sumShoppingPrices(cartItems);
  const basketMissing = activeProjection?.missing.length ?? 0;
  const value = useMemo<CartContextValue>(() => ({
    selectedStoreId, setSelectedStoreId, selectedStore, pantryStock, pantryIds,
    setPantryStock, togglePantryId, setPantryIds, cartItems, totalItemsCount, subtotalUah, getBudgetCartQuantities,
    plannedGroceries, planLoading, planUnavailable: hasPlan && planUnavailable,
    addItem, setQuantity, removeItem, toggleChecked, clearCart, resetShoppingSetup, customItems, addCustomItem, updateCustomItem, removeCustomItem,
    storeComparison, basketMissing, missingBasketLabels,
  }), [
    selectedStoreId, setSelectedStoreId, selectedStore, pantryStock, pantryIds,
    setPantryStock, togglePantryId, setPantryIds, cartItems, totalItemsCount, subtotalUah, getBudgetCartQuantities,
    plannedGroceries, planLoading, planUnavailable, hasPlan,
    addItem, setQuantity, removeItem, toggleChecked, clearCart, resetShoppingSetup, customItems, addCustomItem, updateCustomItem, removeCustomItem,
    storeComparison, basketMissing, missingBasketLabels,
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
