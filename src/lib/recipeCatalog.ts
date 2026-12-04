import { EMPTY_PANTRY_STARTERS, getRecipeCollection, type RecipeCollectionId } from '@/src/data/recipeCollections';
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
import { estimateRecipeServingCost, getRecipePriceIndex } from '@/src/lib/recipeServingCost';
import { getRecipeSearchFields, normalizeRecipeSearch } from '@/src/lib/recipeSearch';

const unrestricted: RecipeRestrictions = { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' };

export interface RecipeCatalogFilters {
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

export type RecipeCatalogSort = 'pantry' | 'price' | 'price_desc' | 'purchase' | 'purchase_desc' | 'calories' | 'calories_desc' | 'time' | 'time_desc';

type ServingCost = ReturnType<typeof estimateRecipeServingCost>;
const costsByStore = new WeakMap<SupermarketInfo, WeakMap<PlannerRecipe, ServingCost>>();

export function buildRecipeCatalog(recipes: readonly PlannerRecipe[], pantry: Readonly<Record<string, PantryStock>>, store: SupermarketInfo) {
  const prices = getRecipePriceIndex(store);
  const matchRecipe = createRecipeMatcher(pantry, store);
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
      searchFields: getRecipeSearchFields(recipe),
    };
  });
}

type CatalogEntry = ReturnType<typeof buildRecipeCatalog>[number];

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
  return compareRecipeMatches(a, b);
}

function belowLimit(rawLimit: string, value: number): boolean {
  return rawLimit === '' || value <= Number(rawLimit);
}

function comparePrice(a: CatalogEntry, b: CatalogEntry, direction: 1 | -1): number {
  return Number(a.price.unpriced > 0) - Number(b.price.unpriced > 0) ||
    direction * (a.price.amountUah - b.price.amountUah);
}

function compareCalories(a: CatalogEntry, b: CatalogEntry, direction: 1 | -1) {
  return Number(a.recipe.ingredientVariant?.nutrition === 'partial') - Number(b.recipe.ingredientVariant?.nutrition === 'partial') ||
    direction * (a.recipe.nutrition.kcal - b.recipe.nutrition.kcal);
}

const sorters: Record<RecipeCatalogSort, (a: CatalogEntry, b: CatalogEntry) => number> = {
  pantry: compareCatalogMatches,
  price: (a, b) => comparePrice(a, b, 1),
  price_desc: (a, b) => comparePrice(a, b, -1),
  purchase: compareRecipePurchaseCosts,
  purchase_desc: (a, b) => compareRecipePurchaseCosts(a, b, -1),
  calories: (a, b) => compareCalories(a, b, 1),
  calories_desc: (a, b) => compareCalories(a, b, -1),
  time: (a, b) => a.totalMinutes - b.totalMinutes,
  time_desc: (a, b) => b.totalMinutes - a.totalMinutes,
};

export function getCatalogRestrictions(preferences: RecipeRestrictions, includePlannerSettings: boolean): RecipeRestrictions {
  return includePlannerSettings ? preferences : { ...unrestricted, selectedAllergens: preferences.selectedAllergens };
}

export function filterRecipeCatalog(
  catalog: readonly CatalogEntry[],
  filters: RecipeCatalogFilters,
  search: string,
  sort: RecipeCatalogSort,
  restrictions: RecipeRestrictions = unrestricted,
) {
  const query = normalizeRecipeSearch(search);
  let blockedByPreferences = false;

  const entries = catalog.flatMap((entry) => {
    const { recipe, collection, price, totalMinutes, missingIngredients, fullyCovered, searchFields } = entry;
    if (
      (query && !searchFields.some((field) => field.includes(query))) ||
      (filters.meal !== 'any' && recipe.category !== filters.meal) ||
      (filters.collection !== 'any' && collection !== filters.collection) ||
      !isCompatibleDiet(recipe, filters.diet) ||
      (filters.difficulty !== 'any' && recipe.difficulty !== filters.difficulty) ||
      (filters.origin !== 'any' && recipe.origin !== filters.origin) ||
      (filters.dishType !== 'any' && recipe.dishType !== filters.dishType) ||
      !belowLimit(filters.maxMinutes, totalMinutes) ||
      (filters.maxCalories !== '' && (recipe.ingredientVariant?.nutrition === 'partial' || !belowLimit(filters.maxCalories, recipe.nutrition.kcal))) ||
      !belowLimit(filters.maxMissing, missingIngredients) ||
      (filters.maxPrice !== '' && (price.unpriced > 0 || !belowLimit(filters.maxPrice, price.amountUah))) ||
      (filters.maxPurchaseCost !== '' && (entry.unpriced > 0 || !belowLimit(filters.maxPurchaseCost, entry.estimatedBuyUah))) ||
      (filters.pantryOnly && !fullyCovered)
    ) return [];

    const compatible = getCompatibleRecipe(recipe, restrictions, filters.appliance);
    if (compatible) return [compatible === recipe ? entry : { ...entry, recipe: compatible }];
    if (filters.appliance === 'any' || getCompatibleRecipe(recipe, unrestricted, filters.appliance)) {
      blockedByPreferences = true;
    }
    return [];
  });

  const compare = sorters[sort];
  entries.sort(sort === 'pantry' ? compare : (a, b) => compare(a, b) || compareRecipeMatches(a, b));
  return { entries, blockedByPreferences: entries.length === 0 && blockedByPreferences };
}
