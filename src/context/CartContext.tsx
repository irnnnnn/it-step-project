import { useCookbook } from '@/src/context/CookbookContext';
import { isEntityId, isPackageCount, isServingCount } from '@/src/lib/domainValidation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePersonalization } from './PersonalizationContext';
import { usePlanner } from '@/src/context/PlannerContext';
import type { UnmatchedPantryStock } from '@/src/lib/pantryMigration';
import { CART_READ_VERSIONS, CART_STORAGE_KEY, CART_STORAGE_VERSION, getWeekCartEntries, legacyLots, restoreCart, setWeekCartEntry, withPantryLots, type CartState } from '@/src/lib/cartStorage';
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
import { groupPantryLots, makePantryLot, projectLegacyPantryLots, projectPantryLotStock, readPantryLot, restorePantryLots, type PantryLot, type PantryLots } from '@/src/lib/pantryLots';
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
import { getCookedMenuBatches, inventoryAmount, isInventoryQuantity, newInventoryId, pantryItemIds, previewConsumption, reverseConsumption, reverseLotConsumption,
  type CookedDish, type CookingDraft, type IngredientUse, type PurchaseCandidate, type PurchaseTransfer, type StockDeduction,
} from '@/src/lib/inventoryTransactions';
import { finishShoppingTrip, getPurchasedItems, getUnpricedPurchaseRows, purchaseRefKey, transferPurchaseLots } from '@/src/lib/purchaseTransfers';
import { lineTotalKopecks, purchaseKey, type ActualPrice, type PriceBasis, type ShoppingTrip } from '@/src/lib/shoppingTrips';
import { PRODUCT_CATEGORY_EN } from '@/src/data/translations';
import {
  addPreparedDish as addDish, createPreparedDish, editPreparedDish as editDish, plannedPreparedMeals, plannerWeeks, preparedDishRef, preparedMenuSources,
  recordPreparedUse, removePreparedDish as removeDish, reversePreparedUse, type CookingLeftover, type PreparedChange, type PreparedDish, type PreparedDishInput,
  type PreparedMenuSource, type PreparedUse, type PreparedUseRequest,
} from '@/src/lib/preparedDishes';

import { UserDataError } from '@/src/lib/firebase/userDataError';
import { sameValue } from '@/src/lib/firebase/syncRecords';
import { stableDigest } from '@/src/lib/firebase/operations';
import { useUserDataScope } from './UserDataScope';

export type { ShoppingListItemDetail } from '@/src/lib/shoppingBasket';

interface CartContextValue {
  selectedStoreId: SupermarketId | null;
  setSelectedStoreId: (storeId: SupermarketId) => void;
  selectedStore: SupermarketInfo | null;
  pantryStock: Record<string, PantryStock>;
  pantryLots: PantryLots | null;
  pantryLotGroups: ReadonlyMap<string, readonly PantryLot[]>;
  usableStock: Readonly<Record<string, PantryStock>>;
  currentPantry: DatedPantry | undefined;
  ensurePantryLots: () => Promise<boolean>;
  savePantryLot: (lot: PantryLot, previous?: PantryLot) => Promise<boolean>;
  removePantryLot: (lot: PantryLot) => Promise<boolean>;
  /** Adds confirmed receipt purchases as new lots in one confirmed operation. Existing lots are never changed. */
  importReceiptLots: (lots: readonly PantryLot[]) => Promise<'saved' | 'duplicate' | 'failed'>;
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
  /** Records cooking once. With a leftover, the kept portions become a prepared dish in the same update. */
  recordCooking: (draft: CookingDraft, ingredients: IngredientUse[], expected: StockDeduction[], leftover?: CookingLeftover) => Promise<CookedDish | null>;
  /** Restores the deducted stock. A prepared dish from that cooking is removed only while none of it has been used. */
  undoCookingDeduction: (id: string) => Promise<boolean>;
  preparedDishes: PreparedDish[];
  preparedUses: PreparedUse[];
  /** This week's prepared dishes as menu sources, keyed by their menu reference. */
  preparedMenuSources: ReadonlyMap<string, PreparedMenuSource>;
  addPreparedDish: (input: Omit<PreparedDishInput, 'cookingId'>) => Promise<PreparedDish | null>;
  editPreparedDish: (id: string, patch: Parameters<typeof editDish>[2]) => Promise<boolean>;
  /** Eats or writes off portions. A menu-linked use must match a planned meal of the open week. */
  consumePreparedDish: (request: PreparedUseRequest) => Promise<boolean>;
  undoPreparedUse: (useId: string) => Promise<boolean>;
  removePreparedDish: (id: string) => Promise<boolean>;
  saveCookingFeedback: (id: string, rating: number | null, note: string) => Promise<void>;
  purchasedItems: PurchaseCandidate[];
  transferPurchasedItems: (transfers: PurchaseTransfer[]) => Promise<boolean>;
  /** Actual paid prices of purchased lines. A price only counts while its line stays checked with the same token. */
  actualPrices: Readonly<Record<string, ActualPrice>>;
  setActualPrice: (line: Pick<PurchaseCandidate, 'source' | 'id' | 'token'>, price: { basis: PriceBasis; priceKopecks: number;
    packages: number | null; amount: PurchaseCandidate['amount'] | null } | null) => Promise<boolean>;
  shoppingTrips: ShoppingTrip[];
  /** Finish the trip: transfer chosen food to new lots, record history, and remove finished lines from the list. */
  finishShopping: (request: { purchasedOn: string | null; transfers: PurchaseTransfer[];
    skipped: Pick<PurchaseCandidate, 'source' | 'id' | 'token'>[] }) => Promise<'saved' | 'duplicate' | 'stale' | 'failed'>;
  /** Put the items of a past trip back on the active list. Never changes pantry stock. */
  repeatTrip: (tripId: string) => Promise<{ added: number; present: number } | null>;
}

const CartContext = createContext<CartContextValue | null>(null);
const NO_PLANNING_STOCK: Readonly<Record<string, PantryStock>> = Object.freeze({});
const schema = {
  key: CART_STORAGE_KEY, version: CART_STORAGE_VERSION, versions: CART_READ_VERSIONS, auditVersions: [5], restore: restoreCart,
  canWrite: (saved: Record<string, unknown>) => saved.pantryLots == null || restorePantryLots(saved.pantryLots) !== null,
};

function datedPantry({ pantryStock: stock, pantryDetails: details, pantryLots: lots }: Pick<CartState, 'pantryStock' | 'pantryDetails' | 'pantryLots'>, today: string, week: string): DatedPantry | undefined {
  if (lots) return { today, week, lots: Object.values(lots) };
  if (!Object.values(details).some(({ ingredientId, expiresOn }) => ingredientId && expiresOn && Object.hasOwn(stock, ingredientId))) return;
  return { today, week, lots: projectLegacyPantryLots(stock, details).filter(({ ingredientId, expiresOn }) => ingredientId && expiresOn) };
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { shopping } = usePersonalization();
  const { personalCatalog } = useCookbook();
  const { menuEntries, menuWeek, legacyMenuWeek, recipeRestrictions, usePantryForPlan, readPlan, savedMenuWeeks } = usePlanner();
  const [state, setState] = useStoredUserState(schema);
  const { cloud, ownsKey } = useUserDataScope();
  const guest = ownsKey(CART_STORAGE_KEY);
  const ensurePantryLots = useCallback(async () => {
    if (state.pantryLots) return true;
    if (cloud) return cloud.ensurePantryLots();
    if (!guest) throw new UserDataError('signed-out');
    const saved = await setState((prev) => prev.pantryLots ? prev : withPantryLots(prev, legacyLots(prev)), true);
    return saved.pantryLots !== null;
  }, [state.pantryLots, cloud, guest, setState]);
  const [catalog, setCatalog] = useState<PlannerRecipe[] | null>(null);
  const [planUnavailable, setPlanUnavailable] = useState(false);
  const { pantryStock, pantryDetails, pantryLots, unmatchedPantryStock, recentPantryIds, pantryAddCounts, customItems, cookingHistory,
    preparedDishes, preparedUses } = state;
  const pantryLotGroups = useMemo(() => groupPantryLots(pantryLots ?? legacyLots({ pantryStock, pantryDetails })),
    [pantryLots, pantryStock, pantryDetails]);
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
  const usableStock = useMemo(() => pantryLots ? projectPantryLotStock(pantryLots, pantryDay) : usablePantryStock(pantryStock, pantryDetails, pantryDay),
    [pantryLots, pantryStock, pantryDetails, pantryDay]);
  const planningPantryStock = usePantryForPlan ? usableStock : NO_PLANNING_STOCK;
  const currentPantry = useMemo(() => datedPantry({ pantryStock, pantryDetails, pantryLots }, pantryDay, menuWeek),
    [pantryStock, pantryDetails, pantryLots, pantryDay, menuWeek]);
  const datedPlanningPantry = usePantryForPlan ? currentPantry : undefined;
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

  const recipesById = useMemo(() => new Map([...(catalog ?? []).map((recipe) => [recipe.id, recipe] as const), ...personalCatalog]),
    [catalog, personalCatalog]);
  const fridgeSources = useMemo(() => preparedMenuSources(preparedDishes, preparedUses,
    plannedPreparedMeals(plannerWeeks({ menuWeek, menuEntries, savedMenuWeeks })), menuWeek, recipesById),
  [preparedDishes, preparedUses, menuWeek, menuEntries, savedMenuWeeks, recipesById]);
  const menuRows = useMemo(() => catalog ? resolveMenuEntries(menuEntries, recipesById, recipeRestrictions, undefined, preparedMenuBatches, fridgeSources) : [],
    [menuEntries, catalog, recipesById, recipeRestrictions, preparedMenuBatches, fridgeSources]);
  const plan = useMemo(() => getResolvedMenuSelections(menuRows, undefined, preparedMenuBatches), [menuRows, preparedMenuBatches]);
  const menuConflictCount = menuRows.filter(({ conflict }) => conflict).length;

  const getLatestGroceries = useCallback((current: CartState) => {
    const saved = readPlan();
    if (!saved || saved.menuWeek !== menuWeek || (saved.menuEntries.length > 0 && !catalog)) return null;
    const prepared = getCookedMenuBatches(current.cookingHistory, saved.menuWeek, saved.legacyMenuWeek);
    const fridge = preparedMenuSources(current.preparedDishes, current.preparedUses, plannedPreparedMeals(plannerWeeks(saved)), saved.menuWeek, recipesById);
    const rows = resolveMenuEntries(saved.menuEntries, recipesById, saved.recipeRestrictions, undefined, prepared, fridge);
    const selections = getResolvedMenuSelections(rows, undefined, prepared);
    const today = pantryDate();
    const pantry = saved.usePantryForPlan ? current.pantryLots ? projectPantryLotStock(current.pantryLots, today)
      : usablePantryStock(current.pantryStock, current.pantryDetails, today) : NO_PLANNING_STOCK;
    const dates = saved.usePantryForPlan ? datedPantry(current, today, saved.menuWeek) : undefined;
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
    const saved = await setState((prev) => prev.pantryLots
      ? withPantryLots({ ...prev, unmatchedPantryStock: [] }, {})
      : { ...prev, pantryStock: {}, pantryDetails: {}, unmatchedPantryStock: [] });
    return Object.keys(saved.pantryStock).length === 0 && Object.keys(saved.pantryDetails).length === 0 && saved.unmatchedPantryStock.length === 0;
  }, [setState]);

  const addPantryItems = useCallback<CartContextValue['addPantryItems']>(async (items) => {
    const requested = Object.keys(items).filter((id) => pantryItemIds.has(id));
    let added: string[] = [];
    const result = await setState((prev) => {
      added = requested.filter((id) => !Object.hasOwn(prev.pantryStock, id));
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
      const next = { ...prev, pantryStock, pantryDetails, pantryAddCounts, recentPantryIds: rememberPantryItems(prev.recentPantryIds, added) };
      if (!prev.pantryLots) return next;
      const lots = { ...prev.pantryLots };
      for (const ingredientId of added) {
        const id = newInventoryId();
        lots[id] = makePantryLot(id, { ingredientId, name: null }, pantryStock[ingredientId], null, new Date());
      }
      return withPantryLots(next, lots);
    });
    if (requested.some((id) => !Object.hasOwn(result.pantryStock, id))) throw new UserDataError('storage');
    return added.length;
  }, [setState]);

  const setPantryStock = useCallback(async (id: string, stock: PantryStock | null) => {
    if (!pantryItemIds.has(id) || (stock && (stock.quantity === null ? stock.unit !== null
      : !isPantryUnit(stock.unit) || !isPantryQuantity(stock.quantity, stock.unit)))) return;
    await setState((prev) => {
      if (prev.pantryLots) {
        const group = groupPantryLots(prev.pantryLots).get(id) ?? [];
        if (group.length > 1) return prev;
        const lots = { ...prev.pantryLots };
        const lot = group[0];
        if (!stock && lot) delete lots[lot.id];
        else if (stock && lot) lots[lot.id] = { ...lot, stock, updatedAt: new Date().toISOString() };
        else if (stock) {
          const newId = newInventoryId();
          lots[newId] = makePantryLot(newId, { ingredientId: id, name: null }, stock, null, new Date());
        } else return prev;
        return withPantryLots(prev, lots);
      }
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
      if (previous.pantryLots) {
        const group = groupPantryLots(previous.pantryLots).get(id) ?? [];
        if (group.length > 1) return previous;
        const lots = { ...previous.pantryLots };
        const lot = group[0];
        if (lot && restored) lots[lot.id] = { ...lot, expiresOn: restored.expiresOn, openedOn: restored.openedOn,
          updatedAt: new Date().toISOString(), ...(lot.ingredientId === null && restored.name !== null && { name: restored.name, stock: restored.stock }) } as PantryLot;
        else if (lot) delete lots[lot.id];
        else if (restored?.ingredientId === null && restored.name) {
          lots[id] = { ...makePantryLot(id, { ingredientId: null, name: restored.name }, restored.stock, restored.expiresOn, new Date()),
            openedOn: restored.openedOn };
        } else return previous;
        return withPantryLots(previous, lots);
      }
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
      const today = pantryDate();
      const pantry = previous.pantryLots ? projectPantryLotStock(previous.pantryLots, today)
        : usablePantryStock(previous.pantryStock, previous.pantryDetails, today);
      const actual = calculateGroceries([{ recipe, servings }], pantry, projection.store, datedPantry(previous, today, menuWeek)).purchases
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

  const savePantryLot = useCallback<CartContextValue['savePantryLot']>(async (draft, previous) => {
    const lot = readPantryLot(draft);
    if (!lot || (lot.depleted && !previous)) throw new UserDataError('invalid-data');
    if (!(await ensurePantryLots())) throw new UserDataError('storage');
    let stale = false;
    const next = await setState((prev) => {
      if (!prev.pantryLots) return prev;
      const current = prev.pantryLots[lot.id];
      stale = Boolean(current?.depleted || !sameValue(current, previous) || (current && current.ingredientId !== lot.ingredientId));
      if (stale) return prev;
      return withPantryLots(prev, { ...prev.pantryLots, [lot.id]: lot });
    });
    if (stale) throw new UserDataError('conflict');
    if (!sameValue(next.pantryLots?.[lot.id], lot)) throw new UserDataError('storage');
    return true;
  }, [ensurePantryLots, setState]);

  const removePantryLot = useCallback<CartContextValue['removePantryLot']>(async (lot) => {
    if (!(await ensurePantryLots())) throw new UserDataError('storage');
    let stale = false;
    const next = await setState((prev) => {
      if (!prev.pantryLots) return prev;
      stale = !sameValue(prev.pantryLots[lot.id], lot);
      if (stale) return prev;
      const lots = { ...prev.pantryLots };
      delete lots[lot.id];
      return withPantryLots(prev, lots);
    });
    if (stale) throw new UserDataError('conflict');
    if (!next.pantryLots || Object.hasOwn(next.pantryLots, lot.id)) throw new UserDataError('storage');
    return true;
  }, [ensurePantryLots, setState]);

  const importReceiptLots = useCallback<CartContextValue['importReceiptLots']>(async (drafts) => {
    const lots = drafts.map((draft) => readPantryLot(draft));
    if (!lots.length || lots.some((lot) => !lot || lot.depleted) || new Set(lots.map((lot) => lot!.id)).size !== lots.length) {
      throw new UserDataError('invalid-data');
    }
    const valid = lots as PantryLot[];
    const ids = valid.map(({ id }) => id);
    // A deleted lot id stays archived in the cloud and cannot be created again, so it also counts as imported.
    if (cloud?.knownPantryLotIds(ids).length) return 'duplicate';
    if (!(await ensurePantryLots().catch(() => false))) return 'failed';
    let duplicate = false;
    let expected: CartState | undefined;
    const saved = await setState((prev) => {
      if (!prev.pantryLots) return prev;
      duplicate = ids.some((id) => Object.hasOwn(prev.pantryLots!, id));
      if (duplicate) return prev;
      const added = valid.flatMap(({ ingredientId }) => ingredientId ? [ingredientId] : []);
      expected = withPantryLots({ ...prev, recentPantryIds: rememberPantryItems(prev.recentPantryIds, added) },
        { ...prev.pantryLots, ...Object.fromEntries(valid.map((lot) => [lot.id, lot])) });
      return expected;
    }, false, 'purchase');
    if (duplicate) return 'duplicate';
    return saved === expected ? 'saved' : 'failed';
  }, [cloud, ensurePantryLots, setState]);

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
      ...restoreCart(resetPantry ? { pantryLots: previous.pantryLots ? {} : null } : { pantryLots: previous.pantryLots, pantryStock: previous.pantryStock, pantryDetails: previous.pantryDetails, unmatchedPantryStock: previous.unmatchedPantryStock, recentPantryIds: previous.recentPantryIds, pantryAddCounts: previous.pantryAddCounts }),
      cookingHistory: previous.cookingHistory,
      shoppingTrips: previous.shoppingTrips,
      preparedDishes: previous.preparedDishes,
      preparedUses: previous.preparedUses,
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

  const recordCooking = useCallback<CartContextValue['recordCooking']>(async (draft, ingredients, expected, leftover) => {
    const kept = leftover ? createPreparedDish({ id: leftover.id, recipeId: draft.recipeId, name: null, servings: leftover.servings,
      cookedOn: pantryDate(new Date(draft.cookedAt)), expiresOn: leftover.expiresOn, storage: leftover.storage, cookingId: draft.id }, new Date()) : null;
    if (leftover && (!kept || leftover.servings > draft.servings)) return null;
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
      const { deductions, pantryStock, pantryLots } = previewConsumption(prev.pantryStock, ingredients,
        { details: prev.pantryDetails, today: pantryDate(), lots: prev.pantryLots });
      if (JSON.stringify(deductions) !== JSON.stringify(expected)) return prev;
      const record: CookedDish = { ...draft, deductions, reversed: false };
      let preparedDishes = prev.preparedDishes;
      if (kept) {
        const added = addDish({ dishes: prev.preparedDishes, uses: prev.preparedUses }, kept);
        if (!added || added === 'duplicate') return prev;
        preparedDishes = added.dishes;
      }
      const saved = { ...prev, pantryStock, preparedDishes, cookingHistory: [record, ...prev.cookingHistory] };
      return pantryLots ? withPantryLots(saved, pantryLots) : saved;
    }, false, 'cook');
    return next.cookingHistory.find(({ id }) => id === draft.id) ?? findBatch(next) ?? null;
  }, [setState, readPlan, legacyMenuWeek]);

  const undoCookingDeduction = useCallback<CartContextValue['undoCookingDeduction']>(async (id) => {
    const next = await setState((prev) => {
      const dish = prev.cookingHistory.find((item) => item.id === id);
      if (!dish || dish.reversed || !dish.deductions.length) return prev;
      const cookingHistory = prev.cookingHistory.map((item) => item.id === id ? { ...item, reversed: true } : item);
      // Kept portions nobody touched yet go with the undone cooking; once some were eaten the food clearly exists, so it stays.
      const linked = prev.preparedDishes.find((item) => item.cookingId === id);
      const prepared = linked && removeDish({ dishes: prev.preparedDishes, uses: prev.preparedUses }, linked.id);
      const preparedState = prepared ? { preparedDishes: prepared.dishes, preparedUses: prepared.uses } : {};
      if (prev.pantryLots) {
        const lots = reverseLotConsumption(prev.pantryLots, dish.deductions);
        return lots ? withPantryLots({ ...prev, ...preparedState, cookingHistory }, lots) : prev;
      }
      const pantryStock = reverseConsumption(prev.pantryStock, dish.deductions);
      if (!pantryStock) return prev;
      return { ...prev, ...preparedState, pantryStock, cookingHistory };
    }, false, 'undo-cook');
    return next.cookingHistory.some((dish) => dish.id === id && dish.reversed);
  }, [setState]);

  const changePrepared = useCallback(async (change: (current: PreparedChange) => PreparedChange | 'duplicate' | null) => {
    let ok = false;
    await setState((prev) => {
      const next = change({ dishes: prev.preparedDishes, uses: prev.preparedUses });
      ok = next !== null;
      return next && next !== 'duplicate' ? { ...prev, preparedDishes: next.dishes, preparedUses: next.uses } : prev;
    });
    return ok;
  }, [setState]);
  const addPreparedDish = useCallback<CartContextValue['addPreparedDish']>(async (input) => {
    const dish = createPreparedDish({ ...input, cookingId: null }, new Date());
    if (!dish) return null;
    return await changePrepared((current) => addDish(current, dish)) ? dish : null;
  }, [changePrepared]);
  const editPreparedDish = useCallback<CartContextValue['editPreparedDish']>((id, patch) =>
    changePrepared((current) => editDish(current, id, patch, new Date())), [changePrepared]);
  const consumePreparedDish = useCallback<CartContextValue['consumePreparedDish']>((request) => changePrepared((current) => {
    if (request.entryId || request.menuWeek) {
      const plan = readPlan();
      const entry = plan?.menuEntries.find(({ id }) => id === request.entryId);
      if (!plan || plan.menuWeek !== request.menuWeek || entry?.leftoverOf !== preparedDishRef(request.dishId) || entry.servings !== request.servings) return null;
    }
    return recordPreparedUse(current, request, new Date());
  }), [changePrepared, readPlan]);
  const undoPreparedUse = useCallback<CartContextValue['undoPreparedUse']>((useId) =>
    changePrepared((current) => reversePreparedUse(current, useId)), [changePrepared]);
  const removePreparedDish = useCallback<CartContextValue['removePreparedDish']>((id) =>
    changePrepared((current) => removeDish(current, id)), [changePrepared]);

  const saveCookingFeedback = useCallback<CartContextValue['saveCookingFeedback']>(async (id, rating, note) => {
    if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) return;
    await setState((prev) => ({
      ...prev, cookingHistory: prev.cookingHistory.map((item) => item.id === id ? { ...item, rating, note: note.trim() } : item),
    }));
  }, [setState]);

  const transferPurchasedItems = useCallback<CartContextValue['transferPurchasedItems']>(async (transfers) => {
    if (!transfers.length || !(await ensurePantryLots().catch(() => false))) return false;
    const lotIds = await Promise.all(transfers.map(async ({ source, id, token }) =>
      `purchase-${await stableDigest(JSON.stringify([source, id, token]))}`));
    const now = new Date();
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
      if (!prev.pantryLots) return prev;
      const result = transferPurchaseLots(prev.pantryLots, entries, prev.customItems, latest, transfers, lotIds, now);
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
      const { entries: transferred, pantryLots, customItems } = result;
      const unpricedPurchaseChecks = { ...prev.unpricedPurchaseChecks };
      expected = withPantryLots({ ...prev, customItems, unpricedPurchaseChecks,
        recentPantryIds: rememberPantryItems(prev.recentPantryIds, transfers.map(({ pantryId }) => pantryId)) }, pantryLots);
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
  }, [getLatestGroceries, setState, menuWeek, legacyMenuWeek, ensurePantryLots]);

  const getLatestPurchases = useCallback((prev: CartState) => {
    const projection = getLatestGroceries(prev);
    if (!projection) return null;
    const { groceries, pantry, store, entries } = projection;
    const basket = store ? priceShoppingBasket(store, getBasketNeeds(groceries.needs, entries, pantry), entries) : null;
    const rows = [...(basket?.priced.values() ?? [])];
    const unpriced = store && basket ? getUnpricedPurchaseRows(basket.missing, prev.unpricedPurchaseChecks, menuWeek, store.id) : [];
    return { ...projection, rows, unpriced, purchased: getPurchasedItems(rows, entries, prev.customItems, unpriced) };
  }, [getLatestGroceries, menuWeek]);

  const setActualPrice = useCallback<CartContextValue['setActualPrice']>(async (line, price) => {
    const key = purchaseKey(line.source, line.id);
    const total = price ? lineTotalKopecks(price.basis, price.priceKopecks, price) : null;
    if (price && total === null) return false;
    let expected: CartState | undefined;
    const saved = await setState((prev) => {
      const latest = getLatestPurchases(prev);
      const live = latest?.purchased.some((item) => purchaseRefKey(item) === purchaseRefKey(line));
      if (price && !live) return prev;
      const actualPrices = { ...prev.actualPrices };
      if (price && total !== null) actualPrices[key] = { token: line.token, basis: price.basis, priceKopecks: price.priceKopecks, totalKopecks: total };
      else if (actualPrices[key]?.token === line.token) delete actualPrices[key];
      else return prev;
      expected = { ...prev, actualPrices };
      return expected;
    });
    return saved === expected;
  }, [getLatestPurchases, setState]);

  const finishShopping = useCallback<CartContextValue['finishShopping']>(async ({ purchasedOn, transfers, skipped }) => {
    const finished = [...transfers, ...skipped];
    if (!finished.length) return 'failed';
    const lotIds = await Promise.all(transfers.map(async ({ source, id, token }) =>
      `purchase-${await stableDigest(JSON.stringify([source, id, token]))}`));
    // The same set of checked purchases always produces the same trip, so a repeated or replayed finish is recognised.
    const tripId = await stableDigest(JSON.stringify(['trip', ...finished.map(purchaseRefKey).sort()]));
    if (transfers.length) {
      // A deleted lot id stays archived in the cloud and cannot be created again, so it also counts as transferred.
      if (cloud?.knownPantryLotIds(lotIds).length) return 'duplicate';
      if (!(await ensurePantryLots().catch(() => false))) return 'failed';
    }
    let outcome: 'duplicate' | 'stale' | undefined;
    let expected: CartState | undefined;
    const saved = await setState((prev) => {
      const latest = getLatestPurchases(prev);
      if (!latest) {
        outcome = 'stale';
        return prev;
      }
      const result = finishShoppingTrip({ lots: prev.pantryLots, entries: latest.entries, customItems: prev.customItems,
        prices: prev.actualPrices, trips: prev.shoppingTrips, purchased: latest.purchased, rows: latest.rows, unpriced: latest.unpriced,
        usePantry: latest.usePantry, transfers, skipped, lotIds, tripId, purchasedOn, storeId: latest.store?.id ?? null, now: new Date() });
      if (result === 'duplicate' || !result) {
        outcome = result ?? 'stale';
        return prev;
      }
      const finishedUnpriced = new Set(result.finishedUnpriced);
      let next: CartState = { ...prev, customItems: result.customItems, actualPrices: result.actualPrices, shoppingTrips: result.shoppingTrips,
        unpricedPurchaseChecks: Object.fromEntries(Object.entries(prev.unpricedPurchaseChecks).filter(([id]) => !finishedUnpriced.has(id))),
        recentPantryIds: transfers.length ? rememberPantryItems(prev.recentPantryIds, transfers.map(({ pantryId }) => pantryId)) : prev.recentPantryIds };
      if (transfers.length && result.pantryLots) next = withPantryLots(next, result.pantryLots);
      for (const id of new Set([...result.finishedStore, ...result.fulfilled])) {
        next = setWeekCartEntry(next, menuWeek, legacyMenuWeek, id, result.entries[id],
          Boolean(result.fulfilled.has(id) || result.entries[id]?.basis || prev.weeklyEntries[menuWeek]?.[id]));
      }
      expected = next;
      return next;
    }, false, transfers.length ? 'purchase' : undefined);
    if (outcome) return outcome;
    return saved === expected ? 'saved' : 'failed';
  }, [cloud, ensurePantryLots, getLatestPurchases, setState, menuWeek, legacyMenuWeek]);

  const repeatTrip = useCallback<CartContextValue['repeatTrip']>(async (tripId) => {
    let counts: { added: number; present: number } | null = null;
    await setState((prev) => {
      const trip = prev.shoppingTrips.find(({ id }) => id === tripId);
      const latest = getLatestPurchases(prev);
      if (!trip || !latest) return prev;
      const onList = new Set([...latest.rows.map(({ product }) => product.pantryMatchId), ...latest.unpriced.map(({ pantryId }) => pantryId)]);
      const customNames = new Set(prev.customItems.map(({ name }) => name.toLocaleLowerCase('uk')));
      let next = prev;
      let added = 0;
      let present = 0;
      for (const item of trip.items) {
        const product = item.pantryId ? latest.store?.products.find(({ pantryMatchId }) => pantryMatchId === item.pantryId) : undefined;
        if ((item.pantryId && onList.has(item.pantryId)) || customNames.has(item.name.toLocaleLowerCase('uk'))) {
          present++;
          continue;
        }
        if (product && item.source === 'store') {
          const updated = updateProductQuantity(next, product.id, (current) => current + (item.packages ?? 1));
          if (updated !== next) {
            next = updated;
            added++;
            continue;
          }
        }
        const category = item.category && (Object.hasOwn(PRODUCT_CATEGORY_EN, item.category) || item.category === 'Заморожені продукти')
          ? item.category as CustomShoppingItem['category'] : 'Інше';
        next = { ...next, customItems: [...next.customItems, { id: newInventoryId(), name: item.name, category,
          quantity: item.packages ?? 1, checked: false }] };
        customNames.add(item.name.toLocaleLowerCase('uk'));
        added++;
      }
      counts = { added, present };
      return next;
    });
    return counts;
  }, [getLatestPurchases, setState, updateProductQuantity]);

  const totalItemsCount = [...cartItems, ...customItems].reduce((sum, item) => sum + item.quantity, 0);
  const subtotalUah = sumShoppingPrices(cartItems);
  const basketMissing = activeProjection?.missing.length ?? 0;
  const value = useMemo<CartContextValue>(() => ({
    selectedStoreId, setSelectedStoreId, selectedStore, pantryStock, pantryLots, pantryLotGroups, usableStock, currentPantry, ensurePantryLots, savePantryLot, removePantryLot, importReceiptLots, pantryDay, pantryDetails, setPantryDetails, planningPantryStock, datedPlanningPantry, unmatchedPantryStock, recentPantryIds, pantryAddCounts, addPantryItems,
    setPantryStock, clearPantry, cartItems, totalItemsCount, subtotalUah, budgetBasket, shoppingFinance, unpricedPurchaseRows, toggleUnpricedPurchase,
    plannedGroceries, plannedSubstitutes, planLoading, menuConflictCount, planUnavailable: hasPlan && planUnavailable,
    addItem, addRecipePurchases, setQuantity, removeItem, toggleChecked, clearCart, resetShoppingSetup, customItems, addCustomItem, updateCustomItem, removeCustomItem,
    storeComparison, basketMissing, missingBasketLabels,
    cookingHistory, preparedMenuBatches, recordCooking, undoCookingDeduction, saveCookingFeedback,
    preparedDishes, preparedUses, preparedMenuSources: fridgeSources, addPreparedDish, editPreparedDish, consumePreparedDish, undoPreparedUse, removePreparedDish, purchasedItems, transferPurchasedItems,
    actualPrices: state.actualPrices, setActualPrice, shoppingTrips: state.shoppingTrips, finishShopping, repeatTrip,
  }), [
    selectedStoreId, setSelectedStoreId, selectedStore, pantryStock, pantryLots, pantryLotGroups, usableStock, currentPantry, ensurePantryLots, savePantryLot, removePantryLot, importReceiptLots, pantryDay, pantryDetails, setPantryDetails, planningPantryStock, datedPlanningPantry, unmatchedPantryStock, recentPantryIds, pantryAddCounts, addPantryItems,
    setPantryStock, clearPantry, cartItems, totalItemsCount, subtotalUah, budgetBasket, shoppingFinance, unpricedPurchaseRows, toggleUnpricedPurchase,
    plannedGroceries, plannedSubstitutes, planLoading, planUnavailable, hasPlan, menuConflictCount,
    addItem, addRecipePurchases, setQuantity, removeItem, toggleChecked, clearCart, resetShoppingSetup, customItems, addCustomItem, updateCustomItem, removeCustomItem,
    storeComparison, basketMissing, missingBasketLabels,
    cookingHistory, preparedMenuBatches, recordCooking, undoCookingDeduction, saveCookingFeedback,
    preparedDishes, preparedUses, fridgeSources, addPreparedDish, editPreparedDish, consumePreparedDish, undoPreparedUse, removePreparedDish, purchasedItems, transferPurchasedItems,
    state.actualPrices, setActualPrice, state.shoppingTrips, finishShopping, repeatTrip,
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
