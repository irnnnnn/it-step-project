import { isServingCount } from '@/src/lib/domainValidation';
import { restoreSubstitutionChoices, type RecipeSubstitutionChoices } from '@/src/lib/recipeSubstitutions';
import { asRecord, isCompatibleStoredState, parseStoredState, preserveStorageSnapshot, preservesSavedValues, readInteger, reportStorageFailure, userStorage, type UserStorage } from '@/src/lib/localStorage';
import { newInventoryId } from '@/src/lib/inventoryTransactions';
import { withStorageTransaction } from '@/src/lib/storageTransaction';
import type { DemoRecipe, RecipeStep } from '@/src/types/navigation';

export type StepTimer = { seconds: number } & ({ endsAt: number } | { remainingMs: number });

export interface CookingSession {
  index: number;
  completed: string[];
  servings: number | null;
  finished: boolean;
  timers: Record<string, StepTimer>;
  attemptId?: string;
  substitutions?: RecipeSubstitutionChoices;
}

const durationUnits = String.raw`секунд(?:[аиу])?|хвилин(?:[аиу])?|годин(?:[аиу])?|сек\.|хв\.|год\.`;
const numericDuration = String.raw`(?<![\d.,])(\d+(?:[.,]\d+)?)(?:\s*[-–—]\s*(\d+(?:[.,]\d+)?))?\s*(${durationUnits})(?!\p{L})`;
const singleMinute = String.raw`(?<!\p{L})(?<!останню )(?<!кожну )хвилину(?!\p{L})|(?<!\p{L})близько\s+хвилини(?!\p{L})`;
const instructionDurations = new RegExp(`${numericDuration}|${singleMinute}`, 'gu');

export function createCookingSession(servings: number | null = null): CookingSession {
  return { index: 0, completed: [], servings, finished: false, timers: {} };
}

export function cookingAttemptId(recipe: DemoRecipe, session: CookingSession, menuEntryId?: string): string {
  return session.attemptId ?? storageKey(recipe, menuEntryId);
}

function storageKey({ id, methodLabel }: DemoRecipe, menuEntryId?: string) {
  return `smakota-cooking:${encodeURIComponent(id)}${methodLabel ? `:${encodeURIComponent(methodLabel.en)}` : ''}${menuEntryId ? `:entry:${encodeURIComponent(menuEntryId)}` : ''}`;
}

export function getStepTimerPresets(step: RecipeStep): number[] {
  const recorded = Math.round((step.minutes ?? 0) * 60);
  if (Number.isSafeInteger(recorded) && recorded > 0) return [recorded];

  // Some recipes record durations only in the original instructions. Keep distinct timings and both ends of a range.
  const durations = step.instruction.toLowerCase().matchAll(instructionDurations);
  return [...new Set([...durations].flatMap(([, first, last, unit]) => {
    if (!unit) return [60];
    const multiplier = unit.startsWith('год') ? 3600 : unit.startsWith('хв') ? 60 : 1;
    return [first, last].flatMap((text) => text ? [Math.round(Number(text.replace(',', '.')) * multiplier)] : []);
  }))].filter((seconds) => Number.isSafeInteger(seconds) && seconds > 0);
}

export function getTimerRemainingMs(timer: StepTimer, now: number): number {
  return 'endsAt' in timer ? Math.max(0, Math.min(timer.seconds * 1000, timer.endsAt - now)) : timer.remainingMs;
}

export function formatTimer(remainingMs: number): string {
  const total = Math.ceil(remainingMs / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = String(Math.floor(total / 60) % 60).padStart(2, '0');
  const seconds = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${minutes}:${seconds}` : `${minutes}:${seconds}`;
}

export function restoreCookingSession(value: unknown, steps: readonly RecipeStep[], recipeId = ''): CookingSession {
  const saved = asRecord(value);
  const servings = isServingCount(saved.servings) ? saved.servings : null;
  const savedTimers = asRecord(saved.timers);
  const stepIds = new Set(steps.map(({ stepNumber }) => stepNumber));
  const completed = Array.isArray(saved.completed)
    ? [...new Set(saved.completed.filter((id): id is string => typeof id === 'string' && stepIds.has(id)))]
    : [];
  const timers: CookingSession['timers'] = {};
  for (const step of steps) {
    if (!servings || !Object.hasOwn(savedTimers, step.stepNumber)) continue;
    const timer = asRecord(savedTimers[step.stepNumber]);
    const seconds = readInteger(timer.seconds, 1, Number.MAX_SAFE_INTEGER);
    if (!seconds || !getStepTimerPresets(step).includes(seconds)) continue;
    const endsAt = readInteger(timer.endsAt, 1, Number.MAX_SAFE_INTEGER);
    const remainingMs = readInteger(timer.remainingMs, 0, seconds * 1000);
    if (endsAt !== undefined) timers[step.stepNumber] = { seconds, endsAt };
    else if (remainingMs !== undefined) timers[step.stepNumber] = { seconds, remainingMs };
  }
  const finished = Boolean(servings && saved.finished === true && steps.length && completed.length === steps.length);
  return {
    index: finished ? steps.length - 1 : readInteger(saved.index, 0, steps.length - 1) ?? 0,
    completed,
    servings,
    finished,
    timers,
    ...(saved.substitutions !== undefined ? { substitutions: restoreSubstitutionChoices(recipeId, saved.substitutions) } : {}),
    ...(typeof saved.attemptId === 'string' && saved.attemptId ? { attemptId: saved.attemptId } : {}),
  };
}

const COOKING_VERSIONS = [1];
const unscoped = (key: string) => key;

function readCookingSnapshot(recipe: DemoRecipe, key: string, storage: UserStorage) {
  const read = storage.read(key);
  if (!read.ok) return null;
  const raw = read.value;
  if (!isCompatibleStoredState(raw, COOKING_VERSIONS)) {
    reportStorageFailure(key, 'incompatible');
    return null;
  }
  const original = parseStoredState(raw, COOKING_VERSIONS);
  const session = restoreCookingSession(original, recipe.steps, recipe.id);
  const damaged = !preservesSavedValues(session, original);
  if (damaged) reportStorageFailure(key, 'damaged');
  return { raw, session, damaged };
}

export function loadCookingSession(recipe: DemoRecipe, menuEntryId?: string, keyFor = unscoped, storage = userStorage): CookingSession {
  return readCookingSnapshot(recipe, keyFor(storageKey(recipe, menuEntryId)), storage)?.session ?? createCookingSession();
}

export function saveCookingSession(recipe: DemoRecipe, session: CookingSession, menuEntryId?: string, keyFor = unscoped, storage = userStorage): boolean {
  const key = keyFor(storageKey(recipe, menuEntryId));
  const current = readCookingSnapshot(recipe, key, storage);
  if (!current || (current.damaged && current.raw !== null && !preserveStorageSnapshot(`${key}:backup:v1`, current.raw))) return false;
  const value = JSON.stringify({ version: 1, data: session });
  return current.raw === value || storage.write(key, value);
}

export async function beginCookingAttempt(
  recipe: DemoRecipe,
  current: CookingSession,
  { servings, substitutions, restart, servingsEdited }: {
    servings: number;
    substitutions: RecipeSubstitutionChoices;
    restart: boolean;
    servingsEdited: boolean;
  },
  menuEntryId?: string,
  keyFor = unscoped,
  storage = userStorage,
): Promise<CookingSession | null> {
  if (!isServingCount(servings)) return null;
  const key = keyFor(storageKey(recipe, menuEntryId));
  try {
    return await withStorageTransaction(key, () => {
      const saved = readCookingSnapshot(recipe, key, storage)?.session;
      if (!saved) return null;
      if (cookingAttemptId(recipe, saved, menuEntryId) !== cookingAttemptId(recipe, current, menuEntryId)) return saved;
      const choices = restoreSubstitutionChoices(recipe.id, substitutions);
      const next = restart
        ? { ...createCookingSession(servings), attemptId: newInventoryId(), substitutions: choices }
        : {
          ...saved,
          index: saved.servings === null ? Math.max(0, recipe.steps.findIndex(({ stepNumber }) => !saved.completed.includes(stepNumber))) : saved.index,
          servings: servingsEdited ? servings : saved.servings ?? servings,
          substitutions: saved.substitutions ?? choices,
        };
      return saveCookingSession(recipe, next, menuEntryId, keyFor, storage) ? next : null;
    });
  } catch {
    reportStorageFailure(key, 'coordination');
    return null;
  }
}

function mergeChangedEntries<T>(saved: Record<string, T>, before: Record<string, T>, after: Record<string, T>) {
  if (before === after) return saved;
  const merged = { ...saved };
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[id] === after[id]) continue;
    if (Object.hasOwn(after, id)) merged[id] = after[id];
    else delete merged[id];
  }
  return merged;
}

export async function persistCookingProgress(
  recipe: DemoRecipe, before: CookingSession, session: CookingSession, menuEntryId?: string, keyFor = unscoped, storage = userStorage,
) {
  const key = keyFor(storageKey(recipe, menuEntryId));
  try {
    await withStorageTransaction(key, () => {
      const saved = readCookingSnapshot(recipe, key, storage)?.session;
      if (!saved || cookingAttemptId(recipe, saved, menuEntryId) !== cookingAttemptId(recipe, session, menuEntryId)) return;

      // Apply only this tab's changes, leaving progress from other tabs intact.
      const removed = new Set(before.completed.filter((id) => !session.completed.includes(id)));
      const added = session.completed.filter((id) => !before.completed.includes(id));
      const completed = [...new Set([...saved.completed.filter((id) => !removed.has(id)), ...added])];
      const finished = (session.finished !== before.finished ? session.finished : saved.finished) &&
        completed.length === recipe.steps.length;
      const next: CookingSession = {
        ...saved,
        index: session.index !== before.index ? session.index : saved.index,
        servings: session.servings !== before.servings ? session.servings : saved.servings,
        finished,
        completed,
        timers: mergeChangedEntries(saved.timers, before.timers, session.timers),
      };
      if (session.substitutions !== before.substitutions) {
        next.substitutions = mergeChangedEntries(saved.substitutions ?? {}, before.substitutions ?? {}, session.substitutions ?? {});
      }
      saveCookingSession(recipe, next, menuEntryId, keyFor, storage);
    });
  } catch {
    reportStorageFailure(key, 'coordination');
  }
}
