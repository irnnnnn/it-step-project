import { isServingCount } from '@/src/lib/domainValidation';
import { restoreSubstitutionChoices, type RecipeSubstitutionChoices } from '@/src/lib/recipeSubstitutions';
import { asRecord, isCompatibleStoredState, parseStoredState, preserveStorageSnapshot, preservesSavedValues, readInteger, reportStorageFailure, userStorage, type UserStorage } from '@/src/lib/localStorage';
import { newInventoryId } from '@/src/lib/inventoryTransactions';
import { withStorageTransaction } from '@/src/lib/storageTransaction';
import type { DemoRecipe, RecipeStep } from '@/src/types/navigation';

/**
 * A kitchen timer. `seconds` is the full duration (it grows when time is added); a running timer stores the wall-clock
 * moment it ends, so background throttling, a locked screen or a reload never loses time.
 * Timers keyed by a step number are that step's own timer; extra timers use a `custom-…` key and name their step.
 */
export type StepTimer = { seconds: number; label?: string; step?: string; alerted?: true } & ({ endsAt: number } | { remainingMs: number });

export interface CookingSession {
  index: number;
  completed: string[];
  servings: number | null;
  finished: boolean;
  timers: Record<string, StepTimer>;
  /** Ingredient positions the cook has already measured out. */
  prepared?: string[];
  muted?: true;
  attemptId?: string;
  substitutions?: RecipeSubstitutionChoices;
}

export const MAX_TIMER_SECONDS = 24 * 3600;
export const MAX_COOKING_TIMERS = 8;
export const MAX_TIMER_LABEL = 40;
const customTimerKey = /^custom-[a-z0-9]{1,24}$/;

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

export function isTimerRunning(timer: StepTimer, now: number): boolean {
  return 'endsAt' in timer && timer.endsAt > now;
}

/** Running timers that have reached zero and have not signalled yet. */
export function dueTimers(timers: Record<string, StepTimer>, now: number): string[] {
  return Object.entries(timers).filter(([, timer]) => 'endsAt' in timer && timer.endsAt <= now && !timer.alerted).map(([id]) => id);
}

export function startTimer(timer: StepTimer, now: number): StepTimer {
  const left = getTimerRemainingMs(timer, now);
  const { alerted: _alerted, ...rest } = withoutState(timer);
  return { ...rest, endsAt: now + (left || timer.seconds * 1000) } as StepTimer;
}

export function pauseTimer(timer: StepTimer, now: number): StepTimer {
  return { ...withoutState(timer), remainingMs: getTimerRemainingMs(timer, now) } as StepTimer;
}

export function resetTimer(timer: StepTimer, seconds = timer.seconds): StepTimer {
  const { alerted: _alerted, ...rest } = withoutState(timer);
  return { ...rest, seconds, remainingMs: seconds * 1000 } as StepTimer;
}

/** Adds time to a timer. A finished timer restarts with the added time; a paused one stays paused. */
export function addTimerTime(timer: StepTimer, addSeconds: number, now: number): StepTimer {
  const left = getTimerRemainingMs(timer, now);
  const add = Math.min(addSeconds, MAX_TIMER_SECONDS - Math.ceil(left / 1000));
  if (add <= 0) return timer;
  const { alerted: _alerted, ...rest } = withoutState(timer);
  if ('endsAt' in timer && left > 0) {
    return { ...rest, seconds: Math.min(MAX_TIMER_SECONDS, timer.seconds + add), endsAt: timer.endsAt + add * 1000 } as StepTimer;
  }
  const remainingMs = left + add * 1000;
  const seconds = Math.min(MAX_TIMER_SECONDS, Math.max(timer.seconds, Math.ceil(remainingMs / 1000)));
  return 'endsAt' in timer ? { ...rest, seconds, endsAt: now + remainingMs } as StepTimer : { ...rest, seconds, remainingMs } as StepTimer;
}

function withoutState(timer: StepTimer) {
  const { endsAt: _endsAt, remainingMs: _remainingMs, ...rest } = timer as StepTimer & { endsAt?: number; remainingMs?: number };
  return rest;
}

export function newCustomTimerId(): string {
  return `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function formatTimer(remainingMs: number): string {
  const total = Math.ceil(remainingMs / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = String(Math.floor(total / 60) % 60).padStart(2, '0');
  const seconds = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${minutes}:${seconds}` : `${minutes}:${seconds}`;
}

export function restoreCookingSession(value: unknown, steps: readonly RecipeStep[], recipeId = '', ingredientCount = 0): CookingSession {
  const saved = asRecord(value);
  const servings = isServingCount(saved.servings) ? saved.servings : null;
  const savedTimers = asRecord(saved.timers);
  const stepIds = new Set(steps.map(({ stepNumber }) => stepNumber));
  const completed = Array.isArray(saved.completed)
    ? [...new Set(saved.completed.filter((id): id is string => typeof id === 'string' && stepIds.has(id)))]
    : [];
  const timers: CookingSession['timers'] = {};
  for (const [id, value] of servings ? Object.entries(savedTimers) : []) {
    if (Object.keys(timers).length >= MAX_COOKING_TIMERS) break;
    const custom = customTimerKey.test(id);
    if (!custom && !stepIds.has(id)) continue;
    const timer = asRecord(value);
    const seconds = readInteger(timer.seconds, 1, MAX_TIMER_SECONDS);
    if (!seconds) continue;
    const step = custom ? timer.step : undefined;
    if (custom && (typeof step !== 'string' || !stepIds.has(step))) continue;
    const label = typeof timer.label === 'string' && timer.label.trim() ? timer.label.trim().slice(0, MAX_TIMER_LABEL) : undefined;
    const meta = { seconds, ...(label ? { label } : {}), ...(custom ? { step: step as string } : {}), ...(timer.alerted === true ? { alerted: true as const } : {}) };
    const endsAt = readInteger(timer.endsAt, 1, Number.MAX_SAFE_INTEGER);
    const remainingMs = readInteger(timer.remainingMs, 0, seconds * 1000);
    if (endsAt !== undefined) timers[id] = { ...meta, endsAt };
    else if (remainingMs !== undefined) timers[id] = { ...meta, remainingMs };
  }
  const prepared = Array.isArray(saved.prepared)
    ? [...new Set(saved.prepared.filter((id): id is string => typeof id === 'string' && /^\d{1,3}$/.test(id) && Number(id) < ingredientCount))]
    : [];
  const finished = Boolean(servings && saved.finished === true && steps.length && completed.length === steps.length);
  return {
    index: finished ? steps.length - 1 : readInteger(saved.index, 0, steps.length - 1) ?? 0,
    completed,
    servings,
    finished,
    timers,
    ...(prepared.length ? { prepared } : {}),
    ...(saved.muted === true ? { muted: true as const } : {}),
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
  const session = restoreCookingSession(original, recipe.steps, recipe.id, recipe.ingredients.length);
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
        ? { ...createCookingSession(servings), attemptId: newInventoryId(), substitutions: choices, ...(saved.muted ? { muted: true as const } : {}) }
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

function mergeChangedList(saved: readonly string[], before: readonly string[], after: readonly string[]) {
  const removed = new Set(before.filter((id) => !after.includes(id)));
  const added = after.filter((id) => !before.includes(id));
  return [...new Set([...saved.filter((id) => !removed.has(id)), ...added])];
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
      const completed = mergeChangedList(saved.completed, before.completed, session.completed);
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
      const prepared = mergeChangedList(saved.prepared ?? [], before.prepared ?? [], session.prepared ?? []);
      if (prepared.length) next.prepared = prepared;
      else delete next.prepared;
      const muted = session.muted !== before.muted ? session.muted : saved.muted;
      if (muted) next.muted = true;
      else delete next.muted;
      if (session.substitutions !== before.substitutions) {
        next.substitutions = mergeChangedEntries(saved.substitutions ?? {}, before.substitutions ?? {}, session.substitutions ?? {});
      }
      saveCookingSession(recipe, next, menuEntryId, keyFor, storage);
    });
  } catch {
    reportStorageFailure(key, 'coordination');
  }
}
