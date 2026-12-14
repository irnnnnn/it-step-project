import { normalizeQuantity, normalizeStock } from '@/src/lib/measurementUnits';
import { fromPantryLotRecord } from './pantryRecords';
import { CART_STORAGE_KEY, CART_STORAGE_VERSION, restoreCart } from '@/src/lib/cartStorage';
import { PLANNER_READ_VERSIONS, PLANNER_STORAGE_KEY, PLANNER_STORAGE_VERSION, restorePlanner } from '@/src/lib/plannerStorage';
import { asRecord, getStoredVersion, isCompatibleStoredState, parseStoredState, type UserStorage } from '@/src/lib/localStorage';
import { INVALID_LEFTOVER_REFERENCE, type MenuUndo } from '@/src/lib/mealPlan';
import { currentMenuWeek, isMenuWeek } from '@/src/lib/menuWeeks';
import { ACCOUNT_DEFAULTS } from '@/src/lib/accountDefaults';
import { inventoryAmount } from '@/src/lib/inventoryTransactions';
import { HIDDEN_RECOMMENDATION_LIMIT, PERSONAL_COLLECTIONS, PERSONAL_KEYS, RECENT_RECIPE_LIMIT } from '@/src/lib/accountOptions';
import type { PantryStock } from '@/src/data/pantryStock';
import { PERSONAL_RECIPES_KEY, decodePersonalRecipe, type PersonalRecipes } from '@/src/lib/personalRecipes';
import { previewGuestImport } from './guestImport';
import { stableDigest } from './operations';
import type { SyncCollection, UserRecord } from './userSchema';

export const COOKBOOK_KEY = 'smakota-cookbook';
export const SETTINGS_KEYS = ['smakota-lang', 'smakota-theme', 'smakota-shopping-view'] as const;
export const SYNC_KEYS = [CART_STORAGE_KEY, PLANNER_STORAGE_KEY, COOKBOOK_KEY, PERSONAL_RECIPES_KEY, ...SETTINGS_KEYS, ...Object.values(PERSONAL_KEYS)] as readonly string[];
export const isCookingKey = (key: string) => key.startsWith('smakota-cooking:') && !key.includes(':backup:');
export const isSyncedKey = (key: string) => SYNC_KEYS.includes(key) || isCookingKey(key);
export const recordKey = ({ collection, id }: Pick<UserRecord, 'collection' | 'id'>) => `${collection}/${id}`;
export const rawSnapshot = (data: object, version: number) => JSON.stringify({ version, data });
export type SnapshotMap = Record<string, string>;
export type SyncRecord = Extract<UserRecord, { collection: SyncCollection }>;
export type DataRecord = Exclude<SyncRecord, { collection: 'pantry' }>;
export type RecordChange = { before: SyncRecord | null; after: SyncRecord | null };
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const left = Object.entries(a);
  return left.length === Object.keys(b).length && left.every(([name, value]) =>
    Object.hasOwn(b, name) && sameValue(value, Reflect.get(b, name)));
}

export const storedReader = (snapshots: SnapshotMap): Pick<UserStorage, 'read'> => ({
  read: (key) => ({ ok: true, value: Object.hasOwn(snapshots, key) ? snapshots[key] : null }),
});

export async function encodeRecords(snapshot: SnapshotMap, week: string, progressKeys: readonly string[] = []) {
  const { records, inventory, issues } = await previewGuestImport(storedReader(snapshot), week, progressKeys);
  const result = records as SyncRecord[];
  for (const { changes } of inventory) {
    for (const { ingredientId, stock } of changes) {
      result.push({ collection: 'pantry', id: ingredientId, data: {
        present: true, quantity: stock?.quantity ?? null, unit: stock?.unit ?? null, lastOperationId: '0'.repeat(64),
      } });
    }
  }
  return { records: result, issues };
}

export async function describeProgress(key: string, session: string) {
  return { collection: 'cookingProgress' as const, id: await stableDigest(JSON.stringify(key)), data: { localKey: key, session } };
}

export async function snapshotChanges(before: SnapshotMap, after: SnapshotMap, week: string, key: string) {
  const keys = isCookingKey(key) ? [key] : [];
  const prior = await encodeRecords(before, week, keys);
  const next = await encodeRecords(after, week, keys);
  const baseline = new Map(prior.records.map((record) => [recordKey(record), record]));
  const desired = new Map(next.records.map((record) => [recordKey(record), record]));
  const unsupported = next.issues.some((issue) => issue.reason === 'unsupported-record' &&
    !prior.issues.some((old) => old.source === issue.source && old.reason === issue.reason));
  if (unsupported) throw new Error('Unsupported synchronized data');
  return [...new Set([...baseline.keys(), ...desired.keys()])].flatMap((id): RecordChange[] => {
    const a = baseline.get(id) ?? null;
    const b = desired.get(id) ?? null;
    return sameStoredRecord(a, b) ? [] : [{ before: a, after: b }];
  });
}

const stock = ({ present, quantity, unit }: Extract<SyncRecord, { collection: 'pantry' }>['data']): PantryStock | null =>
  !present ? null : quantity === null || unit === null ? { quantity: null, unit: null } : { quantity, unit };

export function liveRecord(record: SyncRecord | null): SyncRecord | null {
  return record?.collection === 'pantry' && !record.data.present ? null : record;
}

export function sameStoredRecord(a: SyncRecord | null, b: SyncRecord | null) {
  if (a?.collection === 'pantry' && b?.collection === 'pantry') return a.id === b.id && sameValue(stock(a.data), stock(b.data));
  return sameValue(a, b);
}

const unorderedFields = new Set(['favorites', 'avoidedIngredients', 'cuisines', 'disliked', 'allergens', 'appliances']);

function sameField(key: string, left: unknown, right: unknown) {
  if (unorderedFields.has(key) && Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value) => right.includes(value));
  }
  return sameValue(left, right);
}

export function sameRecord(a: SyncRecord | null, b: SyncRecord | null) {
  if (!a || !b || a.collection !== b.collection || a.id !== b.id) return a === b;
  if (a.collection === 'pantry' && b.collection === 'pantry') {
    const left = stock(a.data);
    const right = stock(b.data);
    if (sameValue(left, right)) return true;
    if (!left?.unit || !right?.unit) return false;
    const first = inventoryAmount({ value: left.quantity, unit: left.unit });
    const second = inventoryAmount({ value: right.quantity, unit: right.unit });
    return first !== null && sameValue(first, second);
  }
  return Object.entries(a.data).every(([key, value]) => sameField(key, value, Reflect.get(b.data, key)));
}

export function isMenuUndo(record: SyncRecord, undo?: MenuUndo) {
  return record.collection === 'menuEntries' && record.data.entryId === undo?.entryId && record.data.week === undo.week;
}

function differsOnlyByPosition(a: SyncRecord, b: SyncRecord) {
  return a.collection === b.collection && a.id === b.id && 'position' in a.data && 'position' in b.data &&
    Object.entries(a.data).every(([key, value]) => key === 'position' || sameField(key, value, Reflect.get(b.data, key)));
}

function initialRecord(after: SyncRecord): SyncRecord | null {
  if (after.collection === 'settings') {
    return { ...after, data: { theme: 'light', language: 'uk', shoppingView: 'overview' } };
  }
  if (after.collection !== 'profiles' && Object.hasOwn(ACCOUNT_DEFAULTS, after.collection)) {
    return { ...after, data: ACCOUNT_DEFAULTS[after.collection as keyof typeof ACCOUNT_DEFAULTS] } as SyncRecord;
  }
  return null;
}

export type RecordResolution = { choice: 'local' | 'cloud'; cloud: SyncRecord | null; fields: string[] };
export type SyncRecordConflict = RecordChange & { key: string; cloud: SyncRecord | null; fields: string[];
  updatedAt?: string; canKeepLocal: boolean };

export function rebaseRecord(change: RecordChange, cloud: SyncRecord | null, keepLocal = false, resolution?: RecordResolution):
  { next: SyncRecord | null } | { conflict: true; fields: string[] } {
  const storedBefore = liveRecord(change.before);
  const after = liveRecord(change.after);
  if (sameStoredRecord(after, cloud)) return { next: cloud };
  if (!resolution && sameStoredRecord(storedBefore, cloud)) return { next: after };
  if (sameRecord(after, cloud)) return { next: cloud };
  if (!resolution && sameRecord(storedBefore, cloud)) return { next: after };
  const useChoice = (fields: string[]) => {
    if (keepLocal) return 'local';
    if (!resolution || fields.some((field) => !resolution.fields.includes(field))) return;
    if (sameRecord(storedBefore, cloud)) return resolution.choice;
    if (fields.includes('$record') || !cloud || !resolution.cloud || cloud.collection !== resolution.cloud.collection) {
      return sameRecord(resolution.cloud, cloud) ? resolution.choice : undefined;
    }
    const expected = resolution.cloud.data;
    return fields.every((field) => sameField(field, Reflect.get(expected, field), Reflect.get(cloud.data, field)))
      ? resolution.choice : undefined;
  };

  // Positions are derived when lists are serialized. A neighboring deletion is never an edit to the dish.
  if (storedBefore && ((!after && cloud && differsOnlyByPosition(storedBefore, cloud)) ||
    (!cloud && after && differsOnlyByPosition(storedBefore, after)))) return { next: null };
  if (!storedBefore && after && cloud && differsOnlyByPosition(after, cloud)) return { next: cloud };
  if (after?.collection === 'recipeActivity' && cloud?.collection === 'recipeActivity') {
    const previous = storedBefore?.collection === 'recipeActivity' ? storedBefore.data.viewed : [];
    const viewed = after.data.viewed.filter((id, index) => index === 0 || !previous.includes(id));
    if (viewed.every((id) => cloud.data.viewed.includes(id)) && viewed[0] === cloud.data.viewed[0]) return { next: cloud };
    return { next: { ...after, data: { viewed: [...new Set([...viewed, ...cloud.data.viewed])]
      .slice(0, RECENT_RECIPE_LIMIT) } } };
  }

  const before = storedBefore ?? (after && cloud ? initialRecord(after) : null);
  if (!before || !after || !cloud || cloud.collection === 'pantry' || cloud.collection === 'pantryLots') {
    const fields = ['$record'];
    const choice = useChoice(fields);
    return choice ? { next: choice === 'local' ? after : cloud } : { conflict: true, fields };
  }
  const next = { ...cloud.data };
  const conflicts: string[] = [];
  for (const [key, desired] of Object.entries(after.data)) {
    const previous = Reflect.get(before.data, key);
    if (sameField(key, previous, desired)) continue;
    const current = Reflect.get(cloud.data, key);
    if ((!sameField(key, previous, current) || resolution?.fields.includes(key)) && !sameField(key, desired, current)) {
      if (key === 'position') continue;
      if (!resolution && key === 'hidden' && before.collection === 'recommendationPreferences' &&
        after.collection === 'recommendationPreferences' && cloud.collection === 'recommendationPreferences' &&
        before.data.learnAfter === after.data.learnAfter && before.data.learnAfter === cloud.data.learnAfter &&
        before.data.hidden.every((id) => after.data.hidden.includes(id) && cloud.data.hidden.includes(id))) {
        const hidden = [...new Set([...cloud.data.hidden, ...after.data.hidden])].sort();
        if (hidden.length <= HIDDEN_RECOMMENDATION_LIMIT) {
          Reflect.set(next, key, hidden);
          continue;
        }
      }
      const choice = useChoice([key]);
      if (!choice) conflicts.push(key);
      if (choice !== 'local') continue;
    }
    Reflect.set(next, key, desired);
  }
  return conflicts.length ? { conflict: true, fields: conflicts } : { next: { ...cloud, data: next } as SyncRecord };
}

// Older cloud projections stored a broken-link marker where Firestore had no batch link.
export function repairCachedMenuLinks(snapshots: SnapshotMap, cloud: Readonly<Record<string, SyncRecord | null>>): SnapshotMap {
  const raw = snapshots[PLANNER_STORAGE_KEY];
  if (!raw?.includes(JSON.stringify(INVALID_LEFTOVER_REFERENCE)) ||
      !isCompatibleStoredState(raw, PLANNER_READ_VERSIONS)) return snapshots;
  const version = getStoredVersion(raw);
  if (version === undefined) return snapshots;
  const data = parseStoredState(raw, PLANNER_READ_VERSIONS);
  const identity = (week: string, entryId: unknown, recipeId: unknown) => JSON.stringify([week, entryId, recipeId]);
  const withoutBatch = new Set(Object.values(cloud).flatMap((record) => record?.collection === 'menuEntries' && record.data.leftoverOf === null
    ? [identity(record.data.week, record.data.entryId, record.data.recipeId)] : []));
  if (!withoutBatch.size) return snapshots;

  const repair = (week: unknown, entries: unknown): unknown => {
    if (!isMenuWeek(week) || !Array.isArray(entries)) return entries;
    let changed = false;
    const repaired = entries.map((rawEntry) => {
      const entry = asRecord(rawEntry);
      if (entry.leftoverOf !== INVALID_LEFTOVER_REFERENCE ||
          !withoutBatch.has(identity(week, entry.id, entry.recipeId))) return rawEntry;
      const { leftoverOf: _invalid, ...ordinaryMeal } = entry;
      changed = true;
      return ordinaryMeal;
    });
    return changed ? repaired : entries;
  };

  const menuEntries = repair(data.menuWeek, data.menuEntries);
  const savedWeeks = asRecord(data.savedMenuWeeks);
  const repairedWeeks = Object.entries(savedWeeks).flatMap(([week, value]) => {
    const savedWeek = asRecord(value);
    const entries = repair(week, savedWeek.entries);
    return entries === savedWeek.entries ? [] : [[week, { ...savedWeek, entries }]];
  });
  if (menuEntries === data.menuEntries && !repairedWeeks.length) return snapshots;
  return {
    ...snapshots,
    [PLANNER_STORAGE_KEY]: rawSnapshot({ ...data, menuEntries,
      ...(repairedWeeks.length && { savedMenuWeeks: { ...savedWeeks, ...Object.fromEntries(repairedWeeks) } }),
    }, version),
  };
}

export function projectSnapshots(records: readonly SyncRecord[], previous: SnapshotMap): SnapshotMap {
  const preferences = records.find((record) => record.collection === 'plannerPreferences')?.data;
  const settings = records.find((record) => record.collection === 'settings')?.data;
  const legacyWeek = preferences?.legacyWeek ?? currentMenuWeek();
  const menuWeek = preferences?.activeWeek ?? legacyWeek;
  const weeks = new Map<string, { entries: Array<Record<string, unknown>>; initialized: boolean }>();
  const week = (date: string) => {
    let current = weeks.get(date);
    if (!current) { current = { entries: [], initialized: false }; weeks.set(date, current); }
    return current;
  };
  const entries: Record<string, object> = {};
  const weeklyEntries: Record<string, Record<string, object>> = {};
  const unpricedPurchaseChecks: Record<string, string> = {};
  const customItems: object[] = [];
  const actualPrices: Record<string, object> = {};
  const trips = new Map<string, Extract<SyncRecord, { collection: 'shoppingTrips' }>['data']>();
  const preparedDishes: object[] = [];
  const preparedUses: object[] = [];
  const tripItems = new Map<string, Extract<SyncRecord, { collection: 'shoppingTripItems' }>['data'][]>();
  const activeLots = records.some((record) => record.collection === 'pantryMigration' && record.data.complete);
  const pantryLots: Record<string, unknown> = {};
  const pantryDetails: Record<string, unknown> = {};
  const pantryStock: Record<string, PantryStock> = {};
  const lotDeductions = new Map<string, Extract<SyncRecord, { collection: 'cookingLotDeductions' }>['data'][]>();
  const deductions = new Map<string, Array<{ index: number; amount: number; ingredientId: string; unit: string; stockUnit: string }>>();
  const substitutions = new Map<string, Record<number, string>>();
  const personal: PersonalRecipes = { recipes: {}, profiles: {} };
  const favorites: { recipeId: string; position: number }[] = [];
  const savedRecipes: typeof favorites = [];
  const notes: Record<string, string> = {};
  const exclusions: string[] = [];
  const memberships = new Map<string, { recipeId: string; position: number }[]>();
  const output: SnapshotMap = { ...previous };
  for (const key of Object.keys(output)) if (isCookingKey(key)) delete output[key];
  const subsKey = (date: string | null, entry: string | null, history: string | null, recipe: string | null) =>
    JSON.stringify([date, entry, history, recipe]);
  const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position;
  for (const record of records) {
    switch (record.collection) {
      case 'pantryLots': {
        if (activeLots) pantryLots[record.id] = fromPantryLotRecord(record.id, record.data);
        break;
      }
      case 'pantry': {
        const stored = stock(record.data);
        if (stored) pantryStock[record.id] = stored;
        break;
      }
      case 'pantryDetails': {
        const { quantity, unit, ...details } = record.data;
        pantryDetails[record.id] = { ...details, stock: { quantity, unit } };
        break;
      }
      case 'menuWeeks': week(record.data.week).initialized = record.data.initialized; break;
      case 'shoppingItems': {
        const item = record.data;
        if (item.source === 'custom') {
          customItems.push({ ...item, id: item.localId, checkedId: item.checkToken ?? undefined });
        } else if (item.source === 'unpriced') {
          if (item.checkToken) unpricedPurchaseChecks[item.localId] = item.checkToken;
        } else if (item.pantryId) {
          const target = item.week && item.week !== legacyWeek ? (weeklyEntries[item.week] ??= {}) : entries;
          target[item.pantryId] = { quantity: item.quantity ?? undefined, basis: item.basis ?? undefined, fulfilled: item.fulfilled,
            amount: item.amount !== null && item.unit ? { value: item.amount, unit: item.unit } : undefined,
            checkedQuantity: item.checkedQuantity ?? undefined, checkedUnit: item.checkedUnit ?? undefined,
            checkedId: item.checkToken ?? undefined, checkedOfferId: item.checkedOfferId ?? undefined };
        }
        break;
      }
      case 'shoppingPurchases': {
        const { source, localId, checkToken, basis, priceKopecks, totalKopecks } = record.data;
        actualPrices[`${source}:${localId}`] = { token: checkToken, basis, priceKopecks, totalKopecks };
        break;
      }
      case 'shoppingTrips': trips.set(record.id, record.data); break;
      case 'preparedDishes': preparedDishes.push({ id: record.id, ...record.data }); break;
      case 'preparedDishUses': {
        const { week, ...use } = record.data;
        preparedUses.push({ id: record.id, ...use, menuWeek: week });
        break;
      }
      case 'shoppingTripItems': {
        const list = tripItems.get(record.data.tripId) ?? [];
        list.push(record.data);
        tripItems.set(record.data.tripId, list);
        break;
      }
      case 'substitutions': {
        const { week: date, entryId, historyId, recipeId, ingredientIndex, ruleId } = record.data;
        const key = subsKey(date, entryId, historyId, entryId ? null : recipeId);
        const choices = substitutions.get(key) ?? {};
        choices[ingredientIndex] = ruleId;
        substitutions.set(key, choices);
        break;
      }
      case 'cookingLotDeductions': {
        const list = lotDeductions.get(record.data.historyId) ?? [];
        list.push(record.data);
        lotDeductions.set(record.data.historyId, list);
        break;
      }
      case 'cookingDeductions': {
        const list = deductions.get(record.data.historyId) ?? [];
        list.push(record.data);
        deductions.set(record.data.historyId, list);
        break;
      }
      case 'favorites': favorites.push(record.data); break;
      case 'savedRecipes': savedRecipes.push(record.data); break;
      case 'personalRecipes': {
        const recipe = decodePersonalRecipe(record.data.content, record.data.archived);
        if (recipe) personal.recipes[record.id] = recipe;
        break;
      }
      case 'recipeProfiles': personal.profiles[record.id] = record.data; break;
      case 'recipeNotes': notes[record.id] = record.data.text; break;
      case 'recipeExclusions': exclusions.push(record.id); break;
      case 'collectionRecipes': {
        const members = memberships.get(record.data.collectionId) ?? [];
        members.push(record.data);
        memberships.set(record.data.collectionId, members);
        break;
      }
      case 'cookingProgress': output[record.data.localKey] = record.data.session; break;
    }
  }
  const history = records.flatMap((record) => {
    if (record.collection !== 'cookingHistory') return [];
    const { localId, week: date, entryId, ...data } = record.data;
    return [{ ...data, id: localId, menuWeek: date ?? undefined, menuEntryId: entryId ?? undefined,
      menuSubstitutions: substitutions.get(subsKey(null, null, record.id, data.recipeId)),
      deductions: [
        ...(deductions.get(record.id) ?? []).sort((a, b) => a.index - b.index)
          .map(({ amount, ingredientId, unit, stockUnit }) => ({ value: amount, pantryId: ingredientId, unit, stockUnit })),
        ...(lotDeductions.get(record.id) ?? []).sort((a, b) => a.lotId.localeCompare(b.lotId))
          .map(({ quantity, ingredientId, stockUnit, lotId, remaining }) => {
            const { value, unit } = normalizeStock(quantity, stockUnit);
            return { value: normalizeQuantity(value), pantryId: ingredientId, unit, stockUnit, lotId, remaining };
          }),
      ],
    }];
  }).sort((a, b) => b.cookedAt.localeCompare(a.cookedAt));
  const menuEntries = records.flatMap((record) => record.collection === 'menuEntries' ? [record.data] : [])
    .sort((a, b) => byPosition(a, b) || a.entryId.localeCompare(b.entryId));
  for (const { week: date, entryId, position: _, leftoverOf, ...entry } of menuEntries) {
    week(date).entries.push({ ...entry, id: entryId, ...(leftoverOf !== null && { leftoverOf }),
      substitutions: substitutions.get(subsKey(date, entryId, null, null)) });
  }
  const recipeSubstitutions = Object.fromEntries(records.flatMap((record) => record.collection === 'substitutions' &&
      !record.data.week && !record.data.historyId
    ? [[record.data.recipeId, substitutions.get(subsKey(null, null, null, record.data.recipeId))]] : []));
  const active = week(menuWeek);
  weeks.delete(menuWeek);
  const planner = restorePlanner({ menuWeek, legacyMenuWeek: legacyWeek, menuEntries: active.entries, hasInitializedPlan: active.initialized,
    savedMenuWeeks: Object.fromEntries(weeks), recipeSubstitutions, excludedRecipeIds: exclusions,
    ...(preferences && { activeStep: preferences.activeStep, hasReachedSummary: preferences.summaryReached,
      diners: { adults: preferences.adults, children: preferences.children }, selectedMeals: preferences.meals,
      selectedDays: preferences.days, selectedAppliances: preferences.appliances, hasSelectedAppliances: preferences.hasSelectedAppliances,
      selectedDiet: preferences.diet, selectedVibes: preferences.vibes, selectedAllergens: preferences.allergens,
      selectedDislikes: preferences.disliked, usePantryForPlan: preferences.usePantry, weeklyBudget: preferences.weeklyBudget, menuPreferences: preferences }),
  });
  let priorCart: Record<string, unknown> = {};
  try { priorCart = asRecord(JSON.parse(previous[CART_STORAGE_KEY] ?? '{}').data); } catch { /* Preserved by the local recovery cache. */ }
  const cart = restoreCart({ ...priorCart, selectedStoreId: preferences?.store, entries, weeklyEntries, pantryStock, pantryDetails, pantryLots: activeLots ? pantryLots : null,
    unpricedPurchaseChecks, customItems, cookingHistory: history, actualPrices, preparedDishes, preparedUses,
    // A trip whose item documents have not all arrived yet is left out rather than shown incomplete.
    shoppingTrips: [...trips].flatMap(([id, trip]) => {
      const items = (tripItems.get(id) ?? []).sort((a, b) => a.position - b.position);
      if (items.length !== trip.itemCount || items.some((item, index) => item.position !== index)) return [];
      return [{ id, completedAt: trip.completedAt, purchasedOn: trip.purchasedOn, storeId: trip.store,
        items: items.map(({ source, pantryId, name, category, packages, amount, unit, totalKopecks, transferred }) => ({
          source, pantryId, name, category, packages, amount: amount !== null && unit ? { value: amount, unit } : null, totalKopecks, transferred,
        })) }];
    }) });
  output[CART_STORAGE_KEY] = rawSnapshot(cart, CART_STORAGE_VERSION);
  output[PLANNER_STORAGE_KEY] = rawSnapshot(planner, PLANNER_STORAGE_VERSION);
  output[COOKBOOK_KEY] = rawSnapshot({ favoriteIds: favorites.sort(byPosition).map(({ recipeId }) => recipeId), notes,
    ...(savedRecipes.length > 0 && { libraryIds: savedRecipes.sort(byPosition).map(({ recipeId }) => recipeId) }),
    collections: records.flatMap((record) => record.collection === 'collections' ? [{ id: record.id, ...record.data }] : [])
      .sort(byPosition).map(({ id, name }) => ({ id, name, recipeIds: (memberships.get(id) ?? []).sort(byPosition).map(({ recipeId }) => recipeId) })),
  }, 1);
  if (previous[PERSONAL_RECIPES_KEY] || Object.keys(personal.recipes).length || Object.keys(personal.profiles).length) {
    output[PERSONAL_RECIPES_KEY] = rawSnapshot(personal, 1);
  }
  for (const collection of PERSONAL_COLLECTIONS) {
    const record = records.find((item) => item.collection === collection);
    if (record) output[PERSONAL_KEYS[collection]] = rawSnapshot(record.data, 1);
    else delete output[PERSONAL_KEYS[collection]];
  }
  if (settings) [output[SETTINGS_KEYS[0]], output[SETTINGS_KEYS[1]], output[SETTINGS_KEYS[2]]] =
    [settings.language, settings.theme, settings.shoppingView];
  return output;
}
