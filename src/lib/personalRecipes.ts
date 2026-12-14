import { readGenerated, type GeneratedRecipe } from '@/src/lib/assistant/contract';
import { getIngredient } from '@/src/data/ingredients';
import { STORED_KITCHEN_APPLIANCES, MEAL_OPTIONS } from '@/src/data/planner';
import type { PlannerRecipe, RecipeDifficulty, RecipeDishType } from '@/src/data/plannerRecipes';
import { isBoundedInteger, isEntityId, isPositiveQuantity, isRecipeUnit, isServingCount } from '@/src/lib/domainValidation';
import { asRecord } from '@/src/lib/localStorage';
import { normalizeRecipeSearch } from '@/src/lib/recipeSearch';
import type { RecipeIngredient, RecipeStep, RecipeSummary } from '@/src/types/navigation';
import type { StoredKitchenApplianceId, MealTypeId } from '@/src/types/supermarket';

export const PERSONAL_RECIPES_KEY = 'smakota-personal-recipes';
export const MAX_PERSONAL_RECIPE_SIZE = 48_000;
export const RECIPE_TAG_LIMIT = 12;
export const RECIPE_TAG_LENGTH = 40;
export const PERSONAL_INGREDIENT_LIMIT = 40;
export const PERSONAL_STEP_LIMIT = 24;
export const PERSONAL_RECIPE_LIMIT = 100;
export const PERSONAL_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export const PERSONAL_DISH_TYPES = ['starter', 'soup', 'salad', 'main', 'side', 'dessert', 'bread', 'drink', 'sauce'] as const;

export interface OwnRecipe {
  title: string;
  description: string;
  meal: MealTypeId;
  dishType: RecipeDishType;
  servings: number;
  prepMinutes: number | null;
  cookMinutes: number | null;
  difficulty: RecipeDifficulty;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  appliances: StoredKitchenApplianceId[];
  sourceId: string | null;
  useSourceImage: boolean;
}

export type PersonalRecipe = { archived: boolean } & (
  { kind: 'own'; recipe: OwnRecipe } | { kind: 'ai'; recipe: GeneratedRecipe }
);
export type RecipeProfile = { tags: string[]; rating: number | null };
export interface PersonalRecipes {
  recipes: Record<string, PersonalRecipe>;
  profiles: Record<string, RecipeProfile>;
}

const boundedText = (value: unknown, limit: number) =>
  typeof value === 'string' && value.length <= limit ? value.trim() : undefined;

export function readOwnRecipe(raw: unknown): OwnRecipe | null {
  const { title, description, meal, dishType, servings, prepMinutes, cookMinutes, difficulty,
    ingredients, steps, appliances, sourceId, useSourceImage } = asRecord(raw);
  const name = boundedText(title, 120);
  const summary = boundedText(description, 800);
  const category = MEAL_OPTIONS.find(({ id }) => id === meal);
  const type = PERSONAL_DISH_TYPES.find((value) => value === dishType);
  const level = PERSONAL_DIFFICULTIES.find((value) => value === difficulty);
  const deviceIds = STORED_KITCHEN_APPLIANCES.map(({ id }) => id);
  if (!name || summary === undefined || !category || !type || !level || !isServingCount(servings) ||
      (prepMinutes !== null && !isBoundedInteger(prepMinutes, 0, 1440)) ||
      (cookMinutes !== null && !isBoundedInteger(cookMinutes, 0, 1440)) ||
      !Array.isArray(ingredients) || !ingredients.length || ingredients.length > PERSONAL_INGREDIENT_LIMIT ||
      !Array.isArray(steps) || !steps.length || steps.length > PERSONAL_STEP_LIMIT ||
      !Array.isArray(appliances) || new Set(appliances).size !== appliances.length || !appliances.every((id) => deviceIds.includes(id)) ||
      (sourceId !== null && !isEntityId(sourceId)) || typeof useSourceImage !== 'boolean' || (useSourceImage && sourceId === null)) return null;

  const items: RecipeIngredient[] = [];
  for (const rawItem of ingredients) {
    const { name, note, amount, ingredientId, measurementBasis } = asRecord(rawItem);
    const itemName = boundedText(name, 160);
    const details = note === undefined ? undefined : boundedText(note, 240);
    const known = typeof ingredientId === 'string' ? getIngredient(ingredientId) : undefined;
    const { value, unit } = asRecord(amount);
    if (!itemName || (note !== undefined && details === undefined) || (ingredientId !== undefined && !known) ||
        (measurementBasis !== undefined && measurementBasis !== 'cooked' && measurementBasis !== 'drained') ||
        (amount !== null && (!isPositiveQuantity(value) || !isRecipeUnit(unit)))) return null;
    items.push({ name: itemName, ...(known && { ingredientId: known.id }), ...(details && { note: details }),
      ...(measurementBasis && { measurementBasis }),
      amount: amount === null ? null : { value: value as number, unit: unit as NonNullable<RecipeIngredient['amount']>['unit'] } });
  }
  const instructions: RecipeStep[] = [];
  for (const [index, rawStep] of steps.entries()) {
    const { instruction, title, minutes, scaleMeasurements } = asRecord(rawStep);
    const body = boundedText(instruction, 1200);
    const heading = title === undefined ? undefined : boundedText(title, 160);
    if (!body || (title !== undefined && heading === undefined) ||
        (minutes !== undefined && !isBoundedInteger(minutes, 1, 1440)) ||
        (scaleMeasurements !== undefined && scaleMeasurements !== true)) return null;
    instructions.push({ stepNumber: String(index + 1), instruction: body, ...(heading && { title: heading }),
      ...(minutes !== undefined && { minutes }), ...(scaleMeasurements && { scaleMeasurements }) });
  }
  return { title: name, description: summary, meal: category.id, dishType: type, servings, prepMinutes, cookMinutes,
    difficulty: level, ingredients: items, steps: instructions, appliances, sourceId, useSourceImage };
}

export function readPersonalRecipe(value: unknown): PersonalRecipe | null {
  const { kind, recipe, archived } = asRecord(value);
  if (typeof archived !== 'boolean') return null;
  if (kind === 'own') {
    const draft = readOwnRecipe(recipe);
    return draft ? { kind, recipe: draft, archived } : null;
  }
  if (kind === 'ai') {
    try { return { kind, recipe: readGenerated(recipe, undefined, true), archived }; } catch { return null; }
  }
  return null;
}

export function encodePersonalRecipe(record: PersonalRecipe): string {
  return JSON.stringify({ kind: record.kind, recipe: record.recipe });
}

export function decodePersonalRecipe(content: unknown, archived: unknown): PersonalRecipe | null {
  if (typeof content !== 'string' || content.length > MAX_PERSONAL_RECIPE_SIZE) return null;
  try { return readPersonalRecipe({ ...asRecord(JSON.parse(content)), archived }); } catch { return null; }
}

export function isPersonalRecipeId(id: unknown): id is string {
  return typeof id === 'string' && /^(?:own|ai)-[a-z0-9-]{1,100}$/.test(id);
}

export function readRecipeProfile(value: unknown): RecipeProfile | null {
  const { tags, rating } = asRecord(value);
  if (!Array.isArray(tags) || tags.length > RECIPE_TAG_LIMIT || (rating !== null && !isBoundedInteger(rating, 1, 5))) return null;
  const clean: string[] = [];
  const seen = new Set<string>();
  for (const tag of tags) {
    const name = boundedText(tag, RECIPE_TAG_LENGTH);
    if (!name) return null;
    const key = normalizeRecipeSearch(name);
    if (!seen.has(key)) clean.push(name);
    seen.add(key);
  }
  return { tags: clean, rating };
}

function restoreRecords<T>(raw: unknown, hasId: (id: string) => boolean, read: (value: unknown) => T | null): Record<string, T> {
  return Object.fromEntries(Object.entries(asRecord(raw)).flatMap(([id, rawValue]) => {
    if (!hasId(id)) return [];
    const value = read(rawValue);
    return value === null ? [] : [[id, value]];
  }));
}

export function restorePersonalRecipes(raw: unknown): PersonalRecipes {
  const { recipes, profiles } = asRecord(raw);
  return { recipes: restoreRecords(recipes, isPersonalRecipeId, readPersonalRecipe),
    profiles: restoreRecords(profiles, isEntityId, readRecipeProfile) };
}

export const personalRecipesSchema = { key: PERSONAL_RECIPES_KEY, version: 1, versions: [1], restore: restorePersonalRecipes };

export function copyCatalogRecipe(source: PlannerRecipe, recipe: RecipeSummary): OwnRecipe {
  const prepMinutes = recipe.preparationTimeMinutes ?? null;
  return {
    title: recipe.title, description: recipe.shortDescription, meal: source.meals[0] ?? 'dinner',
    dishType: source.dishType, servings: source.baseServings, prepMinutes,
    cookMinutes: Math.max(0, source.cookingTimeMinutes - (prepMinutes ?? 0)), difficulty: source.difficulty,
    ingredients: recipe.ingredients.map(({ name, note, amount, ingredientId, pantryId, measurementBasis }) =>
      ({ name, note, amount, ingredientId: ingredientId ?? pantryId, measurementBasis })),
    steps: recipe.steps ?? [], appliances: [...source.appliances], sourceId: source.id, useSourceImage: Boolean(source.imageSrc),
  };
}
