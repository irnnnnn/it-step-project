import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import {
  isPantryQuantity,
  isPantryUnit,
  UNKNOWN_PANTRY_STOCK,
  type PantryStock,
} from '@/src/data/pantryStock';
import { getStoreById, getStoreProductByPantryId, SUPERMARKETS } from '@/src/data/supermarkets';
import { asRecord, readIds, readInteger, readStoredState, writeStoredState } from '@/src/lib/localStorage';
import type {
  SupermarketId,
  SupermarketInfo,
  SupermarketProduct,
} from '@/src/types/supermarket';

export interface ShoppingListItemDetail {
  product: SupermarketProduct;
  quantity: number;
  lineTotalUah: number;
  checked: boolean;
}

interface CartState {
  selectedStoreId: SupermarketId | null;
  pantryStock: Record<string, PantryStock>;
  quantities: Record<string, number>;
  checkedIds: Record<string, boolean>;
}

interface CartContextValue extends CartState {
  setSelectedStoreId: (storeId: SupermarketId) => void;
  selectedStore: SupermarketInfo | null;
  pantryIds: string[];
  setPantryStock: (id: string, stock: PantryStock | null) => void;
  togglePantryId: (id: string) => void;
  setPantryIds: React.Dispatch<React.SetStateAction<string[]>>;
  cartItems: ShoppingListItemDetail[];
  totalItemsCount: number;
  subtotalUah: number;
  addItem: (productId: string) => void;
  setQuantity: (productId: string, qty: number) => void;
  removeItem: (productId: string) => void;
  setBulkItems: (productIds: string[]) => void;
  toggleChecked: (productId: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);
const CART_STORAGE_KEY = 'smakota-cart';
const CART_STORAGE_VERSION = 2;
const MAX_QUANTITY = 25;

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
  const saved = readStoredState(CART_STORAGE_KEY, [1, CART_STORAGE_VERSION]);
  const store = SUPERMARKETS.find(({ id }) => id === saved.selectedStoreId);
  const savedItems = asRecord(saved.items);
  const quantities: CartState['quantities'] = {};
  const checkedIds: CartState['checkedIds'] = {};

  for (const product of store?.products ?? []) {
    const item = asRecord(savedItems[product.pantryMatchId]);
    const quantity = readInteger(item.quantity, 1, MAX_QUANTITY);
    if (quantity === undefined) continue;

    quantities[product.id] = quantity;
    if (item.checked === true) checkedIds[product.id] = true;
  }

  return {
    selectedStoreId: store?.id ?? null,
    pantryStock: restorePantryStock(saved),
    quantities,
    checkedIds,
  };
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState(restoreCart);
  const { selectedStoreId, pantryStock, quantities, checkedIds } = state;
  const pantryIds = useMemo(() => Object.keys(pantryStock), [pantryStock]);
  const selectedStore = getStoreById(selectedStoreId);

  useEffect(() => {
    // Pantry IDs identify the same ingredient even when a store's product IDs change.
    const items: Record<string, { quantity: number; checked: boolean }> = {};
    for (const product of selectedStore?.products ?? []) {
      const quantity = quantities[product.id];
      if (quantity > 0) {
        items[product.pantryMatchId] = { quantity, checked: checkedIds[product.id] === true };
      }
    }
    writeStoredState(CART_STORAGE_KEY, { selectedStoreId, pantryStock, items }, CART_STORAGE_VERSION);
  }, [selectedStore, selectedStoreId, pantryStock, quantities, checkedIds]);

  const setSelectedStoreId = useCallback((newStoreId: SupermarketId) => {
    setState((prev) => {
      if (prev.selectedStoreId === newStoreId) return prev;

      const oldStore = getStoreById(prev.selectedStoreId);
      const newStore = getStoreById(newStoreId);
      if (!oldStore || !newStore) return { ...prev, selectedStoreId: newStoreId };

      const quantities: CartState['quantities'] = {};
      const checkedIds: CartState['checkedIds'] = {};
      for (const oldProduct of oldStore.products) {
        const quantity = prev.quantities[oldProduct.id];
        if (!quantity) continue;

        const newProduct = getStoreProductByPantryId(newStore, oldProduct.pantryMatchId);
        if (!newProduct) continue;

        quantities[newProduct.id] = quantity;
        if (prev.checkedIds[oldProduct.id]) checkedIds[newProduct.id] = true;
      }
      return { ...prev, selectedStoreId: newStoreId, quantities, checkedIds };
    });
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

  const addItem = useCallback((productId: string) => {
    setState((prev) => ({
      ...prev,
      quantities: {
        ...prev.quantities,
        [productId]: Math.min(MAX_QUANTITY, (prev.quantities[productId] ?? 0) + 1),
      },
    }));
  }, []);

  const removeItem = useCallback((productId: string) => {
    setState((prev) => {
      const quantities = { ...prev.quantities };
      const checkedIds = { ...prev.checkedIds };
      delete quantities[productId];
      delete checkedIds[productId];
      return { ...prev, quantities, checkedIds };
    });
  }, []);

  const setQuantity = useCallback((productId: string, qty: number) => {
    if (qty <= 0) {
      removeItem(productId);
      return;
    }

    setState((prev) => ({
      ...prev,
      quantities: { ...prev.quantities, [productId]: Math.min(MAX_QUANTITY, qty) },
    }));
  }, [removeItem]);

  const setBulkItems = useCallback((productIds: string[]) => {
    const quantities = Object.fromEntries(productIds.map((id) => [id, 1]));
    setState((prev) => ({ ...prev, quantities, checkedIds: {} }));
  }, []);

  const toggleChecked = useCallback((productId: string) => {
    setState((prev) => ({
      ...prev,
      checkedIds: { ...prev.checkedIds, [productId]: !prev.checkedIds[productId] },
    }));
  }, []);

  const clearCart = useCallback(() => {
    setState((prev) => ({ ...prev, quantities: {}, checkedIds: {} }));
  }, []);

  const cartItems = useMemo<ShoppingListItemDetail[]>(() => {
    if (!selectedStore) return [];
    return selectedStore.products
      .filter((product) => (quantities[product.id] ?? 0) > 0)
      .map((product) => {
        const quantity = quantities[product.id];
        return {
          product,
          quantity,
          lineTotalUah: Math.round(product.priceUah * quantity * 100) / 100,
          checked: Boolean(checkedIds[product.id]),
        };
      });
  }, [selectedStore, quantities, checkedIds]);

  const totalItemsCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const subtotalUah = useMemo(
    () =>
      Math.round(
        cartItems.reduce((sum, item) => sum + item.lineTotalUah, 0) * 100
      ) / 100,
    [cartItems]
  );

  const value = useMemo<CartContextValue>(
    () => ({
      selectedStoreId,
      setSelectedStoreId,
      selectedStore,
      pantryIds,
      pantryStock,
      setPantryStock,
      togglePantryId,
      setPantryIds,
      quantities,
      checkedIds,
      cartItems,
      totalItemsCount,
      subtotalUah,
      addItem,
      setQuantity,
      removeItem,
      setBulkItems,
      toggleChecked,
      clearCart,
    }),
    [
      selectedStoreId,
      setSelectedStoreId,
      selectedStore,
      pantryIds,
      pantryStock,
      setPantryStock,
      togglePantryId,
      setPantryIds,
      quantities,
      checkedIds,
      cartItems,
      totalItemsCount,
      subtotalUah,
      addItem,
      setQuantity,
      removeItem,
      setBulkItems,
      toggleChecked,
      clearCart,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within CartProvider');
  }
  return ctx;
}
