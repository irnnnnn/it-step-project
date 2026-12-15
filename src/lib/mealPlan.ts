import { newInventoryId } from '@/src/lib/inventoryTransactions';
import { isEntityId, isServingCount } from '@/src/lib/domainValidation';
import { applyRecipeSubstitutions, restoreSubstitutionChoices, type RecipeSubstitutionChoices } from '@/src/lib/recipeSubstitutions';
import { BATCH_COOKING_RECIPES } from '@/src/data/recipeThemes';
import { DEFAULT_MENU_PREFERENCES, currentMenuMonth, fitsMenuPreferences, menuRecipePenalty, totalRecipeMinutes, type MenuPreferences, type MenuRunMode, MENU_DIFFICULTY } from '@/src/lib/menuPreferences';
import { roundUah } from '@/src/lib/retailMath';
import { MEAL_OPTIONS, WEEK_DAYS } from '@/src/data/planner';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import type { RecipeSelection } from '@/src/lib/groceryRequirements';
import { asRecord } from '@/src/lib/localStorage';
import { withMenuConflicts, type MenuBudgetEvaluator, type MenuBudgetQuote } from '@/src/lib/menuBudget';
import { getCompatibleRecipe, type RecipeRestrictions } from '@/src/lib/recipeMatching';
import type { MealTypeId, RecipeVibeId, WeekDayId } from '@/src/types/supermarket';
import { getIngredient } from '@/src/data/ingredients';
import { PREPARED_REF_PREFIX, type PreparedMenuSource } from '@/src/lib/preparedDishes';

export interface MealSlot {
  day: WeekDayId;
  meal: MealTypeId;
}

export interface MenuEntry extends MealSlot {
  id: string;
  recipeId: string;
  servings: number;
  source?: 'automatic' | 'manual';
  substitutions?: RecipeSubstitutionChoices;
  pinned?: true;
  leftoverOf?: string;
}

export const INVALID_LEFTOVER_REFERENCE = '!missing-batch';

export type MenuUndo = { week: string; entryId: string };
export type MenuEntryDraft = Omit<MenuEntry, 'id' | 'source'> & { id?: string };
type ResolvedRow = { entry: MenuEntry; recipe: PlannerRecipe | null; conflict: 'missing' | 'restrictions' | 'leftover' | null };

export function getMenuSlots(days: readonly WeekDayId[], meals: readonly MealTypeId[]): MealSlot[] {
  return WEEK_DAYS.filter(({ id }) => days.includes(id)).flatMap(({ id: day }) =>
    MEAL_OPTIONS.filter(({ id }) => meals.includes(id)).map(({ id: meal }) => ({ day, meal }))
  );
}

export function restoreMenuEntries(raw: unknown): MenuEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((item) => {
    const { id, recipeId, day, meal, servings, source, substitutions, pinned, leftoverOf } = asRecord(item);
    if (!isEntityId(id) || seen.has(id)) return [];
    // An invalid recipe reference stays visible as a conflict in its original slot.
    const safeRecipeId = isEntityId(recipeId) ? recipeId : '';
    const parsedDay = WEEK_DAYS.find((option) => option.id === day)?.id;
    const parsedMeal = MEAL_OPTIONS.find((option) => option.id === meal)?.id;
    if (!parsedDay || !parsedMeal || !isServingCount(servings)) return [];
    seen.add(id);
    const origin = source === 'automatic' || source === 'manual' ? source : id.startsWith('auto-') ? 'automatic' : undefined;
    return [{
      id, recipeId: safeRecipeId, day: parsedDay, meal: parsedMeal, servings, ...(origin ? { source: origin } : {}),
      ...(pinned === true ? { pinned: true } : {}),
      // A corrupted reference must not turn a cooked portion into a new purchase.
      ...(leftoverOf !== undefined && leftoverOf !== null
        ? { leftoverOf: isEntityId(leftoverOf) ? leftoverOf : INVALID_LEFTOVER_REFERENCE } : {}),
      ...(substitutions !== undefined ? { substitutions: restoreSubstitutionChoices(safeRecipeId, substitutions) } : {}),
    }];
  });
}

export function migrateFlatMenu(raw: unknown, days: WeekDayId[], meals: MealTypeId[], servings: number): MenuEntry[] {
  if (!Array.isArray(raw)) return [];
  const recipeIds = [...new Set(raw.filter((id): id is string => typeof id === 'string' && id.trim() !== ''))];
  const slots = getMenuSlots(days.length ? days : ['mon'], meals.length ? meals : ['lunch']);
  return recipeIds.map((recipeId, index) => ({
    ...slots[index % slots.length], id: `legacy-${index}`, recipeId: isEntityId(recipeId) ? recipeId : '', servings,
  }));
}

export function resolveMenuEntries(
  entries: readonly MenuEntry[],
  catalog: ReadonlyMap<string, PlannerRecipe>,
  restrictions: RecipeRestrictions,
  resolveIngredients?: (recipe: PlannerRecipe, entry: MenuEntry) => PlannerRecipe,
  preparedBatches?: PreparedBatches,
  preparedDishes?: ReadonlyMap<string, PreparedMenuSource>,
) {
  const compatible = new Map<string, PlannerRecipe | null>();
  const rows = entries.map((entry): ResolvedRow => {
    const source = catalog.get(entry.recipeId);
    if (!source) return { entry, recipe: null, conflict: 'missing' as const };
    const cooked = preparedBatches?.get(entry.id);
    const choices = (cooked?.recipeId === entry.recipeId ? cooked.menuSubstitutions : undefined) ?? entry.substitutions ?? {};
    const key = resolveIngredients ? entry.id : JSON.stringify([entry.recipeId, Object.entries(choices)]);
    if (!compatible.has(key)) {
      const resolved = resolveIngredients ? resolveIngredients(source, entry) : applyRecipeSubstitutions(source, choices, restrictions);
      const accepted = resolved.ingredientVariant?.applied ?? {};
      const blocked = Object.entries(choices).some(([index, rule]) => accepted[Number(index)] !== rule);
      compatible.set(key, blocked ? null : getCompatibleRecipe(resolved, restrictions));
    }
    const recipe = compatible.get(key) ?? null;
    return { entry, recipe, conflict: recipe ? null : 'restrictions' as const };
  });
  const byId = new Map(rows.map((row) => [row.entry.id, row]));
  const batchServings = new Map<string, number>();
  const consumers = rows.filter(({ entry }) => entry.leftoverOf).sort((a, b) =>
    (dayOrder.get(a.entry.day)! - dayOrder.get(b.entry.day)!) || (mealOrder.get(a.entry.meal)! - mealOrder.get(b.entry.meal)!));
  const preparedUsed = new Map<string, number>();
  for (const { entry } of consumers) {
    if (!entry.leftoverOf) continue;
    const stored = preparedDishes?.get(entry.leftoverOf);
    if (stored || entry.leftoverOf.startsWith(PREPARED_REF_PREFIX)) {
      // Ready food from the fridge: no ingredients, no purchase, limited by the portions left and the user's dates.
      const consumed = stored?.consumedEntryIds.has(entry.id) ?? false;
      const total = (preparedUsed.get(entry.leftoverOf) ?? 0) + (consumed ? 0 : entry.servings);
      const recipe = stored && (stored.catalogRecipe ? getCompatibleRecipe(stored.recipe, restrictions) : stored.recipe);
      if (!stored || !recipe || (!consumed && (!stored.days.has(entry.day) || total > stored.available))) {
        byId.set(entry.id, { entry, recipe: null, conflict: stored && !recipe ? 'restrictions' : 'leftover' });
        continue;
      }
      preparedUsed.set(entry.leftoverOf, total);
      byId.set(entry.id, { entry, recipe, conflict: null });
      continue;
    }
    const parent = byId.get(entry.leftoverOf);
    const serves = (batchServings.get(entry.leftoverOf) ?? parent?.entry.servings ?? 0) + entry.servings;
    const prepared = preparedBatches?.get(entry.leftoverOf);
    if (!parent?.recipe || !canUseLeftover(parent.entry, entry) || !isServingCount(serves) ||
        (prepared?.recipeId === parent.entry.recipeId && serves > prepared.servings)) {
      byId.set(entry.id, { entry, recipe: null, conflict: 'leftover' });
      continue;
    }
    batchServings.set(parent.entry.id, serves);
    byId.set(entry.id, { entry, recipe: parent.recipe, conflict: null });
  }
  return rows.map(({ entry }) => byId.get(entry.id)!);
}

export function getMenuRecipeSelections(
  ...args: Parameters<typeof resolveMenuEntries>
): RecipeSelection[] {
  return getResolvedMenuSelections(resolveMenuEntries(...args));
}

type ResolvedRows = ReturnType<typeof resolveMenuEntries>;
type CookSelection = RecipeSelection & { entryId: string; day: WeekDayId };
type PreparedBatches = ReadonlyMap<string, Pick<MenuEntry, 'recipeId' | 'servings'> & { menuSubstitutions?: RecipeSubstitutionChoices }>;

function getCookSelections(rows: ResolvedRows, exceptId?: string, preparedBatches?: PreparedBatches): CookSelection[] {
  const cooks = new Map<string, CookSelection>();
  for (const { entry, recipe } of rows) {
    if (recipe && !entry.leftoverOf && entry.id !== exceptId && preparedBatches?.get(entry.id)?.recipeId !== entry.recipeId) {
      cooks.set(entry.id, { entryId: entry.id, recipe, servings: entry.servings, day: entry.day });
    }
  }
  for (const { entry, recipe } of rows) {
    if (!recipe || !entry.leftoverOf || entry.id === exceptId) continue;
    const source = cooks.get(entry.leftoverOf);
    if (source) source.servings += entry.servings;
  }
  return [...cooks.values()];
}

export function getResolvedMenuSelections(rows: ResolvedRows, exceptId?: string, preparedBatches?: PreparedBatches): RecipeSelection[] {
  return getCookSelections(rows, exceptId, preparedBatches).map(({ recipe, servings, day }) => ({ recipe, servings, day }));
}

export function getBatchServings(rows: ResolvedRows, entry: MenuEntry) {
  return rows.reduce((total, row) => total + (row.recipe && row.entry.leftoverOf === entry.id ? row.entry.servings : 0), entry.servings);
}

export function menuScheduleKey(entries: readonly Omit<MenuEntry, 'id'>[]): string {
  return JSON.stringify(entries.map(({ day, meal, recipeId, servings, substitutions, leftoverOf }) =>
    JSON.stringify([day, meal, recipeId, servings, Object.entries(substitutions ?? {}), leftoverOf])).sort());
}

export interface AutoMenuOptions {
  slots: readonly MealSlot[];
  recipes: readonly PlannerRecipe[];
  servings: number;
  evaluate: MenuBudgetEvaluator;
  weeklyBudget: number;
  resolvedEntries?: ResolvedRows;
  datedStock?: boolean;
  allowIncompletePrices?: boolean;
  preferences?: MenuPreferences;
  selectedVibes?: readonly RecipeVibeId[];
  children?: number;
  excludedRecipeIds?: readonly string[];
  month?: number;
  reservedIds?: readonly string[];
  recipePreference?: (recipe: PlannerRecipe) => number;
  avoidEntries?: readonly MenuEntry[];
  preparedBatches?: PreparedBatches;
  requireCompleteMeals?: boolean;
  /** A one-off strategy for this run; falls back to the saved preference mode. */
  runMode?: MenuRunMode;
  /** Ingredient ID to pantry weight (in stock: 1, expires before the end of the menu week: 2). */
  pantryPriority?: ReadonlyMap<string, number>;
}

const unrestricted: RecipeRestrictions = { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' };

export function getCompatibleMenuSelections(entries: readonly MenuEntry[], recipes: ReadonlyMap<string, PlannerRecipe>, exceptId?: string): RecipeSelection[] {
  return getResolvedMenuSelections(resolveMenuEntries(entries, recipes, unrestricted), exceptId);
}

const sameSlot = (a: MealSlot, b: MealSlot) => a.day === b.day && a.meal === b.meal;
const dayOrder = new Map(WEEK_DAYS.map(({ id }, index) => [id, index]));
const mealOrder = new Map(MEAL_OPTIONS.map(({ id }, index) => [id, index]));

export function canUseLeftover(source: MenuEntry, consumer: Pick<MenuEntry, 'recipeId' | 'day'>) {
  const distance = (dayOrder.get(consumer.day) ?? -1) - (dayOrder.get(source.day) ?? -1);
  return !source.leftoverOf && source.recipeId === consumer.recipeId && distance >= 1 && distance <= 2;
}

export function updateMenuDraft(entries: readonly MenuEntry[], draft: MenuEntryDraft, id: string): MenuEntry[] {
  const entry: MenuEntry = { ...draft, id, source: 'manual' };
  if (!draft.id) return [...entries, entry];
  return entries.map((item) => item.id === draft.id ? entry : item);
}

export function getRecipeMenuDraft(recipe: PlannerRecipe, slots: MealSlot[], entries: MenuEntry[], servings: number): MenuEntryDraft {
  const matching = slots.filter(({ meal }) => recipe.meals.includes(meal));
  const slot = matching.find((slot) => !entries.some((entry) => sameSlot(entry, slot)))
    ?? matching[0] ?? { day: slots[0]?.day ?? 'mon', meal: recipe.meals[0] ?? 'lunch' };
  return { ...slot, recipeId: recipe.id, servings, substitutions: recipe.ingredientVariant?.applied ?? {} };
}


interface MealChoice {
  dishes: readonly PlannerRecipe[];
  penalty: number;
  firstQuote: MenuBudgetQuote;
}

type QuoteItems = (selection: readonly RecipeSelection[]) => MenuBudgetQuote;

function plannerRows(entries: readonly MenuEntry[], options: AutoMenuOptions) {
  if (!options.resolvedEntries) {
    return resolveMenuEntries(entries, new Map(options.recipes.map((recipe) => [recipe.id, recipe])), unrestricted, undefined, options.preparedBatches);
  }
  const active = new Set(entries.map(({ id }) => id));
  return options.resolvedEntries.filter(({ entry }) => active.has(entry.id));
}

const starches = new Set(['potato', 'rice', 'short_grain_rice', 'long_grain_rice', 'basmati_rice', 'pasta',
  'buckwheat', 'barley', 'millet', 'bulgur', 'cornmeal', 'lentils', 'white_beans', 'chickpeas', 'bread', 'white_bread', 'lavash']);
const mealsWithMain = new Set<MealTypeId>(['lunch', 'dinner']);
const kcal = (recipe: PlannerRecipe) => recipe.nutrition?.kcal ?? 300;
const protein = (recipe: PlannerRecipe) => recipe.nutrition?.proteinG ?? 0;

function hasBuiltInSide(recipe: PlannerRecipe) {
  return (recipe.nutrition?.carbsG ?? 0) >= 28 || recipe.ingredients.some(({ ingredientId, pantryId, amount }) => {
    const id = ingredientId ?? pantryId;
    return id && starches.has(id) && amount?.unit === 'g' && amount.value / recipe.baseServings >= (id === 'potato' ? 80 : 30);
  });
}

export function canServeSolo(recipe: PlannerRecipe, meal: MealTypeId) {
  if (recipe.personalSource === 'ai' || !recipe.meals.includes(meal)) return false;
  if (!mealsWithMain.has(meal)) return recipe.dishType !== 'side' && recipe.dishType !== 'sauce';
  if (recipe.nutrition === null) return false;
  switch (recipe.dishType) {
    case 'main': return kcal(recipe) >= 260 || (hasBuiltInSide(recipe) && kcal(recipe) >= 210);
    case 'soup': return kcal(recipe) >= 230 || (kcal(recipe) >= 180 && protein(recipe) >= 12);
    case 'salad': return kcal(recipe) >= 330 && protein(recipe) >= 14;
    case undefined: return true;
    default: return false;
  }
}

const hasMealEvidence = (recipe: PlannerRecipe) => recipe.personalSource !== 'ai' && recipe.nutrition !== null;
const canPairAsMain = (recipe: PlannerRecipe) => hasMealEvidence(recipe) && (recipe.dishType === 'main' || recipe.dishType === 'soup') &&
  !hasBuiltInSide(recipe) && kcal(recipe) >= 130 && kcal(recipe) < 335;
const canPairAsSide = (recipe: PlannerRecipe) => hasMealEvidence(recipe) && ['side', 'salad'].includes(recipe.dishType) && kcal(recipe) >= 80;

export function isCompleteMeal(meal: MealTypeId, recipes: readonly PlannerRecipe[]) {
  if (recipes.some((recipe) => canServeSolo(recipe, meal))) return true;
  if (!mealsWithMain.has(meal)) return false;
  return recipes.some((main) => main.meals.includes(meal) && canPairAsMain(main) &&
    recipes.some((side) => side.meals.includes(meal) && canPairAsSide(side) && kcal(main) + kcal(side) >= 285));
}

function mealChoices({ day, meal }: MealSlot, options: AutoMenuOptions, selections: readonly RecipeSelection[], evaluate: QuoteItems) {
  const { preferences = DEFAULT_MENU_PREFERENCES, children = 0, selectedVibes = [], month = currentMenuMonth(), servings } = options;
  const excluded = new Set(options.excludedRecipeIds);
  const candidates = options.recipes.filter((recipe) =>
    !excluded.has(recipe.id) && fitsMenuPreferences(recipe, preferences) && recipe.meals.includes(meal));
  const score = new Map(candidates.map((recipe) => [recipe.id, menuRecipePenalty(recipe, month, children, selectedVibes) -
    (options.recipePreference?.(recipe) ?? 0) * 7 + runModePenalty(recipe, options)]));
  const ranked = [...candidates].sort((a, b) => score.get(a.id)! - score.get(b.id)!);
  const costly = (dishes: PlannerRecipe[]): MealChoice => ({
    dishes, penalty: dishes.reduce((sum, dish) => sum + score.get(dish.id)!, 0) + (dishes.length - 1) * 5,
    firstQuote: evaluate([...selections, ...dishes.map((recipe) => ({ recipe, servings, day }))]),
  });
  const choices = ranked.filter((recipe) => canServeSolo(recipe, meal)).map((recipe) => costly([recipe]));
  if (!mealsWithMain.has(meal)) return choices;
  const sides = ranked.filter(canPairAsSide).map((recipe) => costly([recipe]));
  const byPrice = [...sides].sort((a, b) => a.firstQuote.unresolved - b.firstQuote.unresolved || a.firstQuote.amountUah - b.firstQuote.amountUah);
  const complements = new Set([...sides.slice(0, 4), ...byPrice.slice(0, 4)].map(({ dishes }) => dishes[0]));
  const pairingMains = ranked.filter(canPairAsMain).slice(0, 14);
  for (const main of pairingMains) {
    for (const side of complements) {
      if (kcal(main) + kcal(side) < 285 ||
          (preferences.maxMinutes && totalRecipeMinutes(main) + totalRecipeMinutes(side) > preferences.maxMinutes)) continue;
      choices.push(costly([main, side]));
    }
  }
  return choices;
}

function recipeIngredientIds(recipe: PlannerRecipe) {
  return new Set(recipe.pantryIds ?? recipe.ingredients.flatMap(({ ingredientId, pantryId }) => ingredientId ?? pantryId ?? []));
}

export function runModePenalty(recipe: PlannerRecipe, { runMode, pantryPriority }: Pick<AutoMenuOptions, 'runMode' | 'pantryPriority'>) {
  if (runMode === 'quick') return Math.min(totalRecipeMinutes(recipe), 180) / 2 + (MENU_DIFFICULTY[recipe.difficulty] ?? 0) * 8;
  if (runMode !== 'pantry' || !pantryPriority?.size) return 0;
  let bonus = 0;
  for (const id of recipeIngredientIds(recipe)) {
    const ingredient = getIngredient(id);
    if (ingredient?.category === 'seasonings' || ingredient?.kind) continue;
    bonus += pantryPriority.get(id) ?? 0;
  }
  return -Math.min(bonus, 8) * 6;
}

interface SearchPlan {
  additions: MenuEntry[];
  selections: CookSelection[];
  quote: MenuBudgetQuote;
  filled: number;
  penalty: number;
}

function planScore(mode: MenuRunMode) {
  const weights = mode === 'economy' ? [1.15, 12, 14, 0.55] : mode === 'variety' ? [0.32, 4, 6, 1.8]
    : mode === 'pantry' ? [0.8, 22, 16, 1.2] : mode === 'quick' ? [0.65, 8, 12, 1.6] : [0.65, 8, 12, 1];
  return ({ quote, penalty }: Pick<SearchPlan, 'quote' | 'penalty'>) => quote.amountUah * weights[0] + quote.productsToBuy * weights[1] +
    quote.unusedPackShares * weights[2] + quote.estimatedIngredients * 2 + penalty * weights[3];
}

function planComparator(mode: MenuRunMode) {
  const score = planScore(mode);
  return (a: SearchPlan, b: SearchPlan) => b.filled - a.filled || a.quote.unresolved - b.quote.unresolved || score(a) - score(b);
}

function mainIngredient(recipe: PlannerRecipe) {
  let best: string | undefined;
  let weight = -1;
  for (const line of recipe.ingredients) {
    const ingredient = getIngredient(line.ingredientId ?? line.pantryId);
    if (!ingredient || ingredient.kind || ingredient.category === 'seasonings' || !line.amount) continue;
    const next = line.amount.unit === 'g' ? line.amount.value : 0;
    if (next <= weight) continue;
    best = ingredient.id;
    weight = next;
  }
  return best;
}

function schedulePenalty(slot: MealSlot, recipe: PlannerRecipe, entries: readonly MenuEntry[], options: AutoMenuOptions,
  mainIngredients: ReadonlyMap<string, string | undefined>, reuse = false) {
  let amount = reuse ? -26 : 0;
  if (options.avoidEntries?.some((entry) => sameSlot(entry, slot) && entry.recipeId === recipe.id)) amount += 175;
  for (const entry of entries) {
    if (reuse || entry.leftoverOf) continue;
    const distance = Math.abs((dayOrder.get(entry.day) ?? 0) - (dayOrder.get(slot.day) ?? 0));
    if (entry.recipeId === recipe.id) {
      amount += 80 + (distance === 0 ? 110 : distance === 1 && entry.meal === slot.meal ? 35 : 0);
    } else if (distance <= 1 && mainIngredients.get(recipe.id) && mainIngredients.get(recipe.id) === mainIngredients.get(entry.recipeId)) {
      amount += distance === 0 ? 10 : 5;
    }
  }
  return amount;
}

function quoteCache(calculate: QuoteItems, datedStock: boolean | undefined): QuoteItems {
  const recipeKeys = new WeakMap<RecipeSelection['recipe'], number>();
  const quotes = new Map<string, MenuBudgetQuote>();
  let nextId = 0;
  return (items) => {
    const signature = items.map(({ recipe, servings, day }) => {
      let key = recipeKeys.get(recipe);
      if (key === undefined) {
        key = nextId++;
        recipeKeys.set(recipe, key);
      }
      return datedStock ? `${key}:${servings}:${day ?? ''}` : `${key}:${servings}`;
    }).sort().join('/');
    let quote = quotes.get(signature);
    if (!quote) {
      quote = calculate(items);
      quotes.set(signature, quote);
    }
    return quote;
  };
}

export function fillEmptyMenuSlots(entries: MenuEntry[], options: AutoMenuOptions): MenuEntry[] {
  const { slots, servings, weeklyBudget, allowIncompletePrices, preferences = DEFAULT_MENU_PREFERENCES } = options;
  if (!isServingCount(servings)) return entries;
  const rows = plannerRows(entries, options);
  if (rows.length !== entries.length || rows.some(({ conflict }) => conflict)) return entries;
  const selections = getCookSelections(rows, undefined, options.preparedBatches);
  const evaluate = quoteCache(options.evaluate, options.datedStock);
  const accepts = (quote: MenuBudgetQuote) => (allowIncompletePrices || quote.unresolved === 0) && quote.amountUah <= weeklyBudget;
  const quote = evaluate(selections);
  if (!accepts(quote)) return entries;

  const excluded = new Set(options.excludedRecipeIds);
  const mainIngredients = new Map(options.recipes.map((recipe) => [recipe.id, mainIngredient(recipe)]));
  const openSlots = slots.filter((slot) => !entries.some((entry) => sameSlot(entry, slot)));
  const slotKey = (slot: MealSlot) => options.datedStock ? `${slot.day}/${slot.meal}` : slot.meal;
  const bySlot = new Map<string, MealChoice[]>();
  for (const slot of openSlots) {
    const key = slotKey(slot);
    if (bySlot.has(key)) continue;
    const choices = mealChoices(slot, options, selections, evaluate).filter(({ firstQuote }) => accepts(firstQuote));
    const byPrice = [...choices].sort((a, b) => a.firstQuote.unresolved - b.firstQuote.unresolved || a.firstQuote.amountUah - b.firstQuote.amountUah);
    const byQuality = [...choices].sort((a, b) => a.penalty - b.penalty);
    bySlot.set(key, [...new Set([...byQuality.slice(0, 22), ...byPrice.slice(0, 14)])]);
  }
  const reserved = new Set([...entries.flatMap(({ id, leftoverOf }) => leftoverOf ? [id, leftoverOf] : [id]),
    ...(options.preparedBatches?.keys() ?? []), ...(options.reservedIds ?? [])]);
  let nextId = 0;
  const newId = () => {
    while (reserved.has(`auto-${nextId}`)) nextId++;
    return `auto-${nextId++}`;
  };
  const ordered = preferences.useLeftovers ? openSlots : [...openSlots].sort((a, b) => bySlot.get(slotKey(a))!.length - bySlot.get(slotKey(b))!.length);
  const compare = planComparator(options.runMode ?? preferences.mode);
  let plans: SearchPlan[] = [{ additions: [], selections, quote, filled: 0, penalty: 0 }];
  for (const slot of ordered) {
    const choices = bySlot.get(slotKey(slot)) ?? [];
    if (!choices.length && !preferences.useLeftovers) continue;
    const proposals = [...plans];
    const ids = [newId(), newId()];
    for (const plan of plans) {
      const current = [...entries, ...plan.additions];
      for (const choice of choices) {
        const added = choice.dishes.map((recipe, index): MenuEntry => ({
          ...slot, id: ids[index], recipeId: recipe.id, servings, source: 'automatic',
          ...(recipe.ingredientVariant ? { substitutions: recipe.ingredientVariant.applied } : {}),
        }));
        const combined = [...plan.selections, ...choice.dishes.map((recipe, index) => ({ entryId: ids[index], recipe, servings, day: slot.day }))];
        const quote = plan.filled ? evaluate(combined) : choice.firstQuote;
        if (!accepts(quote)) continue;
        proposals.push({ additions: [...plan.additions, ...added], selections: combined, quote, filled: plan.filled + 1,
          penalty: plan.penalty + choice.penalty + choice.dishes.reduce((sum, recipe) => sum + schedulePenalty(slot, recipe, current, options, mainIngredients), 0) });
      }
      if (!preferences.useLeftovers) continue;
      for (const source of current) {
        if (!BATCH_COOKING_RECIPES.has(source.recipeId) || excluded.has(source.recipeId) || !canUseLeftover(source, { ...slot, recipeId: source.recipeId })) continue;
        const cooking = plan.selections.find(({ entryId }) => entryId === source.id);
        if (!cooking || !canServeSolo(cooking.recipe as PlannerRecipe, slot.meal) || !isServingCount(cooking.servings + servings)) continue;
        const combined = plan.selections.map((item) => item === cooking ? { ...item, servings: item.servings + servings } : item);
        const quote = evaluate(combined);
        if (!accepts(quote)) continue;
        const entry: MenuEntry = { ...slot, id: ids[0], recipeId: source.recipeId, servings, source: 'automatic', leftoverOf: source.id };
        proposals.push({ additions: [...plan.additions, entry], selections: combined, quote, filled: plan.filled + 1,
          penalty: plan.penalty + schedulePenalty(slot, cooking.recipe as PlannerRecipe, current, options, mainIngredients, true) });
      }
    }
    proposals.sort(compare);
    const best = proposals[0];
    const cheapest = proposals.filter(({ filled, quote }) => filled === best.filled && quote.unresolved === best.quote.unresolved)
      .reduce((a, b) => a.quote.amountUah <= b.quote.amountUah ? a : b, best);
    const deferred = proposals.find(({ filled }) => filled < best.filled);
    plans = [...new Set([...proposals.slice(0, 4), cheapest, ...(deferred ? [deferred] : [])])];
  }

  const best = plans.sort(compare)[0];
  if (!best.additions.length) return entries;
  const scheduled = slots.flatMap((slot) => best.additions.filter((entry) => sameSlot(entry, slot)));
  // Temporary solver IDs can repeat between runs. Persisted meals must be distinct across devices and deletions.
  const ids = new Map(scheduled.map(({ id }) => [id, `auto-${newInventoryId()}`]));
  return [...entries, ...scheduled.map((entry) => ({
    ...entry, id: ids.get(entry.id)!,
    ...(entry.leftoverOf && { leftoverOf: ids.get(entry.leftoverOf) ?? entry.leftoverOf }),
  }))];
}

export function regenerateMenu(entries: MenuEntry[], options: AutoMenuOptions, day?: WeekDayId) {
  // Ready food from the fridge was planned by hand on purpose; regeneration never drops it.
  const retained = new Set(entries.filter((entry) => entry.pinned || entry.leftoverOf?.startsWith(PREPARED_REF_PREFIX) ||
    options.preparedBatches?.get(entry.leftoverOf ?? entry.id)?.recipeId === entry.recipeId ||
    (day ? entry.day !== day : entry.source !== 'automatic'))
    .map(({ id }) => id));
  for (const entry of entries) {
    if (retained.has(entry.id) && entry.leftoverOf) retained.add(entry.leftoverOf);
  }
  const base = entries.filter(({ id }) => retained.has(id));
  const removed = entries.filter(({ id }) => !retained.has(id));
  const slots = day ? options.slots.filter((slot) => slot.day === day) : options.slots;
  const next = fillEmptyMenuSlots(base, {
    ...options, slots, avoidEntries: removed, reservedIds: [...entries.map(({ id }) => id), ...(options.reservedIds ?? [])],
    preferences: day ? { ...options.preferences ?? DEFAULT_MENU_PREFERENCES, useLeftovers: false } : options.preferences,
  });
  const filled = (plan: MenuEntry[]) => slots.filter((slot) => plan.some((entry) => sameSlot(entry, slot))).length;
  if (next === base || filled(next) < filled(entries)) return entries;
  if (menuScheduleKey(next) === menuScheduleKey(entries)) return entries;
  return next;
}

export function assessMenuCoverage(entries: readonly MenuEntry[], options: AutoMenuOptions) {
  const { slots, weeklyBudget, evaluate } = options;
  const resolved = plannerRows(entries, options);
  const selections = getCookSelections(resolved, undefined, options.preparedBatches);
  const conflicts = resolved.filter(({ conflict }) => conflict).length;
  const quote = withMenuConflicts(evaluate(selections), conflicts);
  const remaining = slots.filter((slot) => {
    const dishes = resolved.flatMap(({ entry, recipe }) => recipe && sameSlot(entry, slot) ? [recipe] : []);
    return options.requireCompleteMeals ? !isCompleteMeal(slot.meal, dishes) : !dishes.length;
  });
  const counts = { restrictions: 0, pricing: 0, budget: 0, replace: 0, available: 0 };
  let suggestion: { slot: MealSlot; recipe: PlannerRecipe; quote: MenuBudgetQuote } | undefined;
  let closestOverBudgetUah: number | undefined;
  const candidatesBySlot = new Map<string, MealChoice[]>();
  for (const slot of remaining) {
    if (entries.some((entry) => sameSlot(entry, slot))) {
      counts.replace++;
      continue;
    }
    const key = options.datedStock ? `${slot.day}/${slot.meal}` : slot.meal;
    const candidates = candidatesBySlot.get(key) ?? mealChoices(slot, options, selections, evaluate);
    candidatesBySlot.set(key, candidates);
    if (!candidates.length) {
      counts.restrictions++;
      continue;
    }
    const priced = candidates.filter(({ firstQuote }) => !firstQuote.unresolved).sort((a, b) => a.firstQuote.amountUah - b.firstQuote.amountUah);
    const cheapest = priced[0];
    if (!conflicts && cheapest && cheapest.firstQuote.amountUah <= weeklyBudget) {
      counts.available++;
      if (cheapest.dishes.length === 1) suggestion ??= { slot, recipe: cheapest.dishes[0], quote: cheapest.firstQuote };
    } else if (cheapest && cheapest.firstQuote.amountUah > weeklyBudget) {
      counts.budget++;
      const excess = roundUah(cheapest.firstQuote.amountUah - weeklyBudget);
      closestOverBudgetUah = Math.min(closestOverBudgetUah ?? excess, excess);
    } else {
      counts.pricing++;
    }
  }
  return { filled: slots.length - remaining.length, total: slots.length, counts, quote, suggestion, closestOverBudgetUah };
}

export type MenuReplacement =
  | { status: 'replaced'; entries: MenuEntry[]; entry: MenuEntry; recipe: PlannerRecipe }
  | { status: 'missing' | 'linked' | 'cooked' | 'none' };

/** Replaces one planned dish in its slot and keeps every other meal of the week untouched. */
export function replaceMenuDish(entries: readonly MenuEntry[], entryId: string, options: AutoMenuOptions): MenuReplacement {
  const target = entries.find(({ id }) => id === entryId);
  if (!target) return { status: 'missing' };
  if (target.leftoverOf || entries.some(({ leftoverOf }) => leftoverOf === entryId)) return { status: 'linked' };
  if (options.preparedBatches?.get(entryId)?.recipeId === target.recipeId) return { status: 'cooked' };
  const { preferences = DEFAULT_MENU_PREFERENCES, month = currentMenuMonth(), children = 0, selectedVibes = [] } = options;
  const base = entries.filter(({ id }) => id !== entryId);
  const allRows = plannerRows(entries, options);
  const rows = allRows.filter(({ entry }) => entry.id !== entryId);
  const original = allRows.find(({ entry }) => entry.id === entryId)?.recipe ??
    options.recipes.find(({ id }) => id === target.recipeId);
  const companions = rows.filter(({ entry, recipe }) => recipe && sameSlot(entry, target));
  const fitsRole = (recipe: PlannerRecipe) => {
    if (!companions.length || !original) return canServeSolo(recipe, target.meal) || (!original && recipe.dishType !== 'sauce');
    if (canPairAsSide(original) && !canServeSolo(original, target.meal)) return canPairAsSide(recipe);
    if (canPairAsMain(original)) return canPairAsMain(recipe) || canServeSolo(recipe, target.meal);
    return recipe.dishType === original.dishType || canServeSolo(recipe, target.meal);
  };
  const excluded = new Set(options.excludedRecipeIds);
  const candidates = options.recipes.filter((recipe) => recipe.id !== target.recipeId && !excluded.has(recipe.id) &&
    recipe.meals.includes(target.meal) && fitsMenuPreferences(recipe, preferences) &&
    !companions.some((row) => row.entry.recipeId === recipe.id) && fitsRole(recipe));
  const selections = getCookSelections(rows, undefined, options.preparedBatches);
  const evaluate = quoteCache(options.evaluate, options.datedStock);
  const mainIngredients = new Map(options.recipes.map((recipe) => [recipe.id, mainIngredient(recipe)]));
  const score = planScore(options.runMode ?? preferences.mode);
  const scheduling = { ...options, avoidEntries: [target] };
  // Gaps elsewhere in the week must not block a swap: a candidate may not add unpriced items or exceed both the
  // weekly limit and the cost of the dish it replaces.
  const current = original ? evaluate([...selections, { recipe: original, servings: target.servings, day: target.day }]) : undefined;
  const allowedUnresolved = Math.max(evaluate(selections).unresolved, current?.unresolved ?? 0);
  let best: { recipe: PlannerRecipe; quote: MenuBudgetQuote; score: number } | undefined;
  for (const recipe of candidates) {
    const quote = evaluate([...selections, { recipe, servings: target.servings, day: target.day }]);
    if ((!options.allowIncompletePrices && quote.unresolved > allowedUnresolved) ||
        (quote.amountUah > options.weeklyBudget && (!current || quote.amountUah > current.amountUah))) continue;
    const penalty = menuRecipePenalty(recipe, month, children, selectedVibes) - (options.recipePreference?.(recipe) ?? 0) * 7 +
      runModePenalty(recipe, options) + schedulePenalty(target, recipe, base, scheduling, mainIngredients);
    const value = score({ quote, penalty });
    if (!best || quote.unresolved < best.quote.unresolved || (quote.unresolved === best.quote.unresolved && value < best.score)) {
      best = { recipe, quote, score: value };
    }
  }
  if (!best) return { status: 'none' };
  const entry: MenuEntry = { ...target, recipeId: best.recipe.id, substitutions: best.recipe.ingredientVariant?.applied ?? {} };
  return { status: 'replaced', entry, recipe: best.recipe, entries: entries.map((item) => item.id === entryId ? entry : item) };
}
