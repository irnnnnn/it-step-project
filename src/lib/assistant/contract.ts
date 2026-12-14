import { getIngredient } from '@/src/data/ingredients';
import { activeAppliances, COMMON_DISLIKES, DIET_STYLES, MAJOR_ALLERGENS, MEAL_OPTIONS, mentionsOutdoorHeat, STORED_KITCHEN_APPLIANCES } from '@/src/data/planner';
import { isPantryQuantity, isPantryUnit } from '@/src/data/pantryStock';
import { asRecord } from '@/src/lib/localStorage';
import { isPantryDate } from '@/src/lib/pantryDetails';
import type { RecipeRestrictions } from '@/src/lib/recipeMatching';

export const MAX_MESSAGE = 1200;
export const MAX_REQUEST_BYTES = 16_384;
export const MAX_MODEL_BYTES = 28_000;
export const MAX_TURNS = 6;
export const MAX_CANDIDATES = 8;
export const MAX_RECIPE_CARDS = 4;
/** Request-only exclusions such as «без м’яса» name a whole product family (~50 ids). */
export const MAX_AVOIDED_INGREDIENTS = 200;
export const MAX_GENERATED_RECIPES = 3;
export const intents = ['ideas', 'recipe', 'substitute', 'plan', 'shopping'] as const;
export type Intent = typeof intents[number];
export type Turn = { role: 'user' | 'assistant'; text: string };
const storedAppliances = STORED_KITCHEN_APPLIANCES.map(({ id }) => id);
const appliances = activeAppliances(storedAppliances);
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
    selectedAppliances: v.selectedAppliances === undefined ? undefined : activeAppliances(pick(storedAppliances, v.selectedAppliances)),
    avoidedIngredients: unique(list(v.avoidedIngredients ?? [], MAX_AVOIDED_INGREDIENTS, ingredientId)),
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
  if (!content || /(?:https?:\/\/|www\.|<\/?[a-z]|\d[\d\s.,]*\s*(?:₴|грн|UAH|USD|EUR)|[$€]\s*\d)/iu.test(content)) return undefined;
  return content;
}

function modelCopy(value: unknown, max: number) {
  const content = safeCopy(value, max);
  if (!content || /\d[\d\s.,]*\s*(?:грив(?:ень|ні|ня)|ккал|kcal|calories|калорій|калорий)/iu.test(content) ||
      /\d+\s*(?:g|г)\s+(?:of\s+)?(?:protein|fat|carbs|білк\p{L}*|жир\p{L}*|вуглевод\p{L}*)/iu.test(content)) return undefined;
  return content;
}

export function readGenerated(value: unknown, copy = safeCopy, allowLegacy = false) {
  const v = asRecord(value);
  const title = copy(v.title, 100);
  const description = copy(v.description, 360);
  const servings = integer(v.servings, 1, 24);
  const minutes = integer(v.minutes, 1, 360);
  const ingredients = list(v.ingredients, 18, (item) => {
    const row = asRecord(item);
    const ingredient = ingredientId(row.id);
    const quantity = decimal(row.quantity, 0.05, 15000);
    if (ingredient && quantity !== undefined && enumValue(row.unit, units)) return { id: ingredient, quantity, unit: row.unit };
  });
  const steps = list(v.steps, 12, (step) => copy(step, 420));
  if (!title || !description || !servings || !minutes || ingredients.length < 2 || steps.length < 3 ||
      new Set(ingredients.map(({ id }) => id)).size !== ingredients.length ||
      (!allowLegacy && steps.some(mentionsOutdoorHeat))) throw new Error('invalid');
  return { title, description, servings, minutes, ingredients, steps, appliances: pick(allowLegacy ? storedAppliances : appliances, v.appliances) };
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

type OptionalField = 'recipeIds' | 'plan' | 'generated' | 'generatedRecipes' | 'sections';

function readSection(value: unknown, copy: typeof safeCopy) {
  const { title, items } = asRecord(value);
  const heading = copy(title, 80);
  const points = list(items, 8, (item) => copy(item, 320));
  if (!heading || !points.length) throw new Error('invalid');
  return { title: heading, items: points };
}

function readAnswer(raw: unknown, copy: typeof safeCopy, onInvalid?: (field: OptionalField) => void, allowLegacy = false) {
  const v = asRecord(raw);
  const answer = copy(v.answer, MAX_MESSAGE);
  if (!answer) throw new Error('invalid');
  const restrictions = asRecord(v.restrictions);
  if (restrictions.selectedDiet != null && !enumValue(restrictions.selectedDiet, diets)) throw new Error('invalid');
  function optional<T>(field: OptionalField, read: () => T): T | undefined {
    try { return read(); } catch (error) {
      if (!onInvalid) throw error;
      onInvalid(field);
    }
  }
  const generated = v.generated == null ? undefined : optional('generated', () => readGenerated(v.generated, copy, allowLegacy));
  const generatedRecipes = v.generatedRecipes == null ? undefined : optional('generatedRecipes', () => {
    if (!Array.isArray(v.generatedRecipes) || v.generatedRecipes.length > MAX_GENERATED_RECIPES) throw new Error('invalid');
    return v.generatedRecipes.flatMap((row) => optional('generatedRecipes', () => readGenerated(row, copy, allowLegacy)) ?? []);
  });
  return {
    answer,
    recipeIds: optional('recipeIds', () => {
      const values = v.recipeIds ?? [];
      if (!Array.isArray(values) || values.length > MAX_RECIPE_CARDS) throw new Error('invalid');
      return unique(values.flatMap((value) => {
        const parsed = id(value);
        if (parsed) return [parsed];
        if (!onInvalid) throw new Error('invalid');
        onInvalid('recipeIds');
        return [];
      }));
    }) ?? [],
    restrictions: readRestrictions(restrictions),
    plan: v.plan == null ? undefined : optional('plan', () => readPlan(v.plan)),
    sections: v.sections == null ? undefined : optional('sections', () => list(v.sections, 3, (row) => readSection(row, copy))),
    generated, generatedRecipes,
  };
}

export function readModelReply(raw: unknown, onInvalid?: (field: OptionalField) => void) {
  return readAnswer(raw, modelCopy, onInvalid);
}

export type Reply = {
  answer: string; recipeIds: string[]; restrictions: RecipeRestrictions; plan?: PlanRequest;
  generated?: GeneratedRecipe;
  generatedRecipes?: GeneratedRecipe[];
  sections?: ReturnType<typeof readSection>[];
  servings?: number;
  requestedRecipeCount?: number;
  catalogFallback?: boolean;
  ingredientSubstitutions?: string[];
  substitution?: { recipeId: string; index: number; ruleId: string }[];
};

export function replyDrafts(reply: Reply) {
  return reply.generatedRecipes ?? (reply.generated ? [reply.generated] : []);
}

export function readReply(raw: unknown, allowLegacy = false): Reply {
  const parsed = readAnswer(raw, safeCopy, undefined, allowLegacy);
  const { substitution: rows, servings, ingredientSubstitutions, catalogFallback, requestedRecipeCount } = asRecord(raw);
  return { ...parsed, servings: optionalInteger(servings, 1, 24),
    requestedRecipeCount: optionalInteger(requestedRecipeCount, 1, 99999),
    catalogFallback: catalogFallback === true ? true : undefined,
    ingredientSubstitutions: ingredientSubstitutions === undefined ? undefined : list(ingredientSubstitutions, 8, id),
    substitution: rows === undefined ? undefined : list(rows, 36, (item) => {
    const row = asRecord(item);
    const recipeId = id(row.recipeId), ruleId = id(row.ruleId), index = integer(row.index, 0, 40);
    if (recipeId && ruleId && index !== undefined) return { recipeId, ruleId, index };
  }) };
}
