import type { DatedPantry } from './groceryRequirements';
import { EMPTY_PANTRY_STARTERS, getRecipeCollection, type RecipeCollectionId } from '@/src/data/recipeCollections';
import { BATCH_COOKING_RECIPES, type RecipeThemeId } from '@/src/data/recipeThemes';
import type { PantryStock } from '@/src/data/pantryStock';
import type { PlannerRecipe, RecipeDifficulty, RecipeDishType } from '@/src/data/plannerRecipes';
import type { DietStyleId, SupermarketInfo } from '@/src/types/supermarket';
import {
  compareRecipeMatches,
  compareRecipePurchaseCosts,
  createRecipeMatcher,
  getCompatibleRecipe,
  isCompatibleDiet,
  type RecipeApplianceFilter,
  type RecipeRestrictions,
} from '@/src/lib/recipeMatching';
import type { UserPayload } from '@/src/lib/firebase/userSchema';
import { personalRecipeScore } from '@/src/lib/accountPlanning';
import { DEFAULT_MENU_PREFERENCES, fitsMenuPreferences } from '@/src/lib/menuPreferences';
import { estimateRecipeServingCost, getRecipePriceIndex } from '@/src/lib/recipeServingCost';
import { getRecipeSearchIndex, prepareRecipeQuery, rankRecipeSearch } from '@/src/lib/recipeSearch';
import type { Recommendation } from '@/src/lib/recommendations';

const unrestricted: RecipeRestrictions = { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' };

export interface RecipeCatalogFilters {
  theme: RecipeThemeId | 'any';
  meal: PlannerRecipe['category'] | 'any';
  collection: RecipeCollectionId | 'any';
  diet: DietStyleId;
  maxMinutes: string;
  difficulty: RecipeDifficulty | 'any';
  maxCalories: string;
  maxPrice: string;
  maxPurchaseCost: string;
  maxMissing: string;
  origin: string;
  appliance: RecipeApplianceFilter;
  dishType: RecipeDishType | 'any';
  pantryOnly: boolean;
}

export const DEFAULT_RECIPE_FILTERS: RecipeCatalogFilters = {
  theme: 'any',
  meal: 'any',
  collection: 'any',
  diet: 'no_limits',
  maxMinutes: '',
  difficulty: 'any',
  maxCalories: '',
  maxPrice: '',
  maxPurchaseCost: '',
  maxMissing: '',
  origin: 'any',
  appliance: 'any',
  dishType: 'any',
  pantryOnly: false,
};

export type RecipeCatalogSort = 'pantry' | 'stock' | 'missing' | 'personal' | 'expiring' | 'nutrition' |
  'price' | 'price_desc' | 'purchase' | 'purchase_desc' | 'calories' | 'calories_desc' | 'time' | 'time_desc';

type ServingCost = ReturnType<typeof estimateRecipeServingCost>;
const costsByStore = new WeakMap<SupermarketInfo, WeakMap<PlannerRecipe, ServingCost>>();

export function buildRecipeCatalog(recipes: readonly PlannerRecipe[], pantry: Readonly<Record<string, PantryStock>>, store: SupermarketInfo, dated?: DatedPantry) {
  const prices = getRecipePriceIndex(store);
  const matchRecipe = createRecipeMatcher(pantry, store, dated);
  let costs = costsByStore.get(store);
  if (!costs) costsByStore.set(store, costs = new WeakMap());
  const servingCosts = costs;
  return recipes.map((recipe) => {
    let price = servingCosts.get(recipe);
    if (!price) {
      price = estimateRecipeServingCost(recipe, prices);
      servingCosts.set(recipe, price);
    }
    return {
      ...matchRecipe(recipe, recipe.baseServings),
      collection: getRecipeCollection(recipe.id),
      price,
      totalMinutes: recipe.cookingTimeMinutes + (recipe.waitingTimeMinutes ?? 0),
      searchIndex: getRecipeSearchIndex(recipe),
    };
  });
}

export type CatalogEntry = ReturnType<typeof buildRecipeCatalog>[number] & { recommendation?: Recommendation };

export function isPersonalRecipeSort(sort: RecipeCatalogSort) {
  return sort === 'personal' || sort === 'expiring' || sort === 'nutrition';
}

function isHomeCollection(collection: CatalogEntry['collection']) {
  return collection === 'everyday' || collection === 'budget' || collection === 'traditional';
}

function matchesTheme(entry: CatalogEntry, theme: RecipeCatalogFilters['theme'], hasPantryMatches: boolean): boolean {
  const { collection, recipe, totalMinutes, coverage, fullyCovered } = entry;
  switch (theme) {
    case 'any': return true;
    case 'home': return isHomeCollection(collection);
    case 'today': return totalMinutes <= 45 && recipe.difficulty === 'easy' && (isHomeCollection(collection) || fullyCovered);
    case 'pantry': return !hasPantryMatches || coverage > 0 || fullyCovered;
    case 'quick': return totalMinutes <= 30;
    case 'budget': return collection === 'budget';
    case 'leftovers': return recipe.useLeftovers === true;
    case 'batch': return BATCH_COOKING_RECIPES.has(recipe.id);
    case 'ukrainian': return recipe.origin === 'UA' || collection === 'traditional';
    case 'breakfast': return recipe.meals.includes('breakfast');
    case 'main_meals': return recipe.meals.includes('lunch') || recipe.meals.includes('dinner');
    case 'baking': return recipe.dishType === 'bread' || recipe.dishType === 'dessert';
  }
}

export function hasMeasuredPantryMatches(catalog: readonly CatalogEntry[]) {
  return catalog.some(({ coverage, fullyCovered }) => coverage > 0 || fullyCovered);
}

function everydayPriority(entry: CatalogEntry): number {
  const { collection, recipe, totalMinutes } = entry;
  if (collection === 'occasion') return 4;
  if (!collection || collection === 'international') return 3;
  const usesBasicEquipment = recipe.appliances.every((id) => id === 'stove' || id === 'oven');
  if (recipe.difficulty !== 'easy' || totalMinutes > 60 || !usesBasicEquipment) return 2;
  return EMPTY_PANTRY_STARTERS.has(recipe.id) ? 0 : 1;
}

function compareCatalogMatches(a: CatalogEntry, b: CatalogEntry): number {
  if (a.pantryStatus === 'empty' && b.pantryStatus === 'empty') {
    return everydayPriority(a) - everydayPriority(b) || compareRecipeMatches(a, b);
  }
  if (!a.coverage && !b.coverage) {
    return everydayPriority(a) - everydayPriority(b) || compareRecipeMatches(a, b);
  }
  return Number(b.fullyCovered) - Number(a.fullyCovered) ||
    Number(b.coverage > 0) - Number(a.coverage > 0) ||
    a.missingIngredients - b.missingIngredients ||
    compareRecipePurchaseCosts(a, b) ||
    compareRecipeMatches(a, b);
}

function belowLimit(rawLimit: string, value: number): boolean {
  return rawLimit === '' || value <= Number(rawLimit);
}

function comparePrice(a: CatalogEntry, b: CatalogEntry, direction: 1 | -1): number {
  return Number(a.price.unpriced > 0) - Number(b.price.unpriced > 0) ||
    direction * (a.price.amountUah - b.price.amountUah);
}

function compareCalories(a: CatalogEntry, b: CatalogEntry, direction: 1 | -1) {
  return Number(!a.recipe.nutrition || a.recipe.ingredientVariant?.nutrition === 'partial') - Number(!b.recipe.nutrition || b.recipe.ingredientVariant?.nutrition === 'partial') ||
    direction * ((a.recipe.nutrition?.kcal ?? 0) - (b.recipe.nutrition?.kcal ?? 0));
}

const sorters: Record<RecipeCatalogSort, (a: CatalogEntry, b: CatalogEntry) => number> = {
  pantry: compareCatalogMatches,
  stock: (a, b) => b.requiredIngredients - b.missingIngredients - (a.requiredIngredients - a.missingIngredients),
  missing: (a, b) => a.missingIngredients - b.missingIngredients,
  personal: compareCatalogMatches,
  expiring: compareCatalogMatches,
  nutrition: compareCatalogMatches,
  price: (a, b) => comparePrice(a, b, 1),
  price_desc: (a, b) => comparePrice(a, b, -1),
  purchase: compareRecipePurchaseCosts,
  purchase_desc: (a, b) => compareRecipePurchaseCosts(a, b, -1),
  calories: (a, b) => compareCalories(a, b, 1),
  calories_desc: (a, b) => compareCalories(a, b, -1),
  time: (a, b) => a.totalMinutes - b.totalMinutes,
  time_desc: (a, b) => b.totalMinutes - a.totalMinutes,
};

const sortedCatalogs = new WeakMap<readonly CatalogEntry[], Map<RecipeCatalogSort, CatalogEntry[]>>();

function orderCatalog(catalog: readonly CatalogEntry[], sort: RecipeCatalogSort) {
  let bySort = sortedCatalogs.get(catalog);
  if (!bySort) sortedCatalogs.set(catalog, bySort = new Map());
  let entries = bySort.get(sort);
  if (!entries) {
    const compare = sorters[sort];
    entries = [...catalog].sort(sort === 'pantry' ? compare : (a, b) => compare(a, b) || compareRecipeMatches(a, b));
    bySort.set(sort, entries);
  }
  return entries;
}

export function getCatalogRestrictions(preferences: RecipeRestrictions, includePlannerSettings: boolean): RecipeRestrictions {
  return includePlannerSettings ? preferences : { ...unrestricted, selectedAllergens: preferences.selectedAllergens };
}

export function filterRecipeCatalog(
  catalog: readonly CatalogEntry[],
  filters: RecipeCatalogFilters,
  search: string,
  sort: RecipeCatalogSort,
  restrictions: RecipeRestrictions = unrestricted,
  food?: UserPayload<'foodPreferences'>,
  goal?: UserPayload<'nutritionGoals'>['goal'],
  recommend?: (recipe: PlannerRecipe, match: CatalogEntry) => Recommendation | null,
) {
  const query = prepareRecipeQuery(search);
  const hasPantryMatches = filters.theme === 'pantry' && hasMeasuredPantryMatches(catalog);
  let blockedByPreferences = false;
  const ranks: CatalogEntry[][] = [[], [], [], [], [], []];
  const personalized = recommend && isPersonalRecipeSort(sort) ? recommend : undefined;
  for (const entry of personalized ? catalog : orderCatalog(catalog, sort)) {
    const { recipe, collection, price, totalMinutes, missingIngredients, fullyCovered } = entry;
    if (
      !matchesTheme(entry, filters.theme, hasPantryMatches) ||
      (food && !fitsMenuPreferences(recipe, { ...DEFAULT_MENU_PREFERENCES,
        maxMinutes: food.maxMinutes ?? 0, maxDifficulty: food.maxDifficulty ?? 'hard' })) ||
      (filters.meal !== 'any' && recipe.category !== filters.meal) ||
      (filters.collection !== 'any' && collection !== filters.collection) ||
      !isCompatibleDiet(recipe, filters.diet) ||
      (filters.difficulty !== 'any' && recipe.difficulty !== filters.difficulty) ||
      (filters.origin !== 'any' && recipe.origin !== filters.origin) ||
      (filters.dishType !== 'any' && recipe.dishType !== filters.dishType) ||
      !belowLimit(filters.maxMinutes, totalMinutes) ||
      (filters.maxCalories !== '' && (!recipe.nutrition || recipe.ingredientVariant?.nutrition === 'partial' || !belowLimit(filters.maxCalories, recipe.nutrition.kcal))) ||
      !belowLimit(filters.maxMissing, missingIngredients) ||
      (filters.maxPrice !== '' && (price.unpriced > 0 || !belowLimit(filters.maxPrice, price.amountUah))) ||
      (filters.maxPurchaseCost !== '' && (entry.unpriced > 0 || !belowLimit(filters.maxPurchaseCost, entry.estimatedBuyUah))) ||
      (filters.pantryOnly && !fullyCovered)
    ) continue;

    const rank = rankRecipeSearch(entry.searchIndex, query);
    if (rank === null) continue;
    const compatible = getCompatibleRecipe(recipe, restrictions, filters.appliance);
    if (compatible) {
      const recommendation = personalized?.(compatible, entry);
      if (personalized && !recommendation) continue;
      ranks[sort === 'pantry' || personalized ? rank : 0].push(recommendation
        ? { ...entry, ...recommendation.matched, recipe: compatible, recommendation }
        : compatible === recipe ? entry : { ...entry, recipe: compatible });
    } else if (filters.appliance === 'any' || getCompatibleRecipe(recipe, unrestricted, filters.appliance)) {
      blockedByPreferences = true;
    }
  }
  if (personalized) {
    for (const rank of ranks) rank.sort((a, b) => {
      const left = a.recommendation!;
      const right = b.recommendation!;
      return (sort === 'expiring' ? right.usesExpiring.length - left.usesExpiring.length :
        sort === 'nutrition' ? (right.nutrition.fit ?? -1) - (left.nutrition.fit ?? -1) : 0) ||
        right.score - left.score || a.recipe.id.localeCompare(b.recipe.id, 'en');
    });
  }
  if (sort === 'pantry' && food && (food.cuisines.length || food.favorites.length || goal === 'quick' || goal === 'protein')) {
    for (const rank of ranks) rank.sort((a, b) => Number(b.fullyCovered) - Number(a.fullyCovered) ||
      Number(b.coverage > 0) - Number(a.coverage > 0) || personalRecipeScore(b.recipe, food, goal) - personalRecipeScore(a.recipe, food, goal));
  }
  const entries = ranks.flat();
  return { entries, blockedByPreferences: entries.length === 0 && blockedByPreferences };
}
