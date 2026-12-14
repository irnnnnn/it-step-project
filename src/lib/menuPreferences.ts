import { getRecipeCollection } from '@/src/data/recipeCollections';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import type { RecipeVibeId } from '@/src/types/supermarket';

export const MENU_MODES = ['economy', 'balanced', 'variety'] as const;
export type MenuMode = typeof MENU_MODES[number];
// One-off strategies for a single auto-planning run. Only MENU_MODES are persisted and synced.
export const MENU_RUN_MODES = ['balanced', 'economy', 'quick', 'pantry', 'variety'] as const;
export type MenuRunMode = typeof MENU_RUN_MODES[number];

export const MENU_TIME_LIMITS = [0, 30, 45, 60, 90, 120] as const;
export type MenuTimeLimit = typeof MENU_TIME_LIMITS[number];

export interface MenuPreferences {
  mode: MenuMode;
  useLeftovers: boolean;
  maxMinutes: MenuTimeLimit;
  maxDifficulty: PlannerRecipe['difficulty'];
}

export const DEFAULT_MENU_PREFERENCES: MenuPreferences = {
  mode: 'balanced', useLeftovers: false, maxMinutes: 0, maxDifficulty: 'hard',
};

export const MENU_DIFFICULTY = { easy: 0, medium: 1, hard: 2 };
const common = new Set([
  'potato', 'onion', 'garlic', 'carrot', 'cabbage', 'beetroot', 'tomato', 'cucumber', 'zucchini', 'apples',
  'chicken_fillet', 'chicken_thigh', 'chicken_thigh_fillet', 'pork', 'pork_shoulder', 'hake', 'eggs',
  'rice', 'buckwheat', 'pasta', 'flour', 'oats', 'milk', 'butter', 'sour_cream', 'oil', 'cottage_cheese',
  'white_bread', 'rye_bread', 'salt', 'pepper', 'sugar', 'water', 'dill', 'parsley', 'black_pepper',
]);
const hot = new Set(['chilli', 'chilli_flakes', 'hot_paprika', 'dried_chilli', 'harissa', 'gochujang']);
const summer = new Set(['cucumber', 'tomato', 'pepper', 'zucchini', 'eggplant', 'cherries', 'berries']);
const autumnWinter = new Set(['pumpkin', 'beetroot', 'carrot', 'cabbage', 'apples', 'potato', 'sauerkraut']);
const spring = new Set(['radish', 'spring_onion', 'sorrel', 'spinach', 'green_peas']);

export function currentMenuMonth(now = new Date()) {
  return Number(new Intl.DateTimeFormat('en', { month: 'numeric', timeZone: 'Europe/Kyiv' }).format(now));
}

export function totalRecipeMinutes(recipe: PlannerRecipe) {
  return (recipe.cookingTimeMinutes ?? 0) + (recipe.waitingTimeMinutes ?? 0);
}

export function fitsMenuPreferences(recipe: PlannerRecipe, preferences: MenuPreferences) {
  return (MENU_DIFFICULTY[recipe.difficulty] ?? 0) <= MENU_DIFFICULTY[preferences.maxDifficulty] &&
    (!preferences.maxMinutes || totalRecipeMinutes(recipe) <= preferences.maxMinutes);
}

export function menuRecipePenalty(recipe: PlannerRecipe, month: number, children: number, vibes: readonly RecipeVibeId[]) {
  const season = month >= 6 && month <= 8 ? summer : month >= 3 && month <= 5 ? spring : autumnWinter;
  const ids = recipe.pantryIds ?? recipe.ingredients.flatMap(({ ingredientId, pantryId }) => ingredientId ?? pantryId ?? []);
  const group = getRecipeCollection(recipe.id);
  return (MENU_DIFFICULTY[recipe.difficulty] ?? 0) * 7 + Math.min(totalRecipeMinutes(recipe), 150) / 10 +
    (group === 'occasion' ? 14 : group === 'international' ? 5 : 0) +
    ids.filter((id) => !common.has(id)).length * 1.15 - Math.min(3, ids.filter((id) => season.has(id)).length) * 2 -
    (recipe.vibes?.filter((vibe) => vibes.includes(vibe)).length ?? 0) * 6 +
    (children > 0 && ids.some((id) => hot.has(id)) ? 16 : 0);
}
