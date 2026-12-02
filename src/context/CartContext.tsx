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
import { asRecord, readIds, readInteger, readStoredState, writeStoredState } from '@/src/lib/localStorage';
import { calculateGroceries, type GroceryPurchase } from '@/src/lib/groceryRequirements';
import { getMenuRecipeSelections } from '@/src/lib/mealPlan';
import type { CartBudgetQuantities } from '@/src/lib/menuBudget';
import type { SupermarketId, SupermarketInfo, SupermarketProduct } from '@/src/types/supermarket';

export interface ShoppingListItemDetail {
  product: SupermarketProduct;
  quantity: number;
  lineTotalUah: number;
  checked: boolean;
  planned?: GroceryPurchase;
}

interface CartEntry {
  quantity?: number;
  basis?: string;
  checkedQuantity?: number;
  checkedUnit?: string;
}

interface CartState {
  selectedStoreId: SupermarketId | null;
  pantryStock: Record<string, PantryStock>;
  entries: Record<string, CartEntry>;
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
}

const CartContext = createContext<CartContextValue | null>(null);
const CART_STORAGE_KEY = 'smakota-cart';
const CART_STORAGE_VERSION = 3;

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

function restoreCart(): CartState {
  const saved = readStoredState(CART_STORAGE_KEY, [1, 2, CART_STORAGE_VERSION]);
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

    entries[id] = {
      quantity,
      basis: typeof item.basis === 'string' ? item.basis : undefined,
      checkedQuantity,
      checkedUnit: typeof checkedUnit === 'string' ? checkedUnit : undefined,
    };
  }

  return {
    selectedStoreId: store?.id ?? null,
    pantryStock: restorePantryStock(saved),
    entries,
    legacyEntries: saved.legacyEntries === true || (legacy && Object.keys(entries).length > 0),
  };
}

function purchaseBasis(purchase: GroceryPurchase): string {
  const { shortage } = purchase.need;
  return [shortage.value, shortage.unit, purchase.pack.value, purchase.pack.unit].join('/');
}

function cartQuantity(entry?: CartEntry, purchase?: GroceryPurchase): number {
  const suggested = purchase?.quantity ?? 0;
  if (entry?.quantity === undefined) return suggested;
  if (entry.basis === undefined) return Math.max(entry.quantity, suggested);
  return purchase && entry.basis === purchaseBasis(purchase) ? entry.quantity : suggested;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { menuEntries, recipeRestrictions } = usePlanner();
  const [state, setState] = useState(restoreCart);
  const [catalog, setCatalog] = useState<PlannerRecipe[] | null>(null);
  const [planUnavailable, setPlanUnavailable] = useState(false);
  const { selectedStoreId, pantryStock, entries, legacyEntries } = state;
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
  const getBudgetCartQuantities = useCallback<CartBudgetQuantities>((purchases) => {
    const planned = new Map(purchases.map((purchase) => [purchase.need.pantryId, purchase]));
    const quantities = new Map<string, number>();
    for (const [id, entry] of Object.entries(entries)) {
      if (entry.quantity !== undefined) quantities.set(id, cartQuantity(entry, planned.get(id)));
    }
    return quantities;
  }, [entries]);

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
          next[id] = { ...entry, quantity: undefined };
        }
      }
      return { ...prev, entries: next, legacyEntries: false };
    });
  }, [legacyEntries, hasPlan, catalog, recipesById, menuEntries]);

  useEffect(() => {
    writeStoredState(CART_STORAGE_KEY, { selectedStoreId, pantryStock, entries, legacyEntries }, CART_STORAGE_VERSION);
  }, [selectedStoreId, pantryStock, entries, legacyEntries]);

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
      const product = getStoreById(prev.selectedStoreId)?.products.find(({ id }) => id === productId);
      if (!product) return prev;
      const id = product.pantryMatchId;
      const planned = suggestions.get(id);
      const quantity = update(cartQuantity(prev.entries[id], planned));
      if (!Number.isSafeInteger(quantity)) return prev;

      const entries = { ...prev.entries };
      if (planned) {
        entries[id] = { quantity: Math.max(0, quantity), basis: purchaseBasis(planned) };
      } else if (quantity > 0) {
        entries[id] = { quantity };
      } else {
        delete entries[id];
      }
      return { ...prev, entries };
    });
  }, [suggestions]);

  const addItem = useCallback((id: string) => changeQuantity(id, (quantity) => quantity + 1), [changeQuantity]);
  const setQuantity = useCallback((id: string, qty: number) => changeQuantity(id, () => qty), [changeQuantity]);
  const removeItem = useCallback((id: string) => setQuantity(id, 0), [setQuantity]);

  const toggleChecked = useCallback((productId: string) => {
    setState((prev) => {
      const product = getStoreById(prev.selectedStoreId)?.products.find(({ id }) => id === productId);
      if (!product) return prev;
      const id = product.pantryMatchId;
      const entry = prev.entries[id];
      const quantity = cartQuantity(entry, suggestions.get(id));
      if (quantity <= 0) return prev;

      const checked = entry?.checkedQuantity === quantity && entry.checkedUnit === product.unit;
      const next = { ...entry, checkedQuantity: checked ? undefined : quantity, checkedUnit: product.unit };
      return { ...prev, entries: { ...prev.entries, [id]: next } };
    });
  }, [suggestions]);

  const clearCart = useCallback(() => {
    const entries = Object.fromEntries([...suggestions].map(([id, purchase]) =>
      [id, { quantity: 0, basis: purchaseBasis(purchase) }]
    ));
    setState((prev) => ({ ...prev, entries, legacyEntries: false }));
  }, [suggestions]);

  const cartItems = useMemo<ShoppingListItemDetail[]>(() => {
    const rows: ShoppingListItemDetail[] = [];
    for (const product of selectedStore?.products ?? []) {
      const id = product.pantryMatchId;
      const planned = suggestions.get(id);
      const entry = entries[id];
      const quantity = cartQuantity(entry, planned);
      if (quantity <= 0) continue;

      rows.push({
        product,
        planned,
        quantity,
        lineTotalUah: Math.round(product.priceUah * quantity * 100) / 100,
        checked: entry?.checkedQuantity === quantity && entry.checkedUnit === product.unit,
      });
    }
    return rows;
  }, [selectedStore, entries, suggestions]);

  const totalItemsCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const subtotalUah = Math.round(cartItems.reduce((sum, item) => sum + item.lineTotalUah, 0) * 100) / 100;
  const value = useMemo<CartContextValue>(() => ({
    selectedStoreId, setSelectedStoreId, selectedStore, pantryStock, pantryIds,
    setPantryStock, togglePantryId, setPantryIds, cartItems, totalItemsCount, subtotalUah, getBudgetCartQuantities,
    plannedGroceries, planLoading, planUnavailable: hasPlan && planUnavailable,
    addItem, setQuantity, removeItem, toggleChecked, clearCart,
  }), [
    selectedStoreId, setSelectedStoreId, selectedStore, pantryStock, pantryIds,
    setPantryStock, togglePantryId, setPantryIds, cartItems, totalItemsCount, subtotalUah, getBudgetCartQuantities,
    plannedGroceries, planLoading, planUnavailable, hasPlan,
    addItem, setQuantity, removeItem, toggleChecked, clearCart,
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
