import type { DatedPantry } from './groceryRequirements';
import type { PantryStock } from '@/src/data/pantryStock';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import type { SupermarketInfo } from '@/src/types/supermarket';
import type { RecipeSummary } from '@/src/types/navigation';
import type { ReadyLeftover } from '@/src/lib/preparedDishes';
import type { CookedDish } from './inventoryTransactions';
import type { UserPayload } from './firebase/userSchema';
import { createRecipeMatcher, getCompatibleRecipe, type RecipeMatch, type RecipeRestrictions } from './recipeMatching';
import { getIngredient } from '@/src/data/ingredients';
import { normalizeRecipeAmount, normalizeStock } from './measurementUnits';
import { type PantryProductDetails, usablePantryStock } from './pantryDetails';
import { scaleIngredientAmount } from './recipePortions';
import { DEFAULT_MENU_PREFERENCES, fitsMenuPreferences } from './menuPreferences';
import { personalRecipeScore } from './accountPlanning';

export const NUTRIENTS = ['kcal', 'proteinG', 'fatG', 'carbsG'] as const;
export type Nutrient = typeof NUTRIENTS[number];

interface Settings {
  pantry: Readonly<Record<string, PantryStock>>;
  dated?: DatedPantry;
  details: Readonly<Record<string, PantryProductDetails>>;
  store: SupermarketInfo;
  food: UserPayload<'foodPreferences'>;
  goals: UserPayload<'nutritionGoals'>;
  preferences: UserPayload<'recommendationPreferences'>;
  history: readonly CookedDish[];
  favoriteIds: readonly string[];
  recipes: ReadonlyMap<string, PlannerRecipe>;
  restrictions: RecipeRestrictions;
  servings?: number;
  mealsPerDay: number | null;
  weeklyBudget: number | null;
  today: string;
  /** Ready portions in the fridge by catalog recipe id, already limited to usable, unreserved food. */
  leftovers?: ReadonlyMap<string, ReadyLeftover>;
}

function ingredientIds(recipe: PlannerRecipe) {
  return recipe.ingredients.flatMap(({ ingredientId, pantryId }) => ingredientId ?? pantryId ?? []);
}

const dayMs = 86_400_000;

export function nutritionEvidence(recipe: RecipeSummary, goals: Settings['goals'], mealsPerDay: number | null = null) {
  const { nutrition } = recipe;
  if (!nutrition || recipe.ingredientVariant?.nutrition === 'partial') return { targets: [], fit: null };
  const targets = NUTRIENTS.flatMap((key) => {
    const dailyTarget = goals[key];
    const amount = nutrition[key];
    if (!dailyTarget || !Number.isFinite(amount) || amount < 0) return [];
    return [{ key, percent: Math.round(amount / dailyTarget * 100), ratio: amount / dailyTarget }];
  });
  // Derive a reference per meal only when the user has supplied a meal count.
  const fit = mealsPerDay && targets.length
    ? targets.reduce((sum, target) => sum + Math.max(0, 1 - Math.abs(1 - target.ratio * mealsPerDay)), 0) / targets.length
    : null;
  return { targets, fit };
}

export function createRecommendationModel(settings: Settings) {
  const { details, dated, store, food, goals, preferences, restrictions, today, recipes } = settings;
  const pantry = dated ? settings.pantry : usablePantryStock(settings.pantry, details, today);
  const matchRecipe = createRecipeMatcher(pantry, store, dated);
  const hidden = new Set(preferences.hidden);
  const favoriteIds = new Set(settings.favoriteIds);
  const favoriteIngredients = new Set<string>();
  const favoriteTypes = new Set<PlannerRecipe['dishType']>();
  const history = new Map<string, { count: number; last: number; rating: number | null; ratedAt: number }>();
  const todayMs = Date.parse(today);
  const learnAfter = preferences.learnAfter ? Date.parse(preferences.learnAfter) : null;

  for (const item of settings.history) {
    const cooked = Date.parse(item.cookedAt);
    if (item.reversed || !Number.isFinite(cooked) || cooked >= todayMs + dayMs ||
      (learnAfter !== null && cooked <= learnAfter)) continue;
    const previous = history.get(item.recipeId);
    const latestRating = item.rating != null && cooked >= (previous?.ratedAt ?? 0);
    history.set(item.recipeId, { count: (previous?.count ?? 0) + 1, last: Math.max(previous?.last ?? 0, cooked),
      rating: latestRating ? item.rating! : previous?.rating ?? null, ratedAt: latestRating ? cooked : previous?.ratedAt ?? 0 });
  }
  for (const id of favoriteIds) {
    const recipe = recipes.get(id);
    if (!recipe) continue;
    for (const ingredient of ingredientIds(recipe)) favoriteIngredients.add(ingredient);
    favoriteTypes.add(recipe.dishType);
  }

  const nextDays = new Date(todayMs + 3 * dayMs).toISOString().slice(0, 10);
  const expiring = new Map<string, { id: string; available: ReturnType<typeof normalizeStock>; expiresOn: string; opened: boolean }[]>();
  const candidates = dated ? dated.lots.filter((lot) => !lot.depleted && (!lot.acquiredOn || lot.acquiredOn <= today))
    : Object.values(details).map((item) => ({ ...item, stock: item.ingredientId ? pantry[item.ingredientId] : undefined }));
  for (const { ingredientId: id, stock, expiresOn, openedOn } of candidates) {
    if (!id || !stock || stock.quantity === null || !expiresOn || expiresOn < today || expiresOn > nextDays) continue;
    const available = normalizeStock(stock.quantity, stock.unit);
    const key = `${id}/${available.unit}`;
    const list = expiring.get(key) ?? [];
    list.push({ id, available, expiresOn, opened: Boolean(openedOn && openedOn <= today) });
    expiring.set(key, list);
  }
  for (const list of expiring.values()) list.sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
  const dishBudget = preferences.dishBudget ??
    (settings.weeklyBudget && settings.mealsPerDay ? settings.weeklyBudget / (7 * settings.mealsPerDay) : null);
  const menuPreferences = { ...DEFAULT_MENU_PREFERENCES, maxMinutes: food.maxMinutes ?? 0, maxDifficulty: food.maxDifficulty ?? 'hard' };
  const cache = new WeakMap<PlannerRecipe, Recommendation | null>();

  function evaluate(input: PlannerRecipe, match?: RecipeMatch): Recommendation | null {
    if (cache.has(input)) return cache.get(input) ?? null;
    if (hidden.has(input.id) || !fitsMenuPreferences(input, menuPreferences)) {
      cache.set(input, null);
      return null;
    }
    const recipe = getCompatibleRecipe(input, restrictions);
    if (!recipe) {
      cache.set(input, null);
      return null;
    }
    const servings = settings.servings ?? recipe.baseServings;
    const matched = match && servings === recipe.baseServings ? match : matchRecipe(recipe, servings);
    const required = new Map<string, number>();
    if (expiring.size) for (const ingredient of recipe.ingredients) {
      const id = ingredient.ingredientId ?? ingredient.pantryId;
      if (!id || ingredient.measurementBasis) continue;
      const scaled = scaleIngredientAmount(ingredient.amount, recipe.baseServings, servings);
      if (!scaled) continue;
      const amount = normalizeRecipeAmount(scaled);
      const key = `${id}/${amount.unit}`;
      if (expiring.has(key)) required.set(key, (required.get(key) ?? 0) + amount.value);
    }
    const usedByIngredient = new Map<string, Recommendation['usesExpiring'][number]>();
    for (const [key, amount] of required) {
      let need = amount;
      for (const { id, available, expiresOn, opened } of expiring.get(key) ?? []) {
        if (need <= 0) break;
        const used = Math.min(need, available.value);
        need -= used;
        if (!usedByIngredient.has(id)) usedByIngredient.set(id, {
          id, expiresOn, opened, used: { ...available, value: used }, remaining: available.value - used, share: used / available.value,
        });
      }
    }
    const usesExpiring = [...usedByIngredient.values()].sort((a, b) =>
      a.expiresOn.localeCompare(b.expiresOn) || b.share - a.share || a.id.localeCompare(b.id, 'en'));
    const nutrition = nutritionEvidence(recipe, goals, settings.mealsPerDay);
    const duration = recipe.cookingTimeMinutes + (recipe.waitingTimeMinutes ?? 0);
    const checkout = matched.basketUnpriced === 0 && matched.unpriced === 0
      ? { amount: matched.basketUah, estimated: matched.basketReference > 0 || matched.reserveUah > 0 }
      : null;
    const affordable = checkout !== null && dishBudget !== null && checkout.amount <= dishBudget;
    const cooked = history.get(recipe.id);
    const daysSince = cooked ? Math.max(0, (todayMs - cooked.last) / dayMs) : null;
    const favorite = favoriteIds.has(recipe.id);
    const ids = ingredientIds(recipe);
    const similar = !favorite && favoriteTypes.has(recipe.dishType) && new Set(ids.filter((id) => favoriteIngredients.has(id))).size >= 2;
    const explicitPreference = food.cuisines.includes(recipe.origin) || ids.some((id) => food.favorites.includes(id)) ||
      preferences.dishTypes.includes(recipe.dishType);
    const novelty = history.size > 0 && !cooked;
    const incompleteAllergens = recipe.ingredients.some(({ ingredientId, pantryId }) => !getIngredient(ingredientId ?? pantryId));

    const expiryWeight = usesExpiring.reduce((sum, { expiresOn, opened, share }) =>
      sum + (5 + (3 - (Date.parse(expiresOn) - todayMs) / dayMs) * 2 + (opened ? 1 : 0)) * share, 0);
    const score = matched.coverage * 22 + (matched.fullyCovered ? 9 : 0) - Math.min(8, matched.missingIngredients) * 1.5 +
      Math.min(22, expiryWeight * (goals.goal === 'less-waste' ? 1.4 : 1)) +
      Math.min(12, personalRecipeScore(recipe, food, goals.goal) * 1.5) +
      (preferences.dishTypes.includes(recipe.dishType) ? 3 : 0) +
      Math.max(0, 4 - duration / 20) + (recipe.difficulty === 'easy' ? 2 : 0) +
      (checkout ? checkout.estimated ? 0 : 2 : -3) +
      (checkout && !matched.fullyCovered ? (checkout.estimated ? 1.5 : 3) / (1 + checkout.amount / 70) : 0) +
      (affordable ? checkout?.estimated ? 2 : 4 : 0) +
      (checkout && !matched.fullyCovered && goals.goal === 'budget' ? Math.max(0, 4 - checkout.amount / 50) : 0) +
      (favorite ? 3 : similar ? 2 : 0) + (novelty ? 2 : daysSince !== null && daysSince >= 30 ? 2 : 0) +
      (cooked ? Math.min(4, cooked.count) + (cooked.rating === null ? 0 : cooked.rating - 3) -
        (daysSince !== null && daysSince < 4 ? 7 : 0) : 0) +
      (nutrition.fit ?? 0) * 8;

    // Food that is already cooked: eating it first wastes nothing and costs nothing. Restrictions were checked above.
    const leftover = settings.leftovers?.get(recipe.id) ?? null;
    const leftoverScore = leftover ? 20 + (leftover.expiresOn && (Date.parse(leftover.expiresOn) - todayMs) / dayMs <= 2 ? 4 : 0) : 0;
    const result = { recipe, score: score + leftoverScore, servings, matched, usesExpiring, leftover, nutrition, duration, checkout, affordable, daysSince,
      favorite, similar, explicitPreference, novelty, incompleteAllergens };
    cache.set(input, result);
    return result;
  }

  return { evaluate, pantry, dated };
}

export interface Recommendation {
  recipe: PlannerRecipe;
  score: number;
  servings: number;
  matched: RecipeMatch;
  usesExpiring: { id: string; expiresOn: string; opened: boolean; used: ReturnType<typeof normalizeStock>; remaining: number; share: number }[];
  leftover: ReadyLeftover | null;
  nutrition: ReturnType<typeof nutritionEvidence>;
  duration: number;
  checkout: { amount: number; estimated: boolean } | null;
  affordable: boolean;
  daysSince: number | null;
  favorite: boolean;
  similar: boolean;
  explicitPreference: boolean;
  novelty: boolean;
  incompleteAllergens: boolean;
}

const sectionFilters = {
  leftovers: (entry: Recommendation) => entry.leftover !== null,
  expiring: (entry: Recommendation) => entry.usesExpiring.length > 0,
  personal: () => true,
  ready: ({ matched }: Recommendation) => matched.fullyCovered,
  few: ({ matched }: Recommendation) => matched.unknownQuantities === 0 &&
    matched.coverage > 0 && matched.missingIngredients >= 1 && matched.missingIngredients <= 2,
  dinner: ({ duration, recipe }: Recommendation) => duration <= 30 && recipe.meals.includes('dinner') && recipe.dishType === 'main',
  budget: (entry: Recommendation) => entry.affordable && !entry.matched.fullyCovered,
  similar: ({ similar }: Recommendation) => similar,
  nutrition: ({ nutrition }: Recommendation) => nutrition.fit !== null && nutrition.fit >= 0.65,
  rediscover: ({ daysSince }: Recommendation) => daysSince !== null && daysSince >= 30,
  new: ({ novelty }: Recommendation) => novelty,
};

export type RecommendationSection = keyof typeof sectionFilters;

export function groupRecommendations(entries: readonly Recommendation[], perSection = 2) {
  const ordered = [...entries].sort((a, b) => b.score - a.score || a.recipe.id.localeCompare(b.recipe.id, 'en'));
  const used = new Set<string>();
  return (Object.entries(sectionFilters) as [RecommendationSection, (entry: Recommendation) => boolean][]).flatMap(([id, matches]) => {
    const recipes = [];
    for (const entry of ordered) {
      if (used.has(entry.recipe.id) || !matches(entry)) continue;
      recipes.push(entry);
      used.add(entry.recipe.id);
      if (recipes.length === perSection) break;
    }
    return recipes.length ? [{ id, recipes }] : [];
  });
}
