import { prepareRecipeSearch } from '@/src/lib/recipeSearch';
import { parseFoodRequest, type ParsedFoodRequest } from '@/src/lib/food/request';
import type { PlanRequest } from './contract';

const chicken = ['chicken_fillet', 'chicken_thigh', 'chicken_thigh_fillet', 'whole_chicken'];

export type IngredientGroup = { ids: readonly string[]; label: { uk: string; en: string } };

/**
 * Products the user wants to cook with (wanted, required or available at home), one "any of" group per named
 * product, in the order they were named. Excluded, missing, merely allowed and optional products are not included.
 */
export function requestedIngredientGroups(message: string, parsed: ParsedFoodRequest = parseFoodRequest(message)): IngredientGroup[] {
  const groups = new Map<string, IngredientGroup>();
  for (const { role, concepts } of parsed.mentions) {
    if (role !== 'want' && role !== 'required' && role !== 'have') continue;
    for (const concept of concepts) {
      const ids = parsed.wanted.find((group) => group.length && concept.ids.includes(group[0]) && group.every((id) => concept.ids.includes(id)));
      if (ids && !groups.has(ids.join(','))) groups.set(ids.join(','), { ids, label: concept.label });
    }
  }
  const list = [...groups.values()];
  // «курка (стегно)»: the specific part replaces the generic chicken group.
  const generic = list.find(({ ids }) => ids.length === chicken.length && ids.every((id, index) => id === chicken[index]));
  const filtered = generic && list.some((group) => group !== generic && group.ids.some((id) => chicken.includes(id))) ? list.filter((group) => group !== generic) : list;
  return filtered.slice(0, 16);
}

export function requestedIngredients(message: string, parsed?: ParsedFoodRequest): readonly (readonly string[])[] {
  return requestedIngredientGroups(message, parsed).map(({ ids }) => ids);
}

export function proteinGroups(groups: readonly (readonly string[])[]) {
  return groups.filter((group) => group.some((id) =>
    /^(?:chicken|whole_chicken|turkey|pork|beef|lamb|fish)(?:_|$)/u.test(id) && !/(?:stock|sauce)/u.test(id)));
}

export const asksForNewRecipe = (message: string) => /(?:створи|вигад|згенер|новий рецепт|якого немає|придум|создай|новый рецепт|нет в каталоге|(?:create|invent|generate).{0,50}recipe|new recipe|not in (?:the )?catalog)/iu.test(message);
export const asksForOnlyIngredients = (message: string) => /(?:тільки з|лише з|только из|only (?:with|using)|without (?:adding|buying))/iu.test(message);
export const asksAboutPantry = (message: string) => /(?:холодильник|\b(?:my|our) (?:fridge|pantry)\b)/iu.test(message);

const numberWords = new Map(Object.entries({
  один: 1, однієї: 1, одна: 1, одну: 1, one: 1, два: 2, дві: 2, двох: 2, двух: 2, two: 2,
  три: 3, трьох: 3, three: 3, чотири: 4, чотирьох: 4, четыре: 4, четырех: 4, four: 4, "п'ять": 5, пяти: 5, пять: 5, five: 5,
  шість: 6, шесть: 6, six: 6, сім: 7, семь: 7, seven: 7,
}));
const number = (value?: string) => value ? numberWords.get(value) ?? (/^\d{1,5}$/.test(value) ? Number(value) : undefined) : undefined;
const inRange = (value: number | undefined, min: number, max: number) => value !== undefined && value >= min && value <= max ? value : undefined;

export function requestedServings(message: string) {
  const { phrase } = prepareRecipeSearch(message);
  const match = phrase.match(/([\p{L}'0-9]+) (?:порці\p{L}*|порци\p{L}*|servings?|people|осіб|людей)(?!\p{L})/u)
    ?? phrase.match(/(?:для|for) ([\p{L}'0-9]+)(?!\p{L})(?:$| (?:до|under|with|бюджет))/u);
  const before = phrase.match(/(?:serves|servings|portions) (\d{1,2})(?!\d)/u);
  return inRange(number(match?.[1] ?? before?.[1]), 1, 24);
}

export function requestedDishCount(message: string) {
  const { phrase } = prepareRecipeSearch(message);
  for (const [, value] of phrase.matchAll(/(?<![\p{L}\p{N}'])(?=([\p{L}'0-9]+) (?:[\p{L}]+ )?(?:страв\p{L}*|рецепт\p{L}*|блюд\p{L}*|dishes|ideas|recipes?)(?!\p{L}))/gu)) {
    const count = inRange(number(value), 1, 99999);
    if (count) return count;
  }
}

export function readPlanFromMessage(message: string) {
  const { phrase } = prepareRecipeSearch(message);
  const days = phrase.match(/([\p{L}'0-9]+) (?:дні\p{L}*|день|дня|дней|days?)(?!\p{L})/u)
    ?? phrase.match(/([\p{L}'0-9]+) (?:вечер\p{L}*|ужин\p{L}*|dinners|suppers)(?!\p{L})/u);
  const budget = phrase.match(/(\d[\d ]{0,7}) ?(?:грн|грив\p{L}*|uah)(?!\p{L})/u) ?? message.match(/(\d[\d ]{0,7})\s*₴/u);
  const maxMinutes = phrase.match(/(?:до|within|under|in|за) (\d{1,3}) (?:хв\p{L}*|мин\p{L}*|min\p{L}*)(?!\p{L})/u);
  const meals: PlanRequest['meals'] = [];
  if (/(?:снідан|завтрак|breakfast)/u.test(phrase)) meals.push('breakfast');
  if (/(?:обід|обед|lunch)/u.test(phrase)) meals.push('lunch');
  if (/(?:вечер[яіью]|ужин|dinner|supper)/u.test(phrase)) meals.push('dinner');
  if (/(?:перекус|snack)/u.test(phrase)) meals.push('snack');
  return {
    days: inRange(number(days?.[1]), 1, 7), meals, servings: requestedServings(message),
    budget: inRange(number(budget?.[1].replaceAll(' ', '')), 0, 15000),
    maxMinutes: inRange(number(maxMinutes?.[1]), 5, 360),
  };
}

export function asksToScale(message: string) {
  return /(?:перерах|пересч|масштаб|попередн|предыдущ|збільш|scale|double|previous|same recipe)/iu.test(message) && requestedServings(message);
}

export const isRecipeFollowUp = (message: string) =>
  /(?:цього рецепт|цьому рецепт|цей рецепт|етот рецепт|этот рецепт|предыдущ|попередн|that recipe|this recipe|previous|same recipe)/iu.test(message);
