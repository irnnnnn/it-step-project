import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { SUPERMARKETS } from '@/src/data/supermarkets';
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

interface CartContextValue {
  selectedStoreId: SupermarketId | null;
  setSelectedStoreId: (storeId: SupermarketId) => void;
  selectedStore: SupermarketInfo | null;
  pantryIds: string[];
  togglePantryId: (id: string) => void;
  setPantryIds: React.Dispatch<React.SetStateAction<string[]>>;
  quantities: Record<string, number>;
  checkedIds: Record<string, boolean>;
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

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [selectedStoreId, setSelectedStoreIdState] =
    useState<SupermarketId | null>(null);
  const [pantryIds, setPantryIds] = useState<string[]>(['onion', 'oil']);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});

  const selectedStore = useMemo(
    () => SUPERMARKETS.find((store) => store.id === selectedStoreId) ?? null,
    [selectedStoreId]
  );

  // Remap product IDs when switching supermarkets so the shopping list stays intact with updated prices!
  const setSelectedStoreId = useCallback(
    (newStoreId: SupermarketId) => {
      if (selectedStoreId === newStoreId) return;

      const oldStore =
        SUPERMARKETS.find((s) => s.id === selectedStoreId) ?? null;
      const nextStore =
        SUPERMARKETS.find((s) => s.id === newStoreId) ?? null;

      if (oldStore && nextStore && Object.keys(quantities).length > 0) {
        const remappedQuantities: Record<string, number> = {};
        const remappedChecked: Record<string, boolean> = {};

        Object.entries(quantities).forEach(([oldProductId, qty]) => {
          const oldProd = oldStore.products.find((p) => p.id === oldProductId);
          if (!oldProd) return;
          const matchingNewProd = nextStore.products.find(
            (p) => p.pantryMatchId === oldProd.pantryMatchId
          );
          if (matchingNewProd) {
            remappedQuantities[matchingNewProd.id] = qty;
            if (checkedIds[oldProductId]) {
              remappedChecked[matchingNewProd.id] = true;
            }
          }
        });

        setQuantities(remappedQuantities);
        setCheckedIds(remappedChecked);
      }

      setSelectedStoreIdState(newStoreId);
    },
    [selectedStoreId, quantities, checkedIds]
  );

  const togglePantryId = useCallback((id: string) => {
    setPantryIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const addItem = useCallback((productId: string) => {
    setQuantities((prev) => ({
      ...prev,
      [productId]: Math.min(25, (prev[productId] ?? 0) + 1),
    }));
  }, []);

  const setQuantity = useCallback((productId: string, qty: number) => {
    setQuantities((prev) => {
      if (qty <= 0) {
        const next = { ...prev };
        delete next[productId];
        return next;
      }
      return { ...prev, [productId]: Math.min(25, qty) };
    });
  }, []);

  const removeItem = useCallback((productId: string) => {
    setQuantities((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
    setCheckedIds((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  }, []);

  const setBulkItems = useCallback((productIds: string[]) => {
    const next: Record<string, number> = {};
    productIds.forEach((id) => {
      next[id] = 1;
    });
    setQuantities(next);
    setCheckedIds({});
  }, []);

  const toggleChecked = useCallback((productId: string) => {
    setCheckedIds((prev) => ({
      ...prev,
      [productId]: !prev[productId],
    }));
  }, []);

  const clearCart = useCallback(() => {
    setQuantities({});
    setCheckedIds({});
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
      togglePantryId,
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
