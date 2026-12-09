import { getIngredient } from '@/src/data/ingredients';
import { COMMON_DISLIKES, DIET_STYLES, KITCHEN_APPLIANCES, MAJOR_ALLERGENS, MEAL_OPTIONS } from '@/src/data/planner';
import { isPantryQuantity, isPantryUnit } from '@/src/data/pantryStock';
import { asRecord } from '@/src/lib/localStorage';
import { isPantryDate } from '@/src/lib/pantryDetails';
import type { RecipeRestrictions } from '@/src/lib/recipeMatching';

export const MAX_MESSAGE = 1200;
export const MAX_REQUEST_BYTES = 16_384;
export const MAX_TURNS = 6;
export const MAX_CANDIDATES = 8;
export const intents = ['ideas', 'recipe', 'substitute', 'plan', 'shopping'] as const;
export type Intent = typeof intents[number];
export type Turn = { role: 'user' | 'assistant'; text: string };
const appliances = KITCHEN_APPLIANCES.map(({ id }) => id);
const allergens = MAJOR_ALLERGENS.map(({ id }) => id);
const dislikes = COMMON_DISLIKES.map(({ id }) => id);
const diets = DIET_STYLES.map(({ id }) => id);
const meals = MEAL_OPTIONS.map(({ id }) => id);
const units = ['g', 'ml', 'piece', 'tbsp', 'tsp'] as const;
const idPattern = /^[a-z0-9][a-z0-9_-]{0,119}$/;

function enumValue<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && allowed.includes(value as T);
}
function text(value: unknown, max: number) {
  return typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : undefined;
}
function list<T>(value: unknown, count: number, read: (item: unknown) => T | undefined): T[] {
  if (!Array.isArray(value) || value.length > count) throw new Error('invalid');
  return value.map((item) => {
    const parsed = read(item);
    if (parsed === undefined) throw new Error('invalid');
    return parsed;
  });
}
const unique = <T,>(items: T[]) => [...new Set(items)];
const id = (item: unknown) => typeof item === 'string' && idPattern.test(item) ? item : undefined;
const ingredientId = (item: unknown) => typeof item === 'string' && getIngredient(item) ? item : undefined;
function integer(value: unknown, min: number, max: number) {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : undefined;
}
function optionalInteger(value: unknown, min: number, max: number) {
  if (value === undefined || value === null) return undefined;
  const checked = integer(value, min, max);
  if (checked === undefined) throw new Error('invalid');
  return checked;
}
function decimal(value: unknown, min: number, max: number) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : undefined;
}
function pick<T extends string>(values: readonly T[], value: unknown, limit = values.length) {
  return unique(list(value ?? [], limit, (item) => enumValue(item, values) ? item : undefined));
}

export function readRestrictions(value: unknown): RecipeRestrictions {
  const v = asRecord(value);
  return {
    selectedAllergens: pick(allergens, v.selectedAllergens),
    selectedDislikes: pick(dislikes, v.selectedDislikes),
    selectedDiet: enumValue(v.selectedDiet, diets) ? v.selectedDiet : 'no_limits',
    accountDiet: enumValue(v.accountDiet, diets) ? v.accountDiet : undefined,
    selectedAppliances: v.selectedAppliances === undefined ? undefined : pick(appliances, v.selectedAppliances),
    avoidedIngredients: unique(list(v.avoidedIngredients ?? [], 60, ingredientId)),
  };
}

export function readRequest(raw: unknown) {
  const v = asRecord(raw);
  const message = text(v.message, MAX_MESSAGE);
  if (!message || !enumValue(v.language, ['uk', 'en'] as const) || !enumValue(v.intent, intents)) throw new Error('invalid');
  const context = v.context === undefined ? undefined : asRecord(v.context);
  const pantry = list(context?.pantry ?? [], 24, (value) => {
    const { ingredient, quantity, unit, expiresOn } = asRecord(value);
    if (!ingredientId(ingredient) || (expiresOn != null && !isPantryDate(expiresOn))) return;
    const dates = typeof expiresOn === 'string' ? { expiresOn } : {};
    if (quantity === null && unit === null) return { ingredient: ingredient as string, quantity, unit, ...dates };
    if (isPantryUnit(unit) && isPantryQuantity(quantity, unit)) return { ingredient: ingredient as string, quantity, unit, ...dates };
  });
  const goals = asRecord(context?.goals);
  return {
    message, language: v.language, intent: v.intent,
    recipeId: id(v.recipeId),
    candidates: unique(list(v.candidates ?? [], MAX_CANDIDATES, id)),
    history: list(v.history ?? [], MAX_TURNS, (item) => {
      const turn = asRecord(item);
      const content = text(turn.text, MAX_MESSAGE);
      if (content && enumValue(turn.role, ['user', 'assistant'] as const)) return { role: turn.role, text: content };
    }),
    context: context && {
      restrictions: readRestrictions(context.restrictions),
      pantry,
      adults: integer(context.adults, 0, 12), children: integer(context.children, 0, 12),
      servings: integer(context.servings, 1, 24), budget: integer(context.budget, 0, 15000),
      liked: unique(list(context.liked ?? [], 12, ingredientId)),
      favorites: unique(list(context.favorites ?? [], 12, id)),
      menu: unique(list(context.menu ?? [], 14, id)),
      goals: { kcal: integer(goals.kcal, 1, 16000), proteinG: decimal(goals.proteinG, 0, 1000),
        fatG: decimal(goals.fatG, 0, 1000), carbsG: decimal(goals.carbsG, 0, 2000) },
    },
  };
}
export type AssistantRequest = ReturnType<typeof readRequest>;

export function safeCopy(value: unknown, max: number) {
  const content = text(value, max);
  if (!content || /(?:https?:\/\/|www\.|<\/?[a-z]|(?:\d[\d\s.,]*\s*(?:₴|грн|UAH|USD|EUR)|[$€]\s*\d))/iu.test(content)) return undefined;
  return content;
}

export function readGenerated(value: unknown) {
  const v = asRecord(value);
  const title = safeCopy(v.title, 100);
  const description = safeCopy(v.description, 360);
  const servings = integer(v.servings, 1, 24);
  const minutes = integer(v.minutes, 1, 360);
  const ingredients = list(v.ingredients, 18, (item) => {
    const row = asRecord(item);
    const ingredient = ingredientId(row.id);
    const quantity = decimal(row.quantity, 0.05, 15000);
    if (ingredient && quantity !== undefined && enumValue(row.unit, units)) return { id: ingredient, quantity, unit: row.unit };
  });
  const steps = list(v.steps, 12, (step) => safeCopy(step, 420));
  if (!title || !description || !servings || !minutes || ingredients.length < 2 || steps.length < 3 ||
      new Set(ingredients.map(({ id }) => id)).size !== ingredients.length) throw new Error('invalid');
  return { title, description, servings, minutes, ingredients, steps, appliances: pick(appliances, v.appliances) };
}
export type GeneratedRecipe = ReturnType<typeof readGenerated>;

export function readPlan(value: unknown) {
  const v = asRecord(value);
  return {
    days: optionalInteger(v.days, 1, 7),
    meals: pick(meals, v.meals),
    adults: optionalInteger(v.adults, 0, 12),
    children: optionalInteger(v.children, 0, 12),
    servings: optionalInteger(v.servings, 1, 24),
    budget: optionalInteger(v.budget, 0, 15000),
    maxMinutes: optionalInteger(v.maxMinutes, 5, 360),
  };
}
export type PlanRequest = ReturnType<typeof readPlan>;

export function readModelReply(raw: unknown) {
  const v = asRecord(raw);
  const answer = safeCopy(v.answer, MAX_MESSAGE);
  if (!answer) throw new Error('invalid');
  return {
    answer,
    recipeIds: unique(list(v.recipeIds ?? [], 4, id)),
    restrictions: readRestrictions(v.restrictions),
    plan: v.plan == null ? undefined : readPlan(v.plan),
    generated: v.generated == null ? undefined : readGenerated(v.generated),
  };
}

export type Reply = {
  answer: string; recipeIds: string[]; restrictions: RecipeRestrictions; plan?: PlanRequest;
  generated?: GeneratedRecipe;
  substitution?: { recipeId: string; index: number; ruleId: string }[];
};

export function readReply(raw: unknown): Reply {
  const parsed = readModelReply(raw);
  const rows = asRecord(raw).substitution;
  return { ...parsed, substitution: rows === undefined ? undefined : list(rows, 36, (item) => {
    const row = asRecord(item);
    const recipeId = id(row.recipeId), ruleId = id(row.ruleId), index = integer(row.index, 0, 40);
    if (recipeId && ruleId && index !== undefined) return { recipeId, ruleId, index };
  }) };
}
