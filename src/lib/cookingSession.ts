import { asRecord, readInteger, readStoredState, writeStoredState } from '@/src/lib/localStorage';
import type { DemoRecipe, RecipeStep } from '@/src/types/navigation';

export type StepTimer = { seconds: number } & ({ endsAt: number } | { remainingMs: number });

export interface CookingSession {
  index: number;
  completed: string[];
  servings: number | null;
  finished: boolean;
  timers: Record<string, StepTimer>;
  attemptId?: string;
}

const durationUnits = String.raw`секунд(?:[аиу])?|хвилин(?:[аиу])?|годин(?:[аиу])?|сек\.|хв\.|год\.`;
const numericDuration = String.raw`(?<![\d.,])(\d+(?:[.,]\d+)?)(?:\s*[-–—]\s*(\d+(?:[.,]\d+)?))?\s*(${durationUnits})(?!\p{L})`;
const singleMinute = String.raw`(?<!\p{L})(?<!останню )(?<!кожну )хвилину(?!\p{L})|(?<!\p{L})близько\s+хвилини(?!\p{L})`;
const instructionDurations = new RegExp(`${numericDuration}|${singleMinute}`, 'gu');

export function createCookingSession(servings: number | null = null): CookingSession {
  return { index: 0, completed: [], servings, finished: false, timers: {} };
}

export function cookingAttemptId(recipe: DemoRecipe, session: CookingSession): string {
  return session.attemptId ?? storageKey(recipe);
}

function storageKey({ id, methodLabel }: DemoRecipe) {
  return `smakota-cooking:${encodeURIComponent(id)}${methodLabel ? `:${encodeURIComponent(methodLabel.en)}` : ''}`;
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

export function restoreCookingSession(value: unknown, steps: readonly RecipeStep[]): CookingSession {
  const saved = asRecord(value);
  const servings = readInteger(saved.servings, 1, Number.MAX_SAFE_INTEGER) ?? null;
  const savedTimers = asRecord(saved.timers);
  const selected = new Set(Array.isArray(saved.completed) ? saved.completed : []);
  const completed = steps.filter(({ stepNumber }) => selected.has(stepNumber)).map(({ stepNumber }) => stepNumber);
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
    ...(typeof saved.attemptId === 'string' && saved.attemptId ? { attemptId: saved.attemptId } : {}),
  };
}

export function loadCookingSession(recipe: DemoRecipe): CookingSession {
  return restoreCookingSession(readStoredState(storageKey(recipe)), recipe.steps);
}

export function saveCookingSession(recipe: DemoRecipe, session: CookingSession): void {
  writeStoredState(storageKey(recipe), session);
}
