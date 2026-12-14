import {
  BUDGET_MAX, BUDGET_MIN, COMMON_DISLIKES, DIET_STYLES, STORED_KITCHEN_APPLIANCES, MAJOR_ALLERGENS,
  MAX_DINERS_PER_GROUP, MEAL_OPTIONS, PLANNER_STEPS, RECIPE_VIBES, WEEK_DAYS,
} from '@/src/data/planner';
import { PANTRY_UNITS, isPantryQuantity } from '@/src/data/pantryStock';
import { isBoundedInteger, isEntityId, MAX_BASE_QUANTITY, MAX_INGREDIENTS, MAX_PACKAGES, MAX_SERVINGS } from '@/src/lib/domainValidation';
import { MENU_DIFFICULTY, MENU_MODES, MENU_TIME_LIMITS, type MenuPreferences } from '@/src/lib/menuPreferences';
import { isPantryLotId, readPantryLot } from '@/src/lib/pantryLots';
import { isPantryDate } from '@/src/lib/pantryDetails';
import { isCompatibleStoredState } from '@/src/lib/localStorage';
import { isMenuWeek } from '@/src/lib/menuWeeks';
import { MAX_KOPECKS, PRICE_BASES, PURCHASE_SOURCES, TRIP_ITEM_LIMIT } from '@/src/lib/shoppingTrips';
import { PREPARED_NAME_LIMIT, PREPARED_STORAGE, PREPARED_USE_KINDS } from '@/src/lib/preparedDishes';
import { CUISINE_LIMIT, FOOD_FAVORITE_LIMIT, HIDDEN_RECOMMENDATION_LIMIT, NUTRITION_GOALS, PERSONAL_COLLECTIONS, PERSONAL_KEYS, RECENT_RECIPE_LIMIT, RECOMMENDED_DISH_TYPES, STORES } from '@/src/lib/accountOptions';

import { decodePersonalRecipe, isPersonalRecipeId, MAX_PERSONAL_RECIPE_SIZE, RECIPE_TAG_LIMIT, RECIPE_TAG_LENGTH } from '@/src/lib/personalRecipes';

export const USER_SCHEMA_VERSION = 1;
export const PAGE_LIMIT = 50;
export const STOCK_BATCH_LIMIT = 8;
export const ATOMIC_STOCK_LIMIT = STOCK_BATCH_LIMIT * 2;

export const SIGNAL_COLLECTIONS = ['settings', 'plannerPreferences', 'menuWeeks', 'menuEntries', 'pantry', 'pantryDetails',
  'shoppingLists', 'shoppingItems', 'favorites', 'collections', 'collectionRecipes', 'recipeNotes', 'recipeExclusions',
  'cookingHistory', 'cookingDeductions', 'substitutions', 'cookingProgress'] as const;
export type SignalCollection = typeof SIGNAL_COLLECTIONS[number];
export const LOT_COLLECTIONS = ['pantryMigration', 'pantryLots', 'cookingLotDeductions'] as const;
export const COOKBOOK_COLLECTIONS = ['personalRecipes', 'recipeProfiles', 'savedRecipes'] as const;
/** Shopping spending and history. They share the shoppingItems signal so the signal document keeps its shape for older clients. */
export const PURCHASE_COLLECTIONS = ['shoppingPurchases', 'shoppingTrips', 'shoppingTripItems'] as const;
/** Cooked food kept for later. They share the cookingHistory signal so the signal document keeps its shape for older clients. */
export const PREPARED_COLLECTIONS = ['preparedDishes', 'preparedDishUses'] as const;
export const SYNC_COLLECTIONS = [...SIGNAL_COLLECTIONS, ...PERSONAL_COLLECTIONS, ...LOT_COLLECTIONS, ...COOKBOOK_COLLECTIONS, ...PURCHASE_COLLECTIONS,
  ...PREPARED_COLLECTIONS];
export function isCookbookCollection(name: SyncCollection): name is typeof COOKBOOK_COLLECTIONS[number] {
  return COOKBOOK_COLLECTIONS.some((collection) => collection === name);
}
/** Collections added after the first rules deployment: their first read tolerates older deployed rules. */
export function isLateCollection(name: SyncCollection): boolean {
  return isCookbookCollection(name) || PURCHASE_COLLECTIONS.some((collection) => collection === name) ||
    PREPARED_COLLECTIONS.some((collection) => collection === name);
}
export function isLotCollection(name: SyncCollection): boolean {
  return LOT_COLLECTIONS.some((collection) => collection === name);
}
export type SyncCollection = typeof SYNC_COLLECTIONS[number];
export const SINGLETON_COLLECTIONS = ['settings', 'plannerPreferences', 'syncSignals', 'pantryMigration', ...PERSONAL_COLLECTIONS] as const;
export function isSingletonCollection(collection: UserCollection): collection is typeof SINGLETON_COLLECTIONS[number] {
  return (SINGLETON_COLLECTIONS as readonly UserCollection[]).includes(collection);
}
export function signalCollection(collection: SyncCollection): SignalCollection {
  // Settings are one revision group so older clients can continue reading the same signal shape.
  if (collection === 'pantryLots' || collection === 'pantryMigration') return 'pantryDetails';
  if (collection === 'cookingLotDeductions') return 'cookingDeductions';
  if ((PURCHASE_COLLECTIONS as readonly string[]).includes(collection)) return 'shoppingItems';
  if ((PREPARED_COLLECTIONS as readonly string[]).includes(collection)) return 'cookingHistory';
  if (isCookbookCollection(collection)) return 'collections';
  return Object.hasOwn(PERSONAL_KEYS, collection) ? 'settings' : collection as SignalCollection;
}

interface Field<T> {
  accepts(value: unknown): value is T;
  rule(expression: string): string;
}

function field<T>(accepts: (value: unknown) => boolean, rule: (expression: string) => string): Field<T> {
  return { accepts: (value): value is T => accepts(value), rule };
}

const boolean = field<boolean>((value) => typeof value === 'boolean', (x) => `${x} is bool`);
const id = field<string>(isEntityId, (x) => `entityId(${x})`);
const lotId = field<string>(isPantryLotId, (x) => `lotId(${x})`);
const digest = field<string>((v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v), (x) => `digest(${x})`);
const week = field<string>(isMenuWeek, (x) => `weekKey(${x})`);
const isoPattern = '^20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$';
const pantryDate = field<string>(isPantryDate, (x) =>
  `${x} is string && ${x}.matches('^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$')`);
const isoTime = field<string>((v) => typeof v === 'string' && new RegExp(isoPattern).test(v) && Number.isFinite(Date.parse(v)),
  (x) => `${x} is string && ${x}.matches('${isoPattern}')`);

function text(max: number, min = 0) {
  return field<string>((v) => typeof v === 'string' && v.length >= min && v.length <= max,
    (x) => `${x} is string && ${x}.size() >= ${min} && ${x}.size() <= ${max}`);
}

function integer(min: number, max: number) {
  return field<number>((v) => isBoundedInteger(v, min, max), (x) => `${x} is int && ${x} >= ${min} && ${x} <= ${max}`);
}

const quantity = field<number>((v) => isPantryQuantity(v),
  (x) => `${x} is number && ${x} > 0 && ${x} <= ${MAX_BASE_QUANTITY}`);

function choice<const T extends string | number>(values: readonly T[]) {
  return field<T>((v) => values.some((value) => value === v), (x) => `${x} in ${JSON.stringify(values)}`);
}

function choices<const T extends string>(values: readonly T[]) {
  return field<T[]>((v) => Array.isArray(v) && new Set(v).size === v.length && v.every(choice(values).accepts),
    (x) => `${x} is list && ${x}.size() <= ${values.length} && ${x}.toSet().size() == ${x}.size() && ${x}.hasOnly(${JSON.stringify(values)})`);
}

function nullable<T>(spec: Field<T>) {
  return field<T | null>((v) => v === null || spec.accepts(v), (x) => `${x} == null || (${spec.rule(x)})`);
}

const stockIds = field<string[]>((v) => Array.isArray(v) && v.length >= 1 && v.length <= STOCK_BATCH_LIMIT &&
  new Set(v).size === v.length && v.every(isEntityId), (x) => `${x} is list && ${x}.size() >= 1 && ${x}.size() <= ${STOCK_BATCH_LIMIT}
    && ${x}.toSet().size() == ${x}.size()
    && ${Array.from({ length: STOCK_BATCH_LIMIT }, (_, i) => `(${x}.size() <= ${i} || entityId(${x}[${i}]))`).join(' && ')}`);

const ids = <T extends string>(options: readonly { id: T }[]) => options.map(({ id: value }) => value);

function boundedList<T>(spec: Field<T>, limit: number) {
  return field<T[]>((value) => Array.isArray(value) && value.length <= limit && new Set(value).size === value.length &&
    value.every(spec.accepts), (x) => [
    `${x} is list`, `${x}.size() <= ${limit}`, `${x}.toSet().size() == ${x}.size()`,
    ...Array.from({ length: limit }, (_, i) => `(${x}.size() <= ${i} || (${spec.rule(`${x}[${i}]`)}))`),
  ].join(' && '));
}

const cuisine = field<string>((value) => typeof value === 'string' && /^(?:[A-Z]{2}|home|central_asia|maghreb|levant|balkans|australia_new_zealand)$/.test(value),
  (x) => `${x} is string && ${x}.matches('^([A-Z]{2}|home|central_asia|maghreb|levant|balkans|australia_new_zealand)$')`);
const weekOrNull = nullable(week);
const pantryUnit = choice(Object.keys(PANTRY_UNITS) as (keyof typeof PANTRY_UNITS)[]);
const position = integer(0, 100000);
const baseUnit = choice(['g', 'ml', 'piece']);
const purchaseCategory = choice(['Овочі та зелень', 'Фрукти та ягоди', 'М’ясо, птиця та риба', 'Молочні продукти та яйця',
  'Хліб та випічка', 'Бакалія та крупи', 'Олії, соуси та спеції', 'Заморожені продукти', 'Інше']);

export const userFields = {
  syncSignals: {
    versions: field<Record<SignalCollection, number>>((value) => {
      if (!value || typeof value !== 'object') return false;
      const versions = value as Record<string, unknown>;
      return Object.keys(versions).length === SIGNAL_COLLECTIONS.length &&
        SIGNAL_COLLECTIONS.every((key) => integer(0, 2147483647).accepts(versions[key]));
    }, (x) => [
      `${x} is map`, `exact(${x}, ${JSON.stringify(SIGNAL_COLLECTIONS)})`,
      ...SIGNAL_COLLECTIONS.map((key) => integer(0, 2147483647).rule(`${x}.${key}`)),
    ].join(' && ')),
  },
  cookingProgress: { localKey: text(750, 17), session: text(64000, 2) },
  profiles: { displayName: text(120) },
  foodPreferences: {
    favorites: boundedList(id, FOOD_FAVORITE_LIMIT), avoidedIngredients: boundedList(id, FOOD_FAVORITE_LIMIT), cuisines: boundedList(cuisine, CUISINE_LIMIT),
    disliked: choices(ids(COMMON_DISLIKES)), allergens: choices(ids(MAJOR_ALLERGENS)),
    diet: nullable(choice(ids(DIET_STYLES))), appliances: nullable(choices(ids(STORED_KITCHEN_APPLIANCES))),
    maxMinutes: nullable(choice(MENU_TIME_LIMITS)), maxDifficulty: nullable(choice(Object.keys(MENU_DIFFICULTY) as MenuPreferences['maxDifficulty'][])),
  },
  nutritionGoals: {
    goal: nullable(choice(NUTRITION_GOALS)), kcal: nullable(integer(1, 20000)),
    proteinG: nullable(integer(1, 2000)), fatG: nullable(integer(1, 2000)), carbsG: nullable(integer(1, 2000)),
  },
  householdDefaults: {
    adults: nullable(integer(0, MAX_DINERS_PER_GROUP)), children: nullable(integer(0, MAX_DINERS_PER_GROUP)),
    servings: nullable(integer(1, MAX_SERVINGS)), mealsPerDay: nullable(integer(1, MEAL_OPTIONS.length)),
    meals: choices(ids(MEAL_OPTIONS)), cookDays: nullable(integer(1, 7)), useLeftovers: nullable(boolean),
  },
  shoppingPreferences: {
    budget: nullable(integer(BUDGET_MIN, BUDGET_MAX)), store: nullable(choice(STORES)),
    priorities: choices(STORES), mode: nullable(choice(MENU_MODES)),
  },
  appPreferences: { systemTheme: boolean, recommendations: boolean, avatar: choice(['provider', 'initials']) },
  recipeActivity: { viewed: boundedList(id, RECENT_RECIPE_LIMIT) },
  recommendationPreferences: { hidden: boundedList(id, HIDDEN_RECOMMENDATION_LIMIT),
    learnAfter: nullable(isoTime), dishTypes: choices(RECOMMENDED_DISH_TYPES), dishBudget: nullable(integer(1, BUDGET_MAX)) },
  settings: { language: choice(['uk', 'en']), theme: choice(['light', 'dark']), shoppingView: choice(['overview', 'store']) },
  plannerPreferences: {
    activeStep: choice(ids(PLANNER_STEPS)), summaryReached: boolean, activeWeek: week, legacyWeek: week,
    adults: integer(0, MAX_DINERS_PER_GROUP), children: integer(0, MAX_DINERS_PER_GROUP),
    meals: choices(ids(MEAL_OPTIONS)), days: choices(ids(WEEK_DAYS)), appliances: choices(ids(STORED_KITCHEN_APPLIANCES)),
    hasSelectedAppliances: boolean, diet: choice(ids(DIET_STYLES)), vibes: choices(ids(RECIPE_VIBES)),
    allergens: choices(ids(MAJOR_ALLERGENS)), disliked: choices(ids(COMMON_DISLIKES)), usePantry: boolean,
    weeklyBudget: integer(BUDGET_MIN, BUDGET_MAX), store: nullable(choice(STORES)),
    mode: choice(MENU_MODES), useLeftovers: boolean, maxMinutes: choice(MENU_TIME_LIMITS),
    maxDifficulty: choice(Object.keys(MENU_DIFFICULTY) as MenuPreferences['maxDifficulty'][]),
  },
  menuWeeks: { week, initialized: boolean },
  menuEntries: { week, entryId: id, recipeId: id, day: choice(ids(WEEK_DAYS)), meal: choice(ids(MEAL_OPTIONS)),
    servings: integer(1, MAX_SERVINGS), source: nullable(choice(['automatic', 'manual'])), pinned: boolean, leftoverOf: nullable(id), position },
  pantryMigration: { count: integer(0, 2147483647), fingerprint: digest, complete: boolean,
    stockVersion: integer(0, 2147483647), detailsVersion: integer(0, 2147483647) },
  pantryLots: { ingredientId: nullable(id), name: nullable(text(160, 1)), customProductId: nullable(lotId), quantity: nullable(quantity),
    unit: nullable(pantryUnit), acquiredOn: nullable(pantryDate), expiresOn: nullable(pantryDate), openedOn: nullable(pantryDate),
    createdAt: nullable(isoTime), updatedAt: nullable(isoTime), note: nullable(text(500)), depleted: boolean },
  cookingLotDeductions: { historyId: digest, lotId, ingredientId: id, quantity, remaining: nullable(quantity), stockUnit: pantryUnit },
  lotOperations: { kind: choice(['adjust', 'purchase', 'cook', 'undo-cook', 'import']), fingerprint: digest },
  pantry: { present: boolean, quantity: nullable(quantity), unit: nullable(pantryUnit), lastOperationId: digest },
  pantryDetails: { ingredientId: nullable(id), name: nullable(text(160, 1)), quantity: nullable(quantity),
    unit: nullable(pantryUnit), expiresOn: nullable(pantryDate), openedOn: nullable(pantryDate) },
  shoppingLists: { week },
  shoppingItems: {
    week: weekOrNull, localId: text(320, 1), source: choice(['store', 'custom', 'unpriced']),
    pantryId: nullable(id), name: nullable(text(400, 1)), category: nullable(purchaseCategory),
    quantity: nullable(integer(0, MAX_PACKAGES)), amount: nullable(quantity), unit: nullable(baseUnit),
    checked: boolean, checkedQuantity: nullable(integer(1, MAX_PACKAGES)), checkedUnit: nullable(text(80, 1)),
    checkedOfferId: nullable(text(320, 1)), checkToken: nullable(text(320, 1)), basis: nullable(text(80, 1)), fulfilled: boolean,
  },
  shoppingPurchases: { source: choice(PURCHASE_SOURCES), localId: text(320, 1), checkToken: text(320, 1),
    basis: choice(PRICE_BASES), priceKopecks: integer(0, MAX_KOPECKS), totalKopecks: integer(0, MAX_KOPECKS) },
  shoppingTrips: { completedAt: isoTime, purchasedOn: nullable(pantryDate), store: nullable(choice(STORES)),
    itemCount: integer(1, TRIP_ITEM_LIMIT) },
  shoppingTripItems: { tripId: digest, position: integer(0, TRIP_ITEM_LIMIT - 1), source: choice(PURCHASE_SOURCES),
    pantryId: nullable(id), name: text(400, 1), category: nullable(text(80, 1)), packages: nullable(integer(1, MAX_PACKAGES)),
    amount: nullable(quantity), unit: nullable(baseUnit), totalKopecks: nullable(integer(0, MAX_KOPECKS)), transferred: boolean },
  favorites: { recipeId: id, position },
  savedRecipes: { recipeId: id, position },
  collections: { name: text(160, 1), position },
  collectionRecipes: { collectionId: id, recipeId: id, position },
  recipeNotes: { recipeId: id, text: text(12_000, 1) },
  personalRecipes: { content: text(MAX_PERSONAL_RECIPE_SIZE, 2), archived: boolean },
  recipeProfiles: { tags: boundedList(text(RECIPE_TAG_LENGTH, 1), RECIPE_TAG_LIMIT), rating: nullable(integer(1, 5)) },
  recipeExclusions: { recipeId: id },
  cookingHistory: { localId: text(500, 1), recipeId: id, cookedAt: isoTime, servings: integer(1, MAX_SERVINGS),
    rating: nullable(integer(1, 5)), note: text(12_000), reversed: boolean, week: weekOrNull, entryId: nullable(id) },
  cookingDeductions: { historyId: digest, index: integer(0, MAX_INGREDIENTS - 1), ingredientId: id,
    amount: quantity, unit: baseUnit, stockUnit: pantryUnit },
  substitutions: { recipeId: id, ingredientIndex: integer(0, MAX_INGREDIENTS - 1), ruleId: id,
    week: weekOrNull, entryId: nullable(id), historyId: nullable(digest) },
  inventoryOperations: { kind: choice(['adjust', 'purchase', 'cook', 'undo-cook', 'import']), fingerprint: digest, stockIds },
  preparedDishes: { recipeId: nullable(id), name: nullable(text(PREPARED_NAME_LIMIT, 1)), servings: integer(1, MAX_SERVINGS),
    cookedOn: pantryDate, expiresOn: nullable(pantryDate), storage: choice(PREPARED_STORAGE), cookingId: nullable(text(500, 1)),
    createdAt: isoTime, updatedAt: isoTime },
  preparedDishUses: { dishId: id, servings: integer(1, MAX_SERVINGS), kind: choice(PREPARED_USE_KINDS), at: isoTime,
    week: weekOrNull, entryId: nullable(id), reversed: boolean },
} as const;

export type UserCollection = keyof typeof userFields;
export type UserPayload<C extends UserCollection> = {
  -readonly [K in keyof typeof userFields[C]]: typeof userFields[C][K] extends Field<infer V> ? V : never
};
export type EditableCollection = Exclude<UserCollection, 'pantry' | 'inventoryOperations' | 'lotOperations' | 'pantryMigration' | 'pantryLots' | 'cookingLotDeductions'>;
export type PagedCollection = Exclude<UserCollection, typeof SINGLETON_COLLECTIONS[number]>;
export type UserRecord = { [C in UserCollection]: { collection: C; id: string; data: UserPayload<C> } }[UserCollection];

export function isUserCollection(value: unknown): value is UserCollection {
  return typeof value === 'string' && Object.hasOwn(userFields, value);
}

export function isOwnUid(uid: unknown): uid is string {
  return typeof uid === 'string' && uid.length > 0 && uid.length <= 128 && !uid.includes('/') && uid !== '.' && uid !== '..';
}

export function isDocumentKey(collection: UserCollection, key: string): boolean {
  if (!isUserCollection(collection)) return false;
  if (isSingletonCollection(collection)) return key === 'main';
  if (collection === 'menuWeeks' || collection === 'shoppingLists') return isMenuWeek(key);
  if (collection === 'pantryLots') return isPantryLotId(key);
  if (collection === 'personalRecipes') return isPersonalRecipeId(key);
  if (collection === 'cookingHistory' || collection === 'shoppingTrips' || collection === 'inventoryOperations' || collection === 'lotOperations' || collection === 'cookingLotDeductions') return digest.accepts(key);
  return isEntityId(key);
}

export function isUserPayload<C extends UserCollection>(collection: C, value: unknown): value is UserPayload<C> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const data = value as Record<string, unknown>;
  const fields = Object.entries(userFields[collection]);
  return Object.keys(data).length === fields.length && fields.every(([name, field]) =>
    Object.hasOwn(data, name) && field.accepts(data[name]));
}

export function matchesUserDocument(record: UserRecord): boolean {
  if (!isDocumentKey(record.collection, record.id) || !isUserPayload(record.collection, record.data)) return false;
  switch (record.collection) {
    case 'personalRecipes': {
      const saved = decodePersonalRecipe(record.data.content, record.data.archived);
      return saved !== null && record.id.startsWith(saved.kind + '-');
    }
    case 'cookingProgress': return record.data.localKey.startsWith('smakota-cooking:') &&
      !record.data.localKey.includes(':backup:') && isCompatibleStoredState(record.data.session, [1]);
    case 'pantryLots': {
      const { quantity, unit, depleted, ...details } = record.data;
      return readPantryLot({ ...details, id: record.id, stock: { quantity, unit }, ...(depleted && { depleted }) }) !== null;
    }
    case 'cookingLotDeductions': {
      const { quantity, remaining, stockUnit } = record.data;
      return isPantryQuantity(quantity, stockUnit) && (remaining === null || isPantryQuantity(remaining, stockUnit));
    }
    case 'pantryDetails': {
      const { ingredientId, name, quantity, unit } = record.data;
      return (ingredientId === null ? name !== null : ingredientId === record.id && name === null && quantity === null) &&
        (quantity === null ? unit === null : unit !== null && isPantryQuantity(quantity, unit));
    }
    case 'pantry': {
      const { present, quantity, unit } = record.data;
      return quantity === null ? unit === null : present && unit !== null && isPantryQuantity(quantity, unit);
    }
    case 'menuWeeks':
    case 'shoppingLists': return record.data.week === record.id;
    case 'favorites':
    case 'savedRecipes':
    case 'recipeNotes':
    case 'recipeExclusions': return record.data.recipeId === record.id;
    case 'menuEntries': return record.data.leftoverOf !== record.data.entryId;
    case 'shoppingItems': {
      const { source, week: date, pantryId, name, amount, unit, quantity, checkToken } = record.data;
      return (amount === null) === (unit === null) &&
        (source === 'custom' ? date === null && pantryId === null && name !== null && quantity !== null && quantity > 0 :
          pantryId !== null && name === null && (source === 'store' || (date !== null && checkToken !== null)));
    }
    case 'cookingHistory': return (record.data.week === null) === (record.data.entryId === null);
    case 'shoppingTripItems': return (record.data.amount === null) === (record.data.unit === null);
    case 'preparedDishes': return (record.data.recipeId !== null || record.data.name !== null) &&
      (record.data.expiresOn === null || record.data.expiresOn >= record.data.cookedOn);
    case 'preparedDishUses': return (record.data.week === null) === (record.data.entryId === null);
    case 'cookingDeductions': {
      const base = { g: 'g', kg: 'g', ml: 'ml', l: 'ml', pcs: 'piece' };
      return base[record.data.stockUnit] === record.data.unit;
    }
    case 'substitutions': return (record.data.week === null) === (record.data.entryId === null) &&
      (record.data.historyId === null || record.data.week === null);
    default: return true;
  }
}
