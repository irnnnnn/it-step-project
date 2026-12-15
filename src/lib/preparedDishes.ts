import { isEntityId, isServingCount, MAX_SERVINGS } from '@/src/lib/domainValidation';
import { asRecord } from '@/src/lib/localStorage';
import { isPantryDate, isPantryExpired } from '@/src/lib/pantryDetails';
import { isMenuWeek, menuDate } from '@/src/lib/menuWeeks';
import { WEEK_DAYS } from '@/src/data/planner';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import type { WeekDayId } from '@/src/types/supermarket';

/**
 * Cooked food kept for later. A prepared dish never carries ingredients: they were deducted once, when the dish was cooked.
 * Portions leave only through separate use records, so concurrent use on two devices merges instead of overwriting.
 */
export const PREPARED_STORAGE = ['fridge', 'freezer'] as const;
export type PreparedStorage = typeof PREPARED_STORAGE[number];
export const PREPARED_USE_KINDS = ['eaten', 'discarded'] as const;
export type PreparedUseKind = typeof PREPARED_USE_KINDS[number];
export const PREPARED_NAME_LIMIT = 160;
export const PREPARED_DISH_LIMIT = 200;
export const PREPARED_USE_LIMIT = 2000;
/** Menu entries reference a prepared dish through `leftoverOf` with this prefix, so the synced entry shape is unchanged. */
export const PREPARED_REF_PREFIX = 'prepared-';
/**
 * General refrigerator guidance for cooked leftovers, shown separately from the user's own dates. It is never written
 * as an expiry date: food safety depends on the dish, cooling and storage.
 */
export const FRIDGE_CHECK_DAYS = 3;

export interface PreparedDish {
  id: string;
  recipeId: string | null;
  name: string | null;
  /** All portions recorded for this dish, including the ones used since. */
  servings: number;
  cookedOn: string;
  /** Only a date the user entered. */
  expiresOn: string | null;
  storage: PreparedStorage;
  /** The cooking record that deducted the ingredients, when the dish came from cooking in the app. */
  cookingId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PreparedUse {
  /** One user action. Repeating the action with the same ID changes nothing. */
  id: string;
  dishId: string;
  servings: number;
  kind: PreparedUseKind;
  at: string;
  menuWeek: string | null;
  entryId: string | null;
  reversed: boolean;
}

const isoTime = (value: unknown): value is string => typeof value === 'string' &&
  /^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value));

export function preparedDishRef(id: string) {
  return `${PREPARED_REF_PREFIX}${id}`;
}

export function preparedDishIdFromRef(ref: string | undefined): string | null {
  if (!ref?.startsWith(PREPARED_REF_PREFIX)) return null;
  const id = ref.slice(PREPARED_REF_PREFIX.length);
  return isEntityId(id) ? id : null;
}

function cleanName(value: unknown) {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  return name && name.length <= PREPARED_NAME_LIMIT ? name : null;
}

export function restorePreparedDishes(raw: unknown): PreparedDish[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((item): PreparedDish[] => {
    const value = asRecord(item);
    const { id, recipeId, servings, cookedOn, expiresOn, storage, cookingId, createdAt, updatedAt } = value;
    const name = cleanName(value.name);
    if (!isEntityId(id) || seen.has(id) || !isServingCount(servings) || !isPantryDate(cookedOn)) return [];
    const recipe = isEntityId(recipeId) ? recipeId : null;
    if (!recipe && !name) return [];
    seen.add(id);
    return [{
      id, recipeId: recipe, name, servings, cookedOn,
      expiresOn: isPantryDate(expiresOn) && expiresOn >= cookedOn ? expiresOn : null,
      storage: storage === 'freezer' ? 'freezer' : 'fridge',
      cookingId: typeof cookingId === 'string' && cookingId.length > 0 && cookingId.length <= 500 ? cookingId : null,
      createdAt: isoTime(createdAt) ? createdAt : `${cookedOn}T00:00:00.000Z`,
      updatedAt: isoTime(updatedAt) ? updatedAt : `${cookedOn}T00:00:00.000Z`,
    }];
  }).slice(0, PREPARED_DISH_LIMIT);
}

export function restorePreparedUses(raw: unknown): PreparedUse[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((item): PreparedUse[] => {
    const { id, dishId, servings, kind, at, menuWeek, entryId, reversed } = asRecord(item);
    if (!isEntityId(id) || seen.has(id) || !isEntityId(dishId) || !isServingCount(servings) || !isoTime(at) ||
        !PREPARED_USE_KINDS.some((value) => value === kind)) return [];
    seen.add(id);
    const linked = isMenuWeek(menuWeek) && isEntityId(entryId);
    return [{ id, dishId, servings, kind: kind as PreparedUseKind, at, menuWeek: linked ? menuWeek : null,
      entryId: linked ? entryId : null, reversed: reversed === true }];
  }).slice(-PREPARED_USE_LIMIT);
}

export function usedServings(dishId: string, uses: readonly PreparedUse[]) {
  return uses.reduce((sum, use) => sum + (use.dishId === dishId && !use.reversed ? use.servings : 0), 0);
}

export function remainingServings(dish: PreparedDish, uses: readonly PreparedUse[]) {
  return Math.max(0, dish.servings - usedServings(dish.id, uses));
}

const dayMs = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / dayMs);

export type PreparedStatus = 'expired' | 'today' | 'soon' | 'check' | 'ok';

/**
 * expired: past the user's date. today/soon: the user's date is today or within 2 days.
 * check: no date and kept in the fridge longer than general guidance; the user decides.
 */
export function preparedStatus(dish: Pick<PreparedDish, 'expiresOn' | 'cookedOn' | 'storage'>, today: string): PreparedStatus {
  if (dish.expiresOn) {
    if (isPantryExpired(dish.expiresOn, today)) return 'expired';
    const left = daysBetween(today, dish.expiresOn);
    return left === 0 ? 'today' : left <= 2 ? 'soon' : 'ok';
  }
  return dish.storage === 'fridge' && daysBetween(dish.cookedOn, today) > FRIDGE_CHECK_DAYS ? 'check' : 'ok';
}

/** A dish that can be offered for eating or planning on that day: available portions, not past the user's date. */
export function isUsableOn(dish: PreparedDish, day: string) {
  return day >= dish.cookedOn && !isPantryExpired(dish.expiresOn, day);
}

/**
 * A dish can be newly placed into the menu only from today on: food in the fridge cannot be planned
 * into a day that has passed, and a dish expired today must not reappear in yesterday's slots.
 */
export function canPlanPreparedOn(dish: PreparedDish, day: string, today: string) {
  return day >= today && isUsableOn(dish, day);
}

export interface PreparedDishInput {
  id: string;
  recipeId: string | null;
  name: string | null;
  servings: number;
  cookedOn: string;
  expiresOn: string | null;
  storage: PreparedStorage;
  cookingId?: string | null;
}

export function createPreparedDish(input: PreparedDishInput, now: Date): PreparedDish | null {
  const at = now.toISOString();
  const [dish] = restorePreparedDishes([{ ...input, cookingId: input.cookingId ?? null, createdAt: at, updatedAt: at }]);
  if (!dish || (input.expiresOn !== null && dish.expiresOn !== input.expiresOn)) return null;
  return dish;
}

export type PreparedChange = { dishes: PreparedDish[]; uses: PreparedUse[] };

export function addPreparedDish(state: PreparedChange, dish: PreparedDish): PreparedChange | 'duplicate' | null {
  if (state.dishes.some(({ id }) => id === dish.id)) return 'duplicate';
  if (state.dishes.length >= PREPARED_DISH_LIMIT) return null;
  return { ...state, dishes: [dish, ...state.dishes] };
}

/**
 * Edits the details and the portions left. Used portions stay recorded, so the total becomes left + used.
 */
export function editPreparedDish(state: PreparedChange, id: string, patch: Partial<Pick<PreparedDish, 'name' | 'cookedOn' | 'expiresOn' | 'storage'>> & { left?: number }, now: Date): PreparedChange | null {
  const dish = state.dishes.find((item) => item.id === id);
  if (!dish) return null;
  const used = usedServings(id, state.uses);
  const servings = patch.left === undefined ? dish.servings : patch.left + used;
  if (patch.left !== undefined && (!Number.isInteger(patch.left) || patch.left < 0 || !isServingCount(servings))) return null;
  const name = patch.name === undefined ? dish.name : cleanName(patch.name);
  if (typeof patch.name === 'string' && patch.name.trim() && !name) return null;
  const [next] = restorePreparedDishes([{ ...dish, ...patch, name, servings, updatedAt: now.toISOString() }]);
  if (!next || (patch.expiresOn && next.expiresOn !== patch.expiresOn)) return null;
  return { ...state, dishes: state.dishes.map((item) => item.id === id ? next : item) };
}

export interface PreparedUseRequest {
  id: string;
  dishId: string;
  servings: number;
  kind: PreparedUseKind;
  menuWeek?: string | null;
  entryId?: string | null;
}

/** Records eaten or discarded portions. Never more than are left; the same request twice is a duplicate. */
export function recordPreparedUse(state: PreparedChange, request: PreparedUseRequest, now: Date): PreparedChange | 'duplicate' | null {
  if (state.uses.some(({ id }) => id === request.id)) return 'duplicate';
  if (request.entryId && state.uses.some((use) => !use.reversed && use.entryId === request.entryId && use.menuWeek === request.menuWeek)) {
    return 'duplicate';
  }
  const dish = state.dishes.find(({ id }) => id === request.dishId);
  if (!dish || !isEntityId(request.id) || !isServingCount(request.servings) || request.servings > remainingServings(dish, state.uses)) return null;
  const linked = Boolean(request.entryId && request.menuWeek && isMenuWeek(request.menuWeek));
  const use: PreparedUse = { id: request.id, dishId: dish.id, servings: request.servings, kind: request.kind, at: now.toISOString(),
    menuWeek: linked ? request.menuWeek! : null, entryId: linked ? request.entryId! : null, reversed: false };
  return { ...state, uses: [...state.uses, use].slice(-PREPARED_USE_LIMIT) };
}

/** Undoes one use. The portions come back; nothing else changes. */
export function reversePreparedUse(state: PreparedChange, useId: string): PreparedChange | null {
  const use = state.uses.find(({ id }) => id === useId);
  if (!use || use.reversed) return null;
  if (!state.dishes.some(({ id }) => id === use.dishId)) return null;
  return { ...state, uses: state.uses.map((item) => item.id === useId ? { ...item, reversed: true } : item) };
}

/** Removes a dish record only when no portion of it was ever used; otherwise portions are written off instead. */
export function removePreparedDish(state: PreparedChange, id: string): PreparedChange | null {
  if (!state.dishes.some((dish) => dish.id === id)) return null;
  if (state.uses.some((use) => use.dishId === id && !use.reversed)) return null;
  return { dishes: state.dishes.filter((dish) => dish.id !== id), uses: state.uses.filter((use) => use.dishId !== id) };
}

/** Planned menu meals that use a prepared dish and have not been marked as eaten. */
export interface PlannedPreparedMeal {
  week: string;
  entryId: string;
  day: WeekDayId;
  servings: number;
  dishId: string;
}

export function plannedPreparedMeals(weeks: Readonly<Record<string, readonly { id: string; day: WeekDayId; servings: number; leftoverOf?: string }[]>>) {
  const meals: PlannedPreparedMeal[] = [];
  for (const [week, entries] of Object.entries(weeks)) {
    for (const entry of entries) {
      const dishId = preparedDishIdFromRef(entry.leftoverOf);
      if (dishId) meals.push({ week, entryId: entry.id, day: entry.day, servings: entry.servings, dishId });
    }
  }
  return meals;
}

function consumedEntry(uses: readonly PreparedUse[], week: string, entryId: string) {
  return uses.some((use) => !use.reversed && use.menuWeek === week && use.entryId === entryId);
}

/** Portions of a dish reserved by planned meals that are not eaten yet, optionally ignoring one week or one entry. */
export function reservedServings(dishId: string, meals: readonly PlannedPreparedMeal[], uses: readonly PreparedUse[],
  except?: { week: string; entryId?: string }) {
  return meals.reduce((sum, meal) => sum + (meal.dishId === dishId && !consumedEntry(uses, meal.week, meal.entryId) &&
    !(except && meal.week === except.week && (!except.entryId || meal.entryId === except.entryId)) ? meal.servings : 0), 0);
}

export function preparedDishTitle(dish: Pick<PreparedDish, 'name' | 'recipeId'>, catalog: ReadonlyMap<string, Pick<PlannerRecipe, 'title' | 'english'>>, language: 'uk' | 'en') {
  const recipe = dish.recipeId ? catalog.get(dish.recipeId) : undefined;
  return dish.name ?? (recipe ? (language === 'uk' ? recipe.title : recipe.english.title) : '');
}

/** A minimal recipe shape so a hand-entered dish can appear in the menu. It has no ingredients and no nutrition. */
export function preparedPlaceholderRecipe(dish: PreparedDish, englishName?: string): PlannerRecipe {
  const title = dish.name ?? '';
  return {
    id: preparedDishRef(dish.id), title, imageAlt: title, shortDescription: '', category: 'Обід', imageSrc: '', aspectClassName: '',
    columnClassName: '', cookingTimeMinutes: 0, baseServings: 1, ingredients: [], nutrition: null,
    english: { title: englishName ?? title, imageAlt: englishName ?? title, shortDescription: '', ingredients: [] },
    origin: 'home', difficulty: 'easy', dishType: 'main', meals: ['breakfast', 'lunch', 'dinner', 'snack'], diets: [], vibes: [],
    allergens: [], dislikableIngredients: [], appliances: [], pantryIds: [],
  };
}

/** Prepared dishes as menu sources for one week: what may still be planned, and on which days. */
export interface PreparedMenuSource {
  dishId: string;
  recipe: PlannerRecipe;
  /** True when the recipe comes from the catalog and dietary restrictions apply to it. */
  catalogRecipe: boolean;
  /** Portions this week's unconsumed meals may use in total. */
  available: number;
  days: ReadonlySet<WeekDayId>;
  consumedEntryIds: ReadonlySet<string>;
}

export function preparedMenuSources(dishes: readonly PreparedDish[], uses: readonly PreparedUse[], meals: readonly PlannedPreparedMeal[],
  week: string, catalog: ReadonlyMap<string, PlannerRecipe>) {
  const sources = new Map<string, PreparedMenuSource>();
  for (const dish of dishes) {
    const catalogRecipe = dish.recipeId ? catalog.get(dish.recipeId) : undefined;
    const days = new Set(WEEK_DAYS.filter(({ id }) => isUsableOn(dish, menuDate(week, id).toISOString().slice(0, 10))).map(({ id }) => id));
    const consumedEntryIds = new Set(uses.filter((use) => !use.reversed && use.dishId === dish.id && use.menuWeek === week && use.entryId)
      .map(({ entryId }) => entryId!));
    sources.set(preparedDishRef(dish.id), {
      dishId: dish.id, recipe: catalogRecipe ?? preparedPlaceholderRecipe(dish), catalogRecipe: Boolean(catalogRecipe),
      available: Math.max(0, remainingServings(dish, uses) - reservedServings(dish.id, meals, uses, { week })), days, consumedEntryIds,
    });
  }
  return sources;
}

export function clampServings(value: number) {
  return Math.min(MAX_SERVINGS, Math.max(1, Math.round(value)));
}

type PlanWeeks = { menuWeek: string; menuEntries: readonly PlannedEntry[]; savedMenuWeeks: Readonly<Record<string, { entries: readonly PlannedEntry[] }>> };
type PlannedEntry = { id: string; day: WeekDayId; servings: number; leftoverOf?: string };

/** Every week's entries, the open week taken from the live menu. */
export function plannerWeeks(plan: PlanWeeks): Record<string, readonly PlannedEntry[]> {
  return { ...Object.fromEntries(Object.entries(plan.savedMenuWeeks).map(([week, { entries }]) => [week, entries])), [plan.menuWeek]: plan.menuEntries };
}

/** The cooking form's optional request to keep part of the batch. */
export interface CookingLeftover {
  id: string;
  servings: number;
  storage: PreparedStorage;
  expiresOn: string | null;
}

/** Ready portions of a catalog recipe that can still be eaten today without breaking a planned meal. */
export interface ReadyLeftover {
  servings: number;
  cookedOn: string;
  expiresOn: string | null;
}

/**
 * Prepared dishes worth recommending today. Excluded: hand-entered dishes (no recipe to check against restrictions), dishes past
 * the user's date, fridge dishes without a date kept longer than general guidance, and portions already reserved by the menu.
 */
export function readyLeftovers(dishes: readonly PreparedDish[], uses: readonly PreparedUse[], meals: readonly PlannedPreparedMeal[], today: string) {
  const ready = new Map<string, ReadyLeftover>();
  for (const dish of dishes) {
    const status = preparedStatus(dish, today);
    if (!dish.recipeId || status === 'expired' || status === 'check' || !isUsableOn(dish, today)) continue;
    const free = remainingServings(dish, uses) - reservedServings(dish.id, meals, uses);
    if (free < 1) continue;
    const previous = ready.get(dish.recipeId);
    ready.set(dish.recipeId, previous ? {
      servings: previous.servings + free,
      cookedOn: previous.cookedOn < dish.cookedOn ? previous.cookedOn : dish.cookedOn,
      expiresOn: [previous.expiresOn, dish.expiresOn].filter((date): date is string => date !== null).sort()[0] ?? null,
    } : { servings: free, cookedOn: dish.cookedOn, expiresOn: dish.expiresOn });
  }
  return ready;
}
