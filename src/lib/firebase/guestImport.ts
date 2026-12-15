import { CART_READ_VERSIONS, CART_STORAGE_KEY, CART_STORAGE_VERSION, restoreCart } from '@/src/lib/cartStorage';
import { restoreCookbook } from '@/src/lib/cookbook';
import { assistantRecipesSchema } from '@/src/lib/assistant/storage';
import { migrateAssistantRecipes } from '@/src/lib/legacyAssistantRecipes';
import { PERSONAL_RECIPES_KEY, encodePersonalRecipe, restorePersonalRecipes } from '@/src/lib/personalRecipes';
import { isEntityId } from '@/src/lib/domainValidation';
import { getStoredVersion, isCompatibleStoredState, parseStoredState, preservesSavedValues, type UserStorage } from '@/src/lib/localStorage';
import { normalizeStock } from '@/src/lib/measurementUnits';
import { isMenuWeek } from '@/src/lib/menuWeeks';
import { PLANNER_READ_VERSIONS, PLANNER_STORAGE_KEY, PLANNER_STORAGE_VERSION, restorePlanner } from '@/src/lib/plannerStorage';
import type { RecipeSubstitutionChoices } from '@/src/lib/recipeSubstitutions';
import type { CartEntry } from '@/src/lib/shoppingBasket';
import { stableDigest, type InventoryCommand } from './operations';
import { PERSONAL_COLLECTIONS, PERSONAL_KEYS } from '@/src/lib/accountOptions';
import { pantryLotRecord } from './pantryRecords';
import { matchesUserDocument, type UserRecord } from './userSchema';

interface ImportIssue {
  source: string;
  reason: 'unavailable' | 'incompatible-version' | 'needs-review' | 'unsupported-record';
}

export interface GuestImportPreview {
  records: UserRecord[];
  inventory: InventoryCommand[];
  issues: ImportIssue[];
}

// The future account flow supplies the reviewed Monday for snapshots that predate weekly menus.
export async function previewGuestImport(storage: Pick<UserStorage, 'read'>, legacyWeek: string, progressKeys: readonly string[] = []): Promise<GuestImportPreview> {
  if (!isMenuWeek(legacyWeek)) throw new TypeError('Expected the Monday of the guest plan.');
  const records: UserRecord[] = [];
  const inventory: InventoryCommand[] = [];
  const issues: ImportIssue[] = [];

  function read(key: string) {
    const value = storage.read(key);
    if (!value.ok) issues.push({ source: key, reason: 'unavailable' });
    return value.ok ? value.value : null;
  }
  function snapshot(key: string, versions: readonly number[]) {
    const raw = read(key);
    if (raw === null) return null;
    if (!isCompatibleStoredState(raw, versions)) {
      issues.push({ source: key, reason: 'incompatible-version' });
      return null;
    }
    return { version: getStoredVersion(raw), data: parseStoredState(raw, versions) };
  }
  function add(record: UserRecord) {
    if (matchesUserDocument(record)) records.push(record);
    else issues.push({ source: `${record.collection}/${record.id}`, reason: 'unsupported-record' });
  }
  const compositeId = (...parts: (string | number | null)[]) => stableDigest(JSON.stringify(parts));

  for (const collection of PERSONAL_COLLECTIONS) {
    const saved = snapshot(PERSONAL_KEYS[collection], [1]);
    if (saved) add({ collection, id: 'main', data: saved.data } as UserRecord);
  }

  const savedPlanner = snapshot(PLANNER_STORAGE_KEY, PLANNER_READ_VERSIONS);
  const savedCart = snapshot(CART_STORAGE_KEY, CART_READ_VERSIONS);
  const savedCookbook = snapshot('smakota-cookbook', [1]);
  const savedPersonal = snapshot(PERSONAL_RECIPES_KEY, [1]);
  const legacyAssistant = snapshot(assistantRecipesSchema.key, assistantRecipesSchema.versions);
  const language = read('smakota-lang');
  const theme = read('smakota-theme');
  const shoppingView = read('smakota-shopping-view');

  const planner = restorePlanner(savedPlanner?.data ?? {}, savedPlanner?.version, legacyWeek);
  const cart = restoreCart(savedCart?.data ?? {});
  const damagedLots = savedCart?.data.pantryLots != null && cart.pantryLots === null;
  const cookbook = restoreCookbook(savedCookbook?.data);
  const personal = restorePersonalRecipes(savedPersonal?.data);
  for (const [source, saved, restored, version] of [
    [PLANNER_STORAGE_KEY, savedPlanner, planner, PLANNER_STORAGE_VERSION],
    [CART_STORAGE_KEY, savedCart, cart, CART_STORAGE_VERSION],
    ['smakota-cookbook', savedCookbook, cookbook, 1],
    [PERSONAL_RECIPES_KEY, savedPersonal, personal, 1],
  ] as const) {
    if (saved?.version === version && !preservesSavedValues(restored, saved.data)) issues.push({ source, reason: 'needs-review' });
  }
  if (cart.unmatchedPantryStock.length) issues.push({ source: 'unmatchedPantryStock', reason: 'needs-review' });

  if (language || theme || shoppingView) add({ collection: 'settings', id: 'main', data: {
    language: language === 'en' ? 'en' : 'uk', theme: theme === 'dark' ? 'dark' : 'light',
    shoppingView: shoppingView === 'store' ? 'store' : 'overview',
  } });
  if (savedPlanner || cart.selectedStoreId) add({ collection: 'plannerPreferences', id: 'main', data: {
    activeStep: planner.activeStep, summaryReached: planner.hasReachedSummary, activeWeek: planner.menuWeek, legacyWeek: planner.legacyMenuWeek,
    adults: planner.diners.adults, children: planner.diners.children, meals: planner.selectedMeals, days: planner.selectedDays,
    appliances: planner.selectedAppliances, hasSelectedAppliances: planner.hasSelectedAppliances, diet: planner.selectedDiet,
    vibes: planner.selectedVibes, allergens: planner.selectedAllergens, disliked: planner.selectedDislikes,
    usePantry: planner.usePantryForPlan, weeklyBudget: planner.weeklyBudget, store: cart.selectedStoreId, ...planner.menuPreferences,
  } });

  if (cart.pantryLots) {
    for (const lot of Object.values(cart.pantryLots)) add(pantryLotRecord(lot));
  } else if (!damagedLots) {
    for (const [ingredientId, stock] of Object.entries(cart.pantryStock)) {
      inventory.push({ kind: 'import', sourceId: `guest-pantry:${ingredientId}`,
        changes: [{ ingredientId, stock, expectedRevision: null }] });
    }
    for (const [id, { stock, ...details }] of Object.entries(cart.pantryDetails)) {
      add({ collection: 'pantryDetails', id, data: { ...details, ...stock } });
    }
  }

  async function addSubstitutions(recipeId: string, choices: RecipeSubstitutionChoices | undefined,
    scope: { week: string | null; entryId: string | null; historyId: string | null }) {
    for (const [key, ruleId] of Object.entries(choices ?? {})) {
      const ingredientIndex = Number(key);
      const id = await compositeId(scope.week, scope.entryId, scope.historyId, scope.entryId ? null : recipeId, ingredientIndex);
      add({ collection: 'substitutions', id, data: { ...scope, recipeId, ingredientIndex, ruleId } });
    }
  }

  if (savedPlanner) {
    const weeks = { ...planner.savedMenuWeeks, [planner.menuWeek]: { entries: planner.menuEntries, initialized: planner.hasInitializedPlan } };
    for (const [week, { entries, initialized }] of Object.entries(weeks)) {
      if (!initialized && !entries.length) continue;
      add({ collection: 'menuWeeks', id: week, data: { week, initialized } });
      for (const [position, entry] of entries.entries()) {
        add({ collection: 'menuEntries', id: await compositeId(week, entry.id), data: {
          week, entryId: entry.id, recipeId: entry.recipeId, day: entry.day, meal: entry.meal, servings: entry.servings,
          source: entry.source ?? null, pinned: entry.pinned === true, leftoverOf: entry.leftoverOf ?? null, position,
        } });
        await addSubstitutions(entry.recipeId, entry.substitutions, { week, entryId: entry.id, historyId: null });
      }
    }
    for (const [recipeId, choices] of Object.entries(planner.recipeSubstitutions)) {
      await addSubstitutions(recipeId, choices, { week: null, entryId: null, historyId: null });
    }
    for (const recipeId of planner.excludedRecipeIds) add({ collection: 'recipeExclusions', id: recipeId, data: { recipeId } });
  }

  const listWeeks = new Set<string>();
  async function addStoreItem(pantryId: string, entry: CartEntry, week: string | null) {
    if (week) listWeeks.add(week);
    const unit = entry.amount?.unit ?? null;
    if (unit !== null && unit !== 'g' && unit !== 'ml' && unit !== 'piece') {
      issues.push({ source: `shoppingItems/${pantryId}`, reason: 'unsupported-record' });
      return;
    }
    add({ collection: 'shoppingItems', id: await compositeId('store', week, pantryId), data: {
      week, localId: pantryId, source: 'store', pantryId, name: null, category: null,
      quantity: entry.quantity ?? null, amount: entry.amount?.value ?? null, unit,
      checked: Boolean(entry.checkedQuantity), checkedQuantity: entry.checkedQuantity ?? null, checkedUnit: entry.checkedUnit ?? null,
      checkedOfferId: entry.checkedOfferId ?? null, checkToken: entry.checkedId ?? null, basis: entry.basis ?? null, fulfilled: entry.fulfilled === true,
    } });
  }
  for (const [pantryId, entry] of Object.entries(cart.entries)) {
    await addStoreItem(pantryId, entry, entry.basis || !entry.quantity ? planner.legacyMenuWeek : null);
  }
  for (const [week, entries] of Object.entries(cart.weeklyEntries)) {
    for (const [pantryId, entry] of Object.entries(entries)) await addStoreItem(pantryId, entry, week);
  }
  for (const [localId, checkToken] of Object.entries(cart.unpricedPurchaseChecks)) {
    const [week, , itemKey] = localId.split('/');
    const pantryId = itemKey?.split(':')[0];
    if (!isMenuWeek(week) || !isEntityId(pantryId)) {
      issues.push({ source: 'unpricedPurchaseChecks', reason: 'needs-review' });
      continue;
    }
    listWeeks.add(week);
    add({ collection: 'shoppingItems', id: await compositeId('unpriced', localId), data: {
      week, localId, source: 'unpriced', pantryId, name: null, category: null, quantity: null, amount: null, unit: null,
      checked: true, checkedQuantity: null, checkedUnit: null, checkedOfferId: null, checkToken, basis: null, fulfilled: false,
    } });
  }
  for (const week of listWeeks) add({ collection: 'shoppingLists', id: week, data: { week } });
  for (const item of cart.customItems) add({ collection: 'shoppingItems', id: await compositeId('custom', item.id), data: {
    week: null, localId: item.id, source: 'custom', pantryId: null, name: item.name, category: item.category,
    quantity: item.quantity, amount: null, unit: null, checked: item.checked,
    checkedQuantity: null, checkedUnit: null, checkedOfferId: null, checkToken: item.checkedId ?? null, basis: null, fulfilled: false,
  } });
  for (const [key, price] of Object.entries(cart.actualPrices)) {
    const separator = key.indexOf(':');
    const source = key.slice(0, separator);
    if (source !== 'store' && source !== 'custom' && source !== 'unpriced') continue;
    const localId = key.slice(separator + 1);
    add({ collection: 'shoppingPurchases', id: await compositeId('price', source, localId), data: {
      source, localId, checkToken: price.token, basis: price.basis, priceKopecks: price.priceKopecks, totalKopecks: price.totalKopecks,
    } });
  }
  for (const trip of cart.shoppingTrips) {
    add({ collection: 'shoppingTrips', id: trip.id, data: {
      completedAt: trip.completedAt, purchasedOn: trip.purchasedOn, store: trip.storeId, itemCount: trip.items.length,
    } });
    for (const [position, item] of trip.items.entries()) {
      add({ collection: 'shoppingTripItems', id: await compositeId('trip', trip.id, position), data: {
        tripId: trip.id, position, source: item.source, pantryId: item.pantryId, name: item.name, category: item.category,
        packages: item.packages, amount: item.amount?.value ?? null, unit: item.amount?.unit ?? null,
        totalKopecks: item.totalKopecks, transferred: item.transferred,
      } });
    }
  }

  for (const dish of cart.preparedDishes) {
    add({ collection: 'preparedDishes', id: dish.id, data: {
      recipeId: dish.recipeId, name: dish.name, servings: dish.servings, cookedOn: dish.cookedOn, expiresOn: dish.expiresOn,
      storage: dish.storage, cookingId: dish.cookingId, createdAt: dish.createdAt, updatedAt: dish.updatedAt,
    } });
  }
  for (const use of cart.preparedUses) {
    add({ collection: 'preparedDishUses', id: use.id, data: {
      dishId: use.dishId, servings: use.servings, kind: use.kind, at: use.at, week: use.menuWeek, entryId: use.entryId, reversed: use.reversed,
    } });
  }

  for (const dish of cart.cookingHistory) {
    const historyId = await compositeId(dish.id);
    const priorEntryId = !dish.menuWeek && /^smakota-cooking:.*:entry:([a-z0-9_-]+)$/i.exec(dish.id)?.[1];
    add({ collection: 'cookingHistory', id: historyId, data: {
      localId: dish.id, recipeId: dish.recipeId, cookedAt: new Date(dish.cookedAt).toISOString(), servings: dish.servings,
      note: dish.note, rating: dish.rating, reversed: dish.reversed,
      week: dish.menuWeek ?? (priorEntryId ? planner.legacyMenuWeek : null), entryId: dish.menuEntryId ?? (priorEntryId || null),
    } });
    for (const [index, deduction] of dish.deductions.entries()) {
      if (deduction.lotId && deduction.remaining !== undefined) {
        add({ collection: 'cookingLotDeductions', id: await compositeId(historyId, deduction.lotId), data: {
          historyId, lotId: deduction.lotId, ingredientId: deduction.pantryId,
          quantity: deduction.value / normalizeStock(1, deduction.stockUnit).value, remaining: deduction.remaining, stockUnit: deduction.stockUnit,
        } });
      } else {
        add({ collection: 'cookingDeductions', id: await compositeId(historyId, index), data: {
          historyId, index, ingredientId: deduction.pantryId, amount: deduction.value, unit: deduction.unit, stockUnit: deduction.stockUnit,
        } });
      }
    }
    await addSubstitutions(dish.recipeId, dish.menuSubstitutions, { week: null, entryId: null, historyId });
  }

  const migratedAi = legacyAssistant ? await migrateAssistantRecipes(legacyAssistant.data) : {};
  for (const [id, entry] of Object.entries({ ...migratedAi, ...personal.recipes })) {
    add({ collection: 'personalRecipes', id, data: { content: encodePersonalRecipe(entry), archived: entry.archived } });
  }
  for (const [id, profile] of Object.entries(personal.profiles)) add({ collection: 'recipeProfiles', id, data: profile });
  for (const [position, recipeId] of (cookbook.libraryIds ?? []).entries()) add({ collection: 'savedRecipes', id: recipeId, data: { recipeId, position } });
  for (const [position, recipeId] of cookbook.favoriteIds.entries()) add({ collection: 'favorites', id: recipeId, data: { recipeId, position } });
  for (const [recipeId, text] of Object.entries(cookbook.notes)) add({ collection: 'recipeNotes', id: recipeId, data: { recipeId, text } });
  for (const [position, group] of cookbook.collections.entries()) {
    add({ collection: 'collections', id: group.id, data: { name: group.name, position } });
    for (const [index, recipeId] of group.recipeIds.entries()) add({ collection: 'collectionRecipes', id: await compositeId(group.id, recipeId),
      data: { collectionId: group.id, recipeId, position: index } });
  }
  for (const key of progressKeys) {
    if (!key.startsWith('smakota-cooking:') || key.includes(':backup:')) continue;
    const raw = read(key);
    if (raw === null) continue;
    if (!isCompatibleStoredState(raw, [1])) issues.push({ source: key, reason: 'incompatible-version' });
    else add({ collection: 'cookingProgress', id: await stableDigest(JSON.stringify(key)), data: { localKey: key, session: raw } });
  }
  return { records, inventory, issues };
}
