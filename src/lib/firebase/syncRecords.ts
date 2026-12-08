import { CART_STORAGE_KEY, CART_STORAGE_VERSION, restoreCart } from '@/src/lib/cartStorage';
import { PLANNER_STORAGE_KEY, PLANNER_STORAGE_VERSION, restorePlanner } from '@/src/lib/plannerStorage';
import { asRecord, type UserStorage } from '@/src/lib/localStorage';
import { currentMenuWeek } from '@/src/lib/menuWeeks';
import type { PantryStock } from '@/src/data/pantryStock';
import { previewGuestImport } from './guestImport';
import { stableDigest } from './operations';
import type { SyncCollection, UserRecord } from './userSchema';

export const COOKBOOK_KEY = 'smakota-cookbook';
export const SETTINGS_KEYS = ['smakota-lang', 'smakota-theme', 'smakota-shopping-view'] as const;
export const SYNC_KEYS = [CART_STORAGE_KEY, PLANNER_STORAGE_KEY, COOKBOOK_KEY, ...SETTINGS_KEYS] as readonly string[];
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
    return sameValue(a, b) ? [] : [{ before: a, after: b }];
  });
}

const stock = ({ present, quantity, unit }: Extract<SyncRecord, { collection: 'pantry' }>['data']): PantryStock | null =>
  !present ? null : quantity === null || unit === null ? { quantity: null, unit: null } : { quantity, unit };

export function liveRecord(record: SyncRecord | null): SyncRecord | null {
  return record?.collection === 'pantry' && !record.data.present ? null : record;
}

export function sameRecord(a: SyncRecord | null, b: SyncRecord | null) {
  if (a?.collection === 'pantry' && b?.collection === 'pantry') return a.id === b.id && sameValue(stock(a.data), stock(b.data));
  return sameValue(a, b);
}

export function rebaseRecord(change: RecordChange, cloud: SyncRecord | null, keepLocal = false) {
  const before = liveRecord(change.before);
  const after = liveRecord(change.after);
  if (sameRecord(after, cloud) || sameRecord(before, cloud)) return { next: after };
  // Independent edits to one document may merge. Inventory quantities require a fresh confirmation.
  if (!before || !after || !cloud || cloud.collection === 'pantry') {
    return keepLocal ? { next: after } : { conflict: true } as const;
  }
  const next = { ...cloud.data };
  for (const [key, desired] of Object.entries(after.data)) {
    const previous = Reflect.get(before.data, key);
    if (sameValue(previous, desired)) continue;
    const current = Reflect.get(cloud.data, key);
    if (!keepLocal && !sameValue(previous, current) && !sameValue(desired, current)) return { conflict: true } as const;
    Reflect.set(next, key, desired);
  }
  return { next: { ...cloud, data: next } as SyncRecord };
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
  const pantryDetails: Record<string, unknown> = {};
  const pantryStock: Record<string, PantryStock> = {};
  const deductions = new Map<string, Array<{ index: number; amount: number; ingredientId: string; unit: string; stockUnit: string }>>();
  const substitutions = new Map<string, Record<number, string>>();
  const favorites: { recipeId: string; position: number }[] = [];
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
      case 'substitutions': {
        const { week: date, entryId, historyId, recipeId, ingredientIndex, ruleId } = record.data;
        const key = subsKey(date, entryId, historyId, entryId ? null : recipeId);
        const choices = substitutions.get(key) ?? {};
        choices[ingredientIndex] = ruleId;
        substitutions.set(key, choices);
        break;
      }
      case 'cookingDeductions': {
        const list = deductions.get(record.data.historyId) ?? [];
        list.push(record.data);
        deductions.set(record.data.historyId, list);
        break;
      }
      case 'favorites': favorites.push(record.data); break;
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
      deductions: (deductions.get(record.id) ?? []).sort((a, b) => a.index - b.index)
        .map(({ amount, ingredientId, unit, stockUnit }) => ({ value: amount, pantryId: ingredientId, unit, stockUnit })),
    }];
  }).sort((a, b) => b.cookedAt.localeCompare(a.cookedAt));
  const menuEntries = records.flatMap((record) => record.collection === 'menuEntries' ? [record.data] : []).sort(byPosition);
  for (const { week: date, entryId, position: _, ...entry } of menuEntries) {
    week(date).entries.push({ ...entry, id: entryId, substitutions: substitutions.get(subsKey(date, entryId, null, null)) });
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
  const cart = restoreCart({ ...priorCart, selectedStoreId: preferences?.store, entries, weeklyEntries, pantryStock, pantryDetails,
    unpricedPurchaseChecks, customItems, cookingHistory: history });
  output[CART_STORAGE_KEY] = rawSnapshot(cart, CART_STORAGE_VERSION);
  output[PLANNER_STORAGE_KEY] = rawSnapshot(planner, PLANNER_STORAGE_VERSION);
  output[COOKBOOK_KEY] = rawSnapshot({ favoriteIds: favorites.sort(byPosition).map(({ recipeId }) => recipeId), notes,
    collections: records.flatMap((record) => record.collection === 'collections' ? [{ id: record.id, ...record.data }] : [])
      .sort(byPosition).map(({ id, name }) => ({ id, name, recipeIds: (memberships.get(id) ?? []).sort(byPosition).map(({ recipeId }) => recipeId) })),
  }, 1);
  if (settings) [output[SETTINGS_KEYS[0]], output[SETTINGS_KEYS[1]], output[SETTINGS_KEYS[2]]] =
    [settings.language, settings.theme, settings.shoppingView];
  return output;
}
