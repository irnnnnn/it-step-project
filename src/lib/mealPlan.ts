import { roundUah } from '@/src/lib/retailMath';
import { MEAL_OPTIONS, WEEK_DAYS } from '@/src/data/planner';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import type { RecipeSelection } from '@/src/lib/groceryRequirements';
import { asRecord, readInteger } from '@/src/lib/localStorage';
import type { MenuBudgetEvaluator, MenuBudgetQuote } from '@/src/lib/menuBudget';
import { getCompatibleRecipe, type RecipeRestrictions } from '@/src/lib/recipeMatching';
import type { MealTypeId, WeekDayId } from '@/src/types/supermarket';

export interface MealSlot {
  day: WeekDayId;
  meal: MealTypeId;
}

export interface MenuEntry extends MealSlot {
  id: string;
  recipeId: string;
  servings: number;
  source?: 'automatic' | 'manual';
}

export type MenuEntryDraft = Omit<MenuEntry, 'id' | 'source'> & { id?: string };

export function getMenuSlots(days: readonly WeekDayId[], meals: readonly MealTypeId[]): MealSlot[] {
  return WEEK_DAYS.filter(({ id }) => days.includes(id)).flatMap(({ id: day }) =>
    MEAL_OPTIONS.filter(({ id }) => meals.includes(id)).map(({ id: meal }) => ({ day, meal }))
  );
}

export function restoreMenuEntries(raw: unknown): MenuEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((item) => {
    const { id, recipeId, day, meal, servings, source } = asRecord(item);
    if (typeof id !== 'string' || !id.trim() || seen.has(id) || typeof recipeId !== 'string' || !recipeId.trim()) return [];
    const parsedDay = WEEK_DAYS.find((option) => option.id === day)?.id;
    const parsedMeal = MEAL_OPTIONS.find((option) => option.id === meal)?.id;
    const parsedServings = readInteger(servings, 1, Number.MAX_SAFE_INTEGER);
    if (!parsedDay || !parsedMeal || parsedServings === undefined) return [];
    seen.add(id);
    const origin = source === 'automatic' || source === 'manual' ? source : id.startsWith('auto-') ? 'automatic' : undefined;
    return [{ id, recipeId, day: parsedDay, meal: parsedMeal, servings: parsedServings, ...(origin ? { source: origin } : {}) }];
  });
}

export function migrateFlatMenu(raw: unknown, days: WeekDayId[], meals: MealTypeId[], servings: number): MenuEntry[] {
  if (!Array.isArray(raw)) return [];
  const recipeIds = [...new Set(raw.filter((id): id is string => typeof id === 'string' && id.trim() !== ''))];
  const slots = getMenuSlots(days.length ? days : ['mon'], meals.length ? meals : ['lunch']);
  return recipeIds.map((recipeId, index) => ({
    ...slots[index % slots.length], id: `legacy-${index}`, recipeId, servings,
  }));
}

export function getMenuRecipeSelections(
  entries: readonly MenuEntry[],
  catalog: ReadonlyMap<string, PlannerRecipe>,
  restrictions: RecipeRestrictions,
  resolveIngredients?: (recipe: PlannerRecipe) => PlannerRecipe,
): RecipeSelection[] {
  const compatible = new Map<string, PlannerRecipe | null>();
  return entries.flatMap(({ recipeId, servings }) => {
    if (!compatible.has(recipeId)) {
      const recipe = catalog.get(recipeId);
      compatible.set(recipeId, recipe ? getCompatibleRecipe(resolveIngredients?.(recipe) ?? recipe, restrictions) : null);
    }
    const recipe = compatible.get(recipeId);
    return recipe ? [{ recipe, servings }] : [];
  });
}

interface AutoMenuOptions {
  slots: readonly MealSlot[];
  recipes: readonly PlannerRecipe[];
  servings: number;
  evaluate: MenuBudgetEvaluator;
  weeklyBudget: number;
}

export function getCompatibleMenuSelections(entries: readonly MenuEntry[], recipes: ReadonlyMap<string, PlannerRecipe>, exceptId?: string): RecipeSelection[] {
  return entries.flatMap(({ id, recipeId, servings }) => {
    const recipe = id === exceptId ? undefined : recipes.get(recipeId);
    return recipe ? [{ recipe, servings }] : [];
  });
}

const sameSlot = (a: MealSlot, b: MealSlot) => a.day === b.day && a.meal === b.meal;
const dayOrder = new Map(WEEK_DAYS.map(({ id }, index) => [id, index]));

export function getRecipeMenuDraft(recipe: PlannerRecipe, slots: MealSlot[], entries: MenuEntry[], servings: number): MenuEntryDraft {
  const matching = slots.filter(({ meal }) => recipe.meals.includes(meal));
  const slot = matching.find((slot) => !entries.some((entry) => sameSlot(entry, slot)))
    ?? matching[0] ?? { day: slots[0]?.day ?? 'mon', meal: recipe.meals[0] ?? 'lunch' };
  return { ...slot, recipeId: recipe.id, servings };
}

interface SearchPlan {
  additions: Omit<MenuEntry, 'id'>[];
  selections: RecipeSelection[];
  quote: MenuBudgetQuote;
  varietyPenalty: number;
}

function comparePlans(a: SearchPlan, b: SearchPlan) {
  const score = ({ quote, varietyPenalty }: SearchPlan) => quote.amountUah * 0.65 + quote.productsToBuy * 8 +
    quote.unusedPackShares * 12 + quote.estimatedIngredients * 2 + varietyPenalty;
  return b.additions.length - a.additions.length || score(a) - score(b);
}

function placementPenalty(
  slot: MealSlot,
  recipe: PlannerRecipe,
  entries: readonly Omit<MenuEntry, 'id'>[],
  recipes: ReadonlyMap<string, PlannerRecipe>,
  rank: number,
) {
  let penalty = rank * 0.15;
  for (const entry of entries) {
    if (entry.day === slot.day && recipes.get(entry.recipeId)?.origin === recipe.origin) penalty += 8;
    if (entry.recipeId !== recipe.id) continue;
    penalty += 80;
    if (entry.day === slot.day) penalty += 110;
    if (entry.meal === slot.meal && Math.abs((dayOrder.get(entry.day) ?? 0) - (dayOrder.get(slot.day) ?? 0)) === 1) {
      penalty += 35;
    }
  }
  return penalty;
}

export function fillEmptyMenuSlots(entries: MenuEntry[], options: AutoMenuOptions): MenuEntry[] {
  const { slots, recipes, servings, evaluate, weeklyBudget } = options;
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const selections = getCompatibleMenuSelections(entries, byId);
  const quote = evaluate(selections);
  if (quote.unresolved || quote.amountUah > weeklyBudget) return entries;

  const affordable = recipes.filter((recipe) => {
    if (!slots.some(({ meal }) => recipe.meals.includes(meal))) return false;
    const first = evaluate([...selections, { recipe, servings }]);
    return first.unresolved === 0 && first.amountUah <= weeklyBudget;
  });
  const openSlots = slots.filter((slot) => !entries.some((entry) => sameSlot(entry, slot)))
    .map((slot) => ({ slot, choices: affordable.filter((recipe) => recipe.meals.includes(slot.meal)) }))
    .filter(({ choices }) => choices.length > 0)
    .sort((a, b) => a.choices.length - b.choices.length);
  let plans: SearchPlan[] = [{ additions: [], selections, quote, varietyPenalty: 0 }];

  for (const { slot, choices } of openSlots) {
    const proposals = [...plans];
    for (const plan of plans) {
      const currentEntries = [...entries, ...plan.additions];
      for (const [rank, recipe] of choices.entries()) {
        const combined = [...plan.selections, { recipe, servings }];
        const quote = evaluate(combined);
        if (quote.unresolved || quote.amountUah > weeklyBudget) continue;
        proposals.push({
          additions: [...plan.additions, { ...slot, recipeId: recipe.id, servings }],
          selections: combined, quote,
          varietyPenalty: plan.varietyPenalty + placementPenalty(slot, recipe, currentEntries, byId, rank),
        });
      }
    }
    proposals.sort(comparePlans);
    const unique = new Map<string, SearchPlan>();
    for (const plan of proposals) {
      const signature = JSON.stringify(plan.additions.map(({ recipeId }) => recipeId).sort());
      if (!unique.has(signature)) unique.set(signature, plan);
    }
    const ranked = [...unique.values()];
    const filled = ranked[0].additions.length;
    const cheapest = ranked.filter((plan) => plan.additions.length === filled)
      .reduce((best, plan) => plan.quote.amountUah < best.quote.amountUah ? plan : best);
    const deferred = ranked.find((plan) => plan.additions.length < filled);
    plans = [...new Set([...ranked.slice(0, 4), cheapest, ...(deferred ? [deferred] : [])])];
  }

  let best = plans.sort(comparePlans)[0];
  // A final swap can diversify a complete plan without undoing the shared-pack savings that made it feasible.
  for (let i = 0; i < best.additions.length; i++) {
    const entry = best.additions[i];
    const others = [...entries, ...best.additions.filter((_, index) => index !== i)];
    if (!others.some(({ recipeId }) => recipeId === entry.recipeId)) continue;
    const choices = openSlots.find(({ slot }) => sameSlot(slot, entry))?.choices ?? [];
    const currentRank = choices.findIndex(({ id }) => id === entry.recipeId);
    if (currentRank < 0) continue;
    const penaltyWithoutCurrent = best.varietyPenalty - placementPenalty(entry, choices[currentRank], others, byId, currentRank);

    for (const [rank, recipe] of choices.entries()) {
      if (others.some(({ recipeId }) => recipeId === recipe.id)) continue;
      const additions = best.additions.map((item, index) => index === i ? { ...entry, recipeId: recipe.id } : item);
      const combined = best.selections.map((selection, index) => index === selections.length + i ? { recipe, servings } : selection);
      const quote = evaluate(combined);
      if (quote.unresolved || quote.amountUah > weeklyBudget) continue;
      const proposal = {
        additions, selections: combined, quote,
        varietyPenalty: penaltyWithoutCurrent + placementPenalty(entry, recipe, others, byId, rank),
      };
      if (comparePlans(proposal, best) < 0) best = proposal;
    }
  }
  const additions = best.additions;
  if (additions.length === 0) return entries;
  const entryIds = new Set(entries.map(({ id }) => id));
  let nextId = 0;
  const scheduled = slots.flatMap((slot) => {
    const addition = additions.find((entry) => sameSlot(entry, slot));
    if (!addition) return [];
    while (entryIds.has(`auto-${nextId}`)) nextId++;
    return [{ ...addition, id: `auto-${nextId++}`, source: 'automatic' as const }];
  });
  return [...entries, ...scheduled];
}

export function assessMenuCoverage(entries: readonly MenuEntry[], options: AutoMenuOptions) {
  const { slots, recipes, servings, weeklyBudget, evaluate } = options;
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const selections = getCompatibleMenuSelections(entries, byId);
  const quote = evaluate(selections);
  const remaining = slots.filter((slot) => !entries.some((entry) => sameSlot(entry, slot) && byId.has(entry.recipeId)));
  const counts = { restrictions: 0, pricing: 0, budget: 0, replace: 0, available: 0 };
  let suggestion: { slot: MealSlot; recipe: PlannerRecipe; quote: MenuBudgetQuote } | undefined;
  let closestOverBudgetUah: number | undefined;
  const candidatesByMeal = new Map<MealTypeId, { recipe: PlannerRecipe; quote: MenuBudgetQuote }[]>();
  for (const slot of remaining) {
    if (entries.some((entry) => sameSlot(entry, slot))) {
      counts.replace++;
      continue;
    }
    if (!candidatesByMeal.has(slot.meal)) {
      candidatesByMeal.set(slot.meal, recipes.filter((recipe) => recipe.meals.includes(slot.meal))
        .map((recipe) => ({ recipe, quote: evaluate([...selections, { recipe, servings }]) })));
    }
    const candidates = candidatesByMeal.get(slot.meal) ?? [];
    if (!candidates.length) {
      counts.restrictions++;
      continue;
    }
    const priced = candidates.filter(({ quote }) => !quote.unresolved).sort((a, b) => a.quote.amountUah - b.quote.amountUah);
    const cheapest = priced[0];
    if (cheapest && cheapest.quote.amountUah <= weeklyBudget) {
      counts.available++;
      suggestion ??= { slot, ...cheapest };
    } else if (cheapest) {
      counts.budget++;
      const excess = roundUah(cheapest.quote.amountUah - weeklyBudget);
      closestOverBudgetUah = Math.min(closestOverBudgetUah ?? excess, excess);
    } else {
      counts.pricing++;
    }
  }
  return { filled: slots.length - remaining.length, total: slots.length, counts, quote, suggestion, closestOverBudgetUah };
}
