import { isEntityId, isPackageCount, isServingCount } from '@/src/lib/domainValidation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePersonalization } from './PersonalizationContext';
import { usePlanner } from '@/src/context/PlannerContext';
import type { UnmatchedPantryStock } from '@/src/lib/pantryMigration';
import { CART_READ_VERSIONS, CART_STORAGE_KEY, CART_STORAGE_VERSION, getWeekCartEntries, restoreCart, setWeekCartEntry, type CartState } from '@/src/lib/cartStorage';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import type { RecipeSummary } from '@/src/types/navigation';
import {
  isPantryQuantity,
  isPantryUnit,
  rememberPantryItems,
  UNKNOWN_PANTRY_STOCK,
  type PantryStock,
} from '@/src/data/pantryStock';
import { getStoreById, SUPERMARKETS } from '@/src/data/supermarkets';
import { pantryDate, restorePantryDetails, usablePantryStock, type PantryProductDetails } from '@/src/lib/pantryDetails';
import { useStoredUserState } from '@/src/context/useStoredUserState';
import { getProductPack, multiplyPack } from '@/src/lib/retailMath';
import { quantityShortage } from '@/src/lib/measurementUnits';
import { projectLegacyPantryLots } from '@/src/lib/pantryLots';
import { calculateGroceries, type DatedPantry } from '@/src/lib/groceryRequirements';
import { getResolvedMenuSelections, resolveMenuEntries } from '@/src/lib/mealPlan';
import { createGroceryQuote, withMenuConflicts, type BudgetBasket, type MenuBudgetQuote } from '@/src/lib/menuBudget';
import { estimateMenuIngredientCost, getRecipePriceIndex } from '@/src/lib/recipeServingCost';
import { estimateIngredientShortage } from '@/src/lib/shoppingBudget';
import {
  compareShoppingBaskets, getBasketNeeds, getCheckedOfferId, getPurchaseBasis, isBasketLineChecked, priceShoppingBasket, sumShoppingPrices,
  type CartEntry, type CustomShoppingItem, type ShoppingListItemDetail,
} from '@/src/lib/shoppingBasket';
import type { SupermarketId, SupermarketInfo } from '@/src/types/supermarket';
import { getCookedMenuBatches, inventoryAmount, isInventoryQuantity, newInventoryId, pantryItemIds, previewConsumption, reverseConsumption,
  type CookedDish, type CookingDraft, type IngredientUse, type PurchaseCandidate, type PurchaseTransfer, type StockDeduction,
} from '@/src/lib/inventoryTransactions';
import { getPurchasedItems, getUnpricedPurchaseRows, transferPurchases } from '@/src/lib/purchaseTransfers';

export type { ShoppingListItemDetail } from '@/src/lib/shoppingBasket';

interface CartContextValue {
  selectedStoreId: SupermarketId | null;
  setSelectedStoreId: (storeId: SupermarketId) => void;
  selectedStore: SupermarketInfo | null;
  pantryStock: Record<string, PantryStock>;
  unmatchedPantryStock: UnmatchedPantryStock[];
  recentPantryIds: string[];
  pantryAddCounts: Readonly<Record<string, number>>;
  pantryDay: string;
  planningPantryStock: Readonly<Record<string, PantryStock>>;
  datedPlanningPantry?: DatedPantry;
  addPantryItems: (items: Readonly<Record<string, PantryStock>>) => Promise<number>;
  pantryDetails: Record<string, PantryProductDetails>;
  setPantryDetails: (id: string, details: PantryProductDetails | null) => Promise<void>;
  setPantryStock: (id: string, stock: PantryStock | null) => Promise<void>;
  clearPantry: () => Promise<boolean>;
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
  budgetBasket: BudgetBasket;
  shoppingFinance: { cooking: ReturnType<typeof estimateMenuIngredientCost>; shortage: ReturnType<typeof estimateIngredientShortage>; quote: MenuBudgetQuote };
  plannedGroceries: ReturnType<typeof calculateGroceries>;
  plannedSubstitutes: ReadonlyMap<string, ReadonlyMap<string, { uk: string; en: string }>>;
  planLoading: boolean;
  planUnavailable: boolean;
  menuConflictCount: number;
  addItem: (productId: string) => void;
  addRecipePurchases: (recipe: RecipeSummary, servings: number, storeId: SupermarketId,
    preview: readonly { id: string; quantity: number }[]) => Promise<boolean>;
  setQuantity: (productId: string, qty: number) => void;
  removeItem: (productId: string) => void;
  toggleChecked: (productId: string) => void;
  unpricedPurchaseRows: ReturnType<typeof getUnpricedPurchaseRows>;
  toggleUnpricedPurchase: (id: string) => void;
  clearCart: () => void;
  resetShoppingSetup: (resetPantry: boolean) => void;
  cookingHistory: CookedDish[];
  preparedMenuBatches: ReadonlyMap<string, CookedDish>;
  recordCooking: (draft: CookingDraft, ingredients: IngredientUse[], expected: StockDeduction[]) => Promise<CookedDish | null>;
  undoCookingDeduction: (id: string) => Promise<boolean>;
  saveCookingFeedback: (id: string, rating: number | null, note: string) => Promise<void>;
  purchasedItems: PurchaseCandidate[];
  transferPurchasedItems: (transfers: PurchaseTransfer[]) => Promise<boolean>;
}

const CartContext = createContext<CartContextValue | null>(null);
const NO_PLANNING_STOCK: Readonly<Record<string, PantryStock>> = Object.freeze({});
const schema = {
  key: CART_STORAGE_KEY, version: CART_STORAGE_VERSION, versions: CART_READ_VERSIONS, restore: restoreCart,
};

function datedPantry(
  stock: Readonly<Record<string, PantryStock>>, details: Readonly<Record<string, PantryProductDetails>>, today: string, week: string,
): DatedPantry | undefined {
  if (!Object.values(details).some(({ ingredientId, expiresOn }) => ingredientId && expiresOn && Object.hasOwn(stock, ingredientId))) return;
  return { today, week, lots: projectLegacyPantryLots(stock, details).filter(({ ingredientId, expiresOn }) => ingredientId && expiresOn) };
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { shopping } = usePersonalization();
  const { menuEntries, menuWeek, legacyMenuWeek, recipeRestrictions, usePantryForPlan, readPlan } = usePlanner();
  const [state, setState] = useStoredUserState(schema);
  const [catalog, setCatalog] = useState<PlannerRecipe[] | null>(null);
  const [planUnavailable, setPlanUnavailable] = useState(false);
  const { pantryStock, pantryDetails, unmatchedPantryStock, recentPantryIds, pantryAddCounts, customItems, cookingHistory } = state;
  const entries = useMemo(() => getWeekCartEntries(state, menuWeek, legacyMenuWeek), [state, menuWeek, legacyMenuWeek]);
  const preparedMenuBatches = useMemo(() => getCookedMenuBatches(cookingHistory, menuWeek, legacyMenuWeek),
    [cookingHistory, menuWeek, legacyMenuWeek]);
  const [pantryDay, setPantryDay] = useState(() => pantryDate());
  useEffect(() => {
    const update = () => setPantryDay(pantryDate());
    const timer = window.setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, []);
  const planningPantryStock = useMemo(() => usePantryForPlan ? usablePantryStock(pantryStock, pantryDetails, pantryDay) : NO_PLANNING_STOCK,
    [usePantryForPlan, pantryStock, pantryDetails, pantryDay]);
  const datedPlanningPantry = useMemo(() => usePantryForPlan ? datedPantry(pantryStock, pantryDetails, pantryDay, menuWeek) : undefined,
    [usePantryForPlan, pantryStock, pantryDetails, pantryDay, menuWeek]);
  const selectedStoreId = state.selectedStoreId ?? shopping.store ?? shopping.priorities[0] ?? null;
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
  const menuRows = useMemo(() => catalog ? resolveMenuEntries(menuEntries, recipesById, recipeRestrictions, undefined, preparedMenuBatches) : [],
    [menuEntries, catalog, recipesById, recipeRestrictions, preparedMenuBatches]);
  const plan = useMemo(() => getResolvedMenuSelections(menuRows, undefined, preparedMenuBatches), [menuRows, preparedMenuBatches]);
  const menuConflictCount = menuRows.filter(({ conflict }) => conflict).length;

  const getLatestGroceries = useCallback((current: CartState) => {
    const saved = readPlan();
    if (!saved || saved.menuWeek !== menuWeek || (saved.menuEntries.length > 0 && !catalog)) return null;
    const prepared = getCookedMenuBatches(current.cookingHistory, saved.menuWeek, saved.legacyMenuWeek);
    const rows = resolveMenuEntries(saved.menuEntries, recipesById, saved.recipeRestrictions, undefined, prepared);
    const selections = getResolvedMenuSelections(rows, undefined, prepared);
    const today = pantryDate();
    const pantry = saved.usePantryForPlan ? usablePantryStock(current.pantryStock, current.pantryDetails, today) : NO_PLANNING_STOCK;
    const dates = saved.usePantryForPlan ? datedPantry(current.pantryStock, current.pantryDetails, today, saved.menuWeek) : undefined;
    const store = getStoreById(current.selectedStoreId ?? shopping.store ?? shopping.priorities[0] ?? null);
    return { groceries: calculateGroceries(selections, pantry, store, dates), pantry, store, usePantry: saved.usePantryForPlan,
      entries: getWeekCartEntries(current, saved.menuWeek, saved.legacyMenuWeek) };
  }, [readPlan, catalog, recipesById, menuWeek, shopping]);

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
    calculateGroceries(plan, planningPantryStock, selectedStore, datedPlanningPantry),
  [plan, planningPantryStock, selectedStore, datedPlanningPantry]);
  const basketNeeds = useMemo(() => getBasketNeeds(plannedGroceries.needs, entries, planningPantryStock),
    [plannedGroceries.needs, entries, planningPantryStock]);
  const storeComparison = useMemo(() => compareShoppingBaskets(SUPERMARKETS, basketNeeds, entries), [basketNeeds, entries]);
  const activeProjection = useMemo(() => selectedStore ? priceShoppingBasket(selectedStore, basketNeeds, entries) : null,
    [selectedStore, basketNeeds, entries]);
  const cartItems = useMemo(() => [...(activeProjection?.priced.values() ?? [])], [activeProjection]);
  const unpricedPurchaseRows = useMemo(() => selectedStore
    ? getUnpricedPurchaseRows(activeProjection?.missing ?? [], state.unpricedPurchaseChecks, menuWeek, selectedStore.id) : [],
  [activeProjection, state.unpricedPurchaseChecks, menuWeek, selectedStore]);
  const purchasedItems = useMemo(() => getPurchasedItems(cartItems, entries, customItems, unpricedPurchaseRows),
    [cartItems, entries, customItems, unpricedPurchaseRows]);
  const missingBasketLabels = useMemo(() => (activeProjection?.missing ?? []).filter(({ need }) => !need)
    .map(({ pantryId }) => {
      const item = HOME_PANTRY_ITEMS.find(({ id }) => id === pantryId);
      return { uk: item?.label ?? pantryId, en: item?.labelEn ?? item?.label ?? pantryId };
    }), [activeProjection]);
  const budgetBasket = useMemo<BudgetBasket>(() => ({ entries, customCount: customItems.length }), [entries, customItems.length]);
  const shoppingFinance = useMemo(() => {
    const store = selectedStore ?? SUPERMARKETS[0];
    const cooking = estimateMenuIngredientCost(getResolvedMenuSelections(menuRows), getRecipePriceIndex(store));
    return { cooking, shortage: estimateIngredientShortage(plannedGroceries.needs, store, planningPantryStock, entries),
      quote: withMenuConflicts(createGroceryQuote(planningPantryStock, store, budgetBasket)(plannedGroceries), menuConflictCount) };
  }, [selectedStore, menuRows, plannedGroceries, planningPantryStock, entries, budgetBasket, menuConflictCount]);

  const setSelectedStoreId = useCallback((newStoreId: SupermarketId) => {
    setState((prev) => prev.selectedStoreId === newStoreId ? prev : { ...prev, selectedStoreId: newStoreId });
  }, [setState]);

  const clearPantry = useCallback(async () => {
    const saved = await setState((prev) => ({ ...prev, pantryStock: {}, pantryDetails: {}, unmatchedPantryStock: [] }));
    return Object.keys(saved.pantryStock).length === 0 && Object.keys(saved.pantryDetails).length === 0 && saved.unmatchedPantryStock.length === 0;
  }, [setState]);

  const addPantryItems = useCallback<CartContextValue['addPantryItems']>(async (items) => {
    let added: string[] = [];
    const result = await setState((prev) => {
      added = Object.keys(items).filter((id) => pantryItemIds.has(id) && !Object.hasOwn(prev.pantryStock, id));
      if (!added.length) return prev;
      const pantryStock = { ...prev.pantryStock };
      const pantryAddCounts = { ...prev.pantryAddCounts };
      const pantryDetails = { ...prev.pantryDetails };
      for (const id of added) {
        delete pantryDetails[id];
        const { quantity, unit } = items[id];
        pantryStock[id] = isPantryUnit(unit) && isPantryQuantity(quantity, unit) ? { quantity, unit } : UNKNOWN_PANTRY_STOCK;
        pantryAddCounts[id] = Math.min(Number.MAX_SAFE_INTEGER, (pantryAddCounts[id] ?? 0) + 1);
      }
      return { ...prev, pantryStock, pantryDetails, pantryAddCounts, recentPantryIds: rememberPantryItems(prev.recentPantryIds, added) };
    });
    return added.filter((id) => Object.hasOwn(result.pantryStock, id)).length;
  }, [setState]);

  const setPantryStock = useCallback(async (id: string, stock: PantryStock | null) => {
    if (!pantryItemIds.has(id) || (stock && (stock.quantity === null ? stock.unit !== null
      : !isPantryUnit(stock.unit) || !isPantryQuantity(stock.quantity, stock.unit)))) return;
    await setState((prev) => {
      const pantryStock = { ...prev.pantryStock };
      if (stock === null) {
        delete pantryStock[id];
        const pantryDetails = { ...prev.pantryDetails };
        delete pantryDetails[id];
        return { ...prev, pantryStock, pantryDetails };
      } else {
        pantryStock[id] = stock;
      }
      return { ...prev, pantryStock };
    });
  }, [setState]);

  const setPantryDetails = useCallback<CartContextValue['setPantryDetails']>(async (id, details) => {
    if (!isEntityId(id) || (details?.ingredientId && id !== details.ingredientId)) return;
    const restored = details && restorePantryDetails({ [id]: details })[id];
    if (details && !restored) return;
    await setState((previous) => {
      if (restored?.ingredientId && !Object.hasOwn(previous.pantryStock, id)) return previous;
      const pantryDetails = { ...previous.pantryDetails };
      if (restored) pantryDetails[id] = restored;
      else delete pantryDetails[id];
      return { ...previous, pantryDetails };
    });
  }, [setState]);

  const updateProductQuantity = useCallback((prev: CartState, productId: string, update: (quantity: number) => number) => {
      const projection = getLatestGroceries(prev);
      if (!projection?.store) return prev;
      const { groceries, pantry, store, entries } = projection;
      const product = store.products.find(({ id }) => id === productId);
      if (!product) return prev;
      const id = product.pantryMatchId;
      const planned = groceries.purchases.find(({ need }) => need.pantryId === id);
      const latest = getBasketNeeds(groceries.needs.filter(({ pantryId }) => pantryId === id),
        entries[id] ? { [id]: entries[id] } : {}, pantry);
      const row = [...priceShoppingBasket(store, latest, entries).priced.values()][0];
      const quantity = update(row ? row.quantity : 0);
      if (!isPackageCount(quantity)) return prev;

      const pack = getProductPack(product);
      const amount = quantity > 0 && pack ? multiplyPack(pack, quantity) : undefined;
      const entry = planned ? { quantity, amount, basis: getPurchaseBasis(planned.need) }
        : quantity > 0 ? { quantity, amount } : undefined;
      return setWeekCartEntry(prev, menuWeek, legacyMenuWeek, id, entry,
        Boolean(planned || prev.weeklyEntries[menuWeek]?.[id]));
  }, [getLatestGroceries, menuWeek, legacyMenuWeek]);

  const changeQuantity = useCallback((id: string, update: (quantity: number) => number) =>
    setState((prev) => updateProductQuantity(prev, id, update)), [setState, updateProductQuantity]);

  const addRecipePurchases = useCallback<CartContextValue['addRecipePurchases']>(async (recipe, servings, storeId, preview) => {
    if (!isServingCount(servings) || !preview.length) return false;
    let applied: CartState | undefined;
    const result = await setState((previous) => {
      const projection = getLatestGroceries(previous);
      if (projection?.store?.id !== storeId) return previous;
      const pantry = usablePantryStock(previous.pantryStock, previous.pantryDetails, pantryDate());
      const actual = calculateGroceries([{ recipe, servings }], pantry, projection.store).purchases
        .map(({ product, quantity }) => ({ id: product.id, quantity }));
      if (JSON.stringify(actual) !== JSON.stringify(preview)) return previous;
      let next = previous;
      for (const { id, quantity } of actual) {
        const updated = updateProductQuantity(next, id, (current) => current + quantity);
        if (next === updated) return previous;
        next = updated;
      }
      applied = next;
      return next;
    });
    return result === applied;
  }, [getLatestGroceries, setState, updateProductQuantity]);

  const addItem = useCallback((id: string) => changeQuantity(id, (quantity) => quantity + 1), [changeQuantity]);
  const setQuantity = useCallback((id: string, qty: number) => changeQuantity(id, () => qty), [changeQuantity]);
  const removeItem = useCallback((id: string) => setQuantity(id, 0), [setQuantity]);

  const toggleChecked = useCallback((productId: string) => {
    const checkedId = newInventoryId();
    setState((prev) => {
      const projection = getLatestGroceries(prev);
      if (!projection?.store) return prev;
      const { groceries, pantry, store, entries } = projection;
      const product = store.products.find(({ id }) => id === productId);
      if (!product) return prev;
      const id = product.pantryMatchId;
      const entry = entries[id];
      const needs = getBasketNeeds(groceries.needs.filter(({ pantryId }) => pantryId === id), entry ? { [id]: entry } : {}, pantry);
      const row = [...priceShoppingBasket(store, needs, entries).priced.values()].find(({ product }) => product.id === productId);
      const quantity = row?.quantity ?? 0;
      if (quantity <= 0) return prev;

      const checked = isBasketLineChecked(entry, store.id, product, quantity);
      const next = { ...entry, checkedQuantity: checked ? undefined : quantity, checkedUnit: product.unit, checkedId: checked ? undefined : checkedId,
        checkedOfferId: checked ? undefined : getCheckedOfferId(store.id, product) };
      return setWeekCartEntry(prev, menuWeek, legacyMenuWeek, id, next, Boolean(row?.planned || prev.weeklyEntries[menuWeek]?.[id]));
    });
  }, [getLatestGroceries, setState, menuWeek, legacyMenuWeek]);

  const toggleUnpricedPurchase = useCallback((id: string) => {
    const token = newInventoryId();
    setState((prev) => {
      const projection = getLatestGroceries(prev);
      if (!projection?.store) return prev;
      const { store, groceries, entries, pantry } = projection;
      const { missing } = priceShoppingBasket(store, getBasketNeeds(groceries.needs, entries, pantry), entries);
      const row = getUnpricedPurchaseRows(missing, prev.unpricedPurchaseChecks, menuWeek, store.id).find((item) => item.id === id);
      if (!row) return prev;
      const unpricedPurchaseChecks = { ...prev.unpricedPurchaseChecks };
      if (row.token) delete unpricedPurchaseChecks[id];
      else unpricedPurchaseChecks[id] = token;
      return { ...prev, unpricedPurchaseChecks };
    });
  }, [getLatestGroceries, menuWeek, setState]);

  const clearCart = useCallback(() => {
    setState((prev) => {
      const projection = getLatestGroceries(prev);
      if (!projection) return prev;
      const { purchases } = projection.groceries;
      const entries = Object.fromEntries(purchases.map(({ need }) =>
        [need.pantryId, { quantity: 0, basis: getPurchaseBasis(need) }]));
      const unpricedPurchaseChecks = Object.fromEntries(Object.entries(prev.unpricedPurchaseChecks)
        .filter(([id]) => !id.startsWith(`${menuWeek}/`)));
      if (menuWeek === legacyMenuWeek) return { ...prev, entries, customItems: [], unpricedPurchaseChecks };
      const legacy = Object.fromEntries(Object.entries(prev.entries).filter(([, entry]) => entry.basis || !entry.quantity));
      return { ...prev, entries: legacy, weeklyEntries: { ...prev.weeklyEntries, [menuWeek]: entries }, customItems: [], unpricedPurchaseChecks };
    });
  }, [getLatestGroceries, setState, menuWeek, legacyMenuWeek]);

  const resetShoppingSetup = useCallback((resetPantry: boolean) => {
    setState((previous) => ({
      ...restoreCart(resetPantry ? {} : { pantryStock: previous.pantryStock, pantryDetails: previous.pantryDetails, unmatchedPantryStock: previous.unmatchedPantryStock, recentPantryIds: previous.recentPantryIds, pantryAddCounts: previous.pantryAddCounts }),
      cookingHistory: previous.cookingHistory,
    }));
  }, [setState]);

  const addCustomItem = useCallback<CartContextValue['addCustomItem']>((item) => {
    const name = item.name.trim();
    if (!name || !isPackageCount(item.quantity, 1)) return;
    const id = globalThis.crypto?.randomUUID?.() ?? `custom-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setState((prev) => ({ ...prev, customItems: [...prev.customItems, { ...item, name, id, checked: false }] }));
  }, [setState]);
  const updateCustomItem = useCallback<CartContextValue['updateCustomItem']>((id, update) => {
    if (update.quantity !== undefined && !isPackageCount(update.quantity, 1)) return;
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
    if (!isEntityId(draft.recipeId) || !isServingCount(draft.servings) ||
        ingredients.some(({ amount }) => amount && !isInventoryQuantity(amount.value, amount.unit))) return null;
    const findBatch = (current: CartState) => draft.menuEntryId && draft.menuWeek
      ? getCookedMenuBatches(current.cookingHistory, draft.menuWeek, legacyMenuWeek).get(draft.menuEntryId) : undefined;
    const next = await setState((prev) => {
      if (prev.cookingHistory.some(({ id }) => id === draft.id)) return prev;
      if (draft.menuEntryId || draft.menuWeek) {
        const saved = readPlan();
        if (!draft.menuEntryId || draft.menuWeek !== saved?.menuWeek || findBatch(prev) ||
          !saved?.menuEntries.some(({ id, recipeId, leftoverOf }) => id === draft.menuEntryId && recipeId === draft.recipeId && !leftoverOf)) return prev;
      }
      const { deductions, pantryStock } = previewConsumption(prev.pantryStock, ingredients, { details: prev.pantryDetails, today: pantryDate() });
      if (JSON.stringify(deductions) !== JSON.stringify(expected)) return prev;
      const record: CookedDish = { ...draft, deductions, reversed: false };
      return { ...prev, pantryStock, cookingHistory: [record, ...prev.cookingHistory] };
    }, false, 'cook');
    return next.cookingHistory.find(({ id }) => id === draft.id) ?? findBatch(next) ?? null;
  }, [setState, readPlan, legacyMenuWeek]);

  const undoCookingDeduction = useCallback<CartContextValue['undoCookingDeduction']>(async (id) => {
    const next = await setState((prev) => {
      const dish = prev.cookingHistory.find((item) => item.id === id);
      if (!dish || dish.reversed || !dish.deductions.length) return prev;
      const pantryStock = reverseConsumption(prev.pantryStock, dish.deductions);
      if (!pantryStock) return prev;
      return { ...prev, pantryStock, cookingHistory: prev.cookingHistory.map((item) => item.id === id ? { ...item, reversed: true } : item) };
    }, false, 'undo-cook');
    return next.cookingHistory.some((dish) => dish.id === id && dish.reversed);
  }, [setState]);

  const saveCookingFeedback = useCallback<CartContextValue['saveCookingFeedback']>(async (id, rating, note) => {
    if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) return;
    await setState((prev) => ({
      ...prev, cookingHistory: prev.cookingHistory.map((item) => item.id === id ? { ...item, rating, note: note.trim() } : item),
    }));
  }, [setState]);

  const transferPurchasedItems = useCallback<CartContextValue['transferPurchasedItems']>(async (transfers) => {
    let expected: CartState | undefined;
    const saved = await setState((prev) => {
      const projection = getLatestGroceries(prev);
      if (!projection) return prev;
      const { groceries, pantry, store, usePantry, entries } = projection;
      const needs = getBasketNeeds(groceries.needs, entries, pantry);
      const basket = store ? priceShoppingBasket(store, needs, entries) : null;
      const rows = [...(basket?.priced.values() ?? [])];
      const unpriced = store && basket ? getUnpricedPurchaseRows(basket.missing, prev.unpricedPurchaseChecks, menuWeek, store.id) : [];
      const latest = getPurchasedItems(rows, entries, prev.customItems, unpriced);
      const result = transferPurchases(prev.pantryStock, entries, prev.customItems, latest, transfers);
      if (!result) return prev;
      const fulfilled = new Set<string>();
      if (!usePantry) {
        const planned = new Map(rows.flatMap(({ product, planned }) => planned ? [[product.pantryMatchId, planned.need] as const] : []));
        const unpricedById = new Map(unpriced.map(({ id, need }) => [id, need]));
        for (const { source, id, pantryId, amount } of transfers) {
          const need = source === 'store' ? planned.get(id) : source === 'unpriced' ? unpricedById.get(id) : undefined;
          const acquired = inventoryAmount(amount);
          // Skipping pantry stock still lets a confirmed purchase cover its own measured requirement.
          if (!need?.shortage || !acquired || need.shortage.unit !== acquired.unit ||
              quantityShortage(need.shortage.value, acquired.value) > 0 || result.entries[pantryId]?.quantity) continue;
          fulfilled.add(pantryId);
          result.entries[pantryId] = { quantity: 0, basis: getPurchaseBasis(need), fulfilled: true };
        }
      }
      const { entries: transferred, ...changes } = result;
      const unpricedPurchaseChecks = { ...prev.unpricedPurchaseChecks };
      const pantryDetails = { ...prev.pantryDetails };
      for (const { pantryId } of transfers) if (!Object.hasOwn(prev.pantryStock, pantryId)) delete pantryDetails[pantryId];
      expected = { ...prev, ...changes, pantryDetails, unpricedPurchaseChecks,
        recentPantryIds: rememberPantryItems(prev.recentPantryIds, transfers.map(({ pantryId }) => pantryId)) };
      for (const { id, source, pantryId } of transfers) {
        if (source === 'store') {
          expected = setWeekCartEntry(expected, menuWeek, legacyMenuWeek, id, transferred[id],
            Boolean(transferred[id]?.basis || prev.weeklyEntries[menuWeek]?.[id]));
        }
        if (source === 'unpriced') {
          delete unpricedPurchaseChecks[id];
          if (fulfilled.has(pantryId)) expected = setWeekCartEntry(expected, menuWeek, legacyMenuWeek, pantryId, transferred[pantryId], true);
        }
      }
      return expected;
    }, false, 'purchase');
    return saved === expected;
  }, [getLatestGroceries, setState, menuWeek, legacyMenuWeek]);

  const totalItemsCount = [...cartItems, ...customItems].reduce((sum, item) => sum + item.quantity, 0);
  const subtotalUah = sumShoppingPrices(cartItems);
  const basketMissing = activeProjection?.missing.length ?? 0;
  const value = useMemo<CartContextValue>(() => ({
    selectedStoreId, setSelectedStoreId, selectedStore, pantryStock, pantryDay, pantryDetails, setPantryDetails, planningPantryStock, datedPlanningPantry, unmatchedPantryStock, recentPantryIds, pantryAddCounts, addPantryItems,
    setPantryStock, clearPantry, cartItems, totalItemsCount, subtotalUah, budgetBasket, shoppingFinance, unpricedPurchaseRows, toggleUnpricedPurchase,
    plannedGroceries, plannedSubstitutes, planLoading, menuConflictCount, planUnavailable: hasPlan && planUnavailable,
    addItem, addRecipePurchases, setQuantity, removeItem, toggleChecked, clearCart, resetShoppingSetup, customItems, addCustomItem, updateCustomItem, removeCustomItem,
    storeComparison, basketMissing, missingBasketLabels,
    cookingHistory, preparedMenuBatches, recordCooking, undoCookingDeduction, saveCookingFeedback, purchasedItems, transferPurchasedItems,
  }), [
    selectedStoreId, setSelectedStoreId, selectedStore, pantryStock, pantryDay, pantryDetails, setPantryDetails, planningPantryStock, datedPlanningPantry, unmatchedPantryStock, recentPantryIds, pantryAddCounts, addPantryItems,
    setPantryStock, clearPantry, cartItems, totalItemsCount, subtotalUah, budgetBasket, shoppingFinance, unpricedPurchaseRows, toggleUnpricedPurchase,
    plannedGroceries, plannedSubstitutes, planLoading, planUnavailable, hasPlan, menuConflictCount,
    addItem, addRecipePurchases, setQuantity, removeItem, toggleChecked, clearCart, resetShoppingSetup, customItems, addCustomItem, updateCustomItem, removeCustomItem,
    storeComparison, basketMissing, missingBasketLabels,
    cookingHistory, preparedMenuBatches, recordCooking, undoCookingDeduction, saveCookingFeedback, purchasedItems, transferPurchasedItems,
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
