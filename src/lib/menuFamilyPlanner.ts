import { WEEK_DAYS } from '@/src/data/planner';
import { isServingCount } from '@/src/lib/domainValidation';
import { canUseLeftover, type MealSlot, type MenuEntry } from '@/src/lib/mealPlan';
import type { PantryStock } from '@/src/data/pantryStock';
import type { DatedPantry } from '@/src/lib/groceryRequirements';
import { menuDate } from '@/src/lib/menuWeeks';
import type { WeekDayId } from '@/src/types/supermarket';

type PreparedBatches = ReadonlyMap<string, { recipeId: string; servings: number }>;

const dayOrder = new Map(WEEK_DAYS.map(({ id }, index) => [id, index]));

/** A dish whose batch was marked as cooked by the user. Planning tools never change it. */
export function isCookedEntry(entry: MenuEntry, prepared?: PreparedBatches) {
  return prepared?.get(entry.leftoverOf ?? entry.id)?.recipeId === entry.recipeId;
}

/**
 * The serving count most planned (not yet cooked) dishes use. Leftover meals follow their batch,
 * so they count like separate meals: each meal feeds the household once.
 */
export function dominantMenuServings(entries: readonly MenuEntry[], prepared?: PreparedBatches): number | null {
  const counts = new Map<number, number>();
  for (const entry of entries) {
    if (isCookedEntry(entry, prepared)) continue;
    counts.set(entry.servings, (counts.get(entry.servings) ?? 0) + 1);
  }
  let best: number | null = null;
  for (const [servings, count] of counts) {
    if (best === null || count > counts.get(best)! || (count === counts.get(best)! && servings > best)) best = servings;
  }
  return best;
}

/** IDs of planned dishes that a people-count change would recalculate: those still using the previous common count. */
export function servingsRecalculationCandidates(entries: readonly MenuEntry[], target: number, prepared?: PreparedBatches) {
  const dominant = dominantMenuServings(entries, prepared);
  if (dominant === null || dominant === target) return [];
  return entries.filter((entry) => entry.servings === dominant && !isCookedEntry(entry, prepared)).map(({ id }) => id);
}

/** Sets the servings of the chosen meals. Cooked batches and their portions stay exactly as recorded. */
export function rescaleMenuServings(entries: readonly MenuEntry[], ids: ReadonlySet<string>, servings: number, prepared?: PreparedBatches) {
  if (!isServingCount(servings)) return entries as MenuEntry[];
  let changed = false;
  const next = entries.map((entry) => {
    if (!ids.has(entry.id) || entry.servings === servings || isCookedEntry(entry, prepared)) return entry;
    changed = true;
    return { ...entry, servings };
  });
  return changed ? next : entries as MenuEntry[];
}

export type BatchRemoval = 'with-portions' | 'keep-portions';

/**
 * Removes a cooking entry that feeds later meals.
 * "with-portions" also removes the planned portions. "keep-portions" turns the first portion meal into a separate
 * cooking and relinks the remaining portions to it when the day gap still allows it. Shopping then counts that
 * dish once as a new batch, never twice.
 */
export function removeMenuBatch(entries: readonly MenuEntry[], id: string, mode: BatchRemoval, prepared?: PreparedBatches) {
  const source = entries.find((entry) => entry.id === id);
  if (!source || source.leftoverOf || isCookedEntry(source, prepared)) return entries as MenuEntry[];
  const portions = entries.filter(({ leftoverOf }) => leftoverOf === id)
    .sort((a, b) => dayOrder.get(a.day)! - dayOrder.get(b.day)!);
  if (mode === 'with-portions') {
    const removed = new Set([id, ...portions.map((entry) => entry.id)]);
    return entries.filter((entry) => !removed.has(entry.id));
  }
  const [head, ...rest] = portions;
  const replacements = new Map<string, MenuEntry>();
  if (head) {
    const { leftoverOf: _batch, ...cooking } = head;
    const promoted: MenuEntry = { ...cooking, source: 'manual' };
    replacements.set(head.id, promoted);
    for (const portion of rest) {
      const { leftoverOf: _old, ...independent } = portion;
      replacements.set(portion.id, canUseLeftover(promoted, portion) ? { ...portion, leftoverOf: promoted.id }
        : { ...independent, source: 'manual' });
    }
  }
  return entries.flatMap((entry) => entry.id === id ? [] : [replacements.get(entry.id) ?? entry]);
}

export interface DayClearance {
  entries: MenuEntry[];
  removed: MenuEntry[];
  /** Portions on other days that depended on a batch cooked on the cleared day. */
  linkedElsewhere: MenuEntry[];
  /** Dishes kept because the user already marked them as cooked. */
  keptCooked: MenuEntry[];
}

/** Clears one day. Cooked dishes stay; later portions of removed batches are removed with them, and are listed for confirmation. */
export function clearMenuDay(entries: readonly MenuEntry[], day: WeekDayId, prepared?: PreparedBatches): DayClearance {
  const keptCooked = entries.filter((entry) => entry.day === day && isCookedEntry(entry, prepared));
  const removedIds = new Set(entries.filter((entry) => entry.day === day && !isCookedEntry(entry, prepared)).map(({ id }) => id));
  const linkedElsewhere = entries.filter((entry) => entry.day !== day && entry.leftoverOf && removedIds.has(entry.leftoverOf));
  for (const entry of linkedElsewhere) removedIds.add(entry.id);
  return {
    entries: entries.filter((entry) => !removedIds.has(entry.id)),
    removed: entries.filter((entry) => removedIds.has(entry.id)),
    linkedElsewhere, keptCooked,
  };
}

/** Copies a dish into another slot as an independent cooking. Copying never duplicates a batch link. */
export function copyMenuDish(entries: readonly MenuEntry[], id: string, slot: MealSlot, newId: string): MenuEntry[] {
  const entry = entries.find((item) => item.id === id);
  if (!entry || entries.some((item) => item.id === newId)) return entries as MenuEntry[];
  const { leftoverOf: _batch, pinned: _pinned, ...dish } = entry;
  return [...entries, { ...dish, ...slot, id: newId, source: 'manual', substitutions: { ...entry.substitutions } }];
}

export interface MenuChangeSummary {
  added: number;
  removed: number;
  changed: number;
  kept: number;
}

/** Counts what an automatic or bulk operation would do before the user confirms it. */
export function summarizeMenuChange(before: readonly MenuEntry[], after: readonly MenuEntry[]): MenuChangeSummary {
  const previous = new Map(before.map((entry) => [entry.id, entry]));
  const next = new Map(after.map((entry) => [entry.id, entry]));
  let added = 0;
  let changed = 0;
  let kept = 0;
  for (const [id, entry] of next) {
    const old = previous.get(id);
    if (!old) added++;
    else if (JSON.stringify(old) !== JSON.stringify(entry)) changed++;
    else kept++;
  }
  const removed = [...previous.keys()].filter((id) => !next.has(id)).length;
  return { added, removed, changed, kept };
}

/**
 * Pantry weight per ingredient for the "use pantry" planning mode: 1 when it is in stock,
 * 2 when a usable lot expires before the end of the menu week. Expired lots do not count.
 */
export function pantryPlanningPriority(stock: Readonly<Record<string, PantryStock>>, dated?: DatedPantry) {
  const priority = new Map<string, number>();
  for (const [id, item] of Object.entries(stock)) {
    if (item.quantity === null || item.quantity > 0) priority.set(id, 1);
  }
  if (dated) {
    const lastDay = menuDate(dated.week, 'sun').toISOString().slice(0, 10);
    for (const lot of dated.lots) {
      if (lot.depleted || !lot.ingredientId || !lot.expiresOn) continue;
      if (lot.expiresOn >= dated.today && lot.expiresOn <= lastDay && (lot.stock.quantity === null || lot.stock.quantity > 0)) {
        priority.set(lot.ingredientId, 2);
      }
    }
  }
  return priority;
}
