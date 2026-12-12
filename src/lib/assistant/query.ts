import { INGREDIENTS } from '@/src/data/ingredients';
import { ingredientSearchNames, prepareRecipeSearch } from '@/src/lib/recipeSearch';
import type { PlanRequest } from './contract';

const chicken = ['chicken_fillet', 'chicken_thigh', 'chicken_thigh_fillet', 'whole_chicken'];
const informalNames: ReadonlyArray<readonly [readonly string[], string]> = [
  [['potato'], 'картоплі|картоплею|картоплю|бульба|бульби|картошка|картошки|картошку|картошкой|картофель|картофеля|картофелем|potato|potatoes'],
  [chicken, 'курка|курки|курку|куркою|курица|курицы|курицу|курицей|курятина|курятини|курятину|курятина|chicken'],
  [['chicken_thigh'], 'курячі стегна|курячих стегон|куряче стегно|куриные бедра|куриные бёдра|куриных бедер|куриных бёдер|куриное бедро|стегна|стегон|стегно|бедро|бедра|бедер|бёдра|бёдер|гомілки|гомілок|голень|голени|chicken thigh|chicken thighs|drumstick|drumsticks'],
  [['chicken_thigh_fillet'], 'філе курячого стегна|филе куриного бедра|boneless chicken thighs'],
  [['chicken_fillet'], 'курячого філе|куриное филе|куриного филе|куриная грудка|грудки|chicken breast'],
  [['onion'], 'цибулі|цибулю|цибулею|лук|лука|луком|репчатый лук|onion|onions'],
  [['carrot'], 'моркви|моркву|морквою|морковь|моркови|морковку|морковки|морковкой|carrot|carrots'],
  [['sour_cream'], 'сметана|сметани|сметаны|сметану|сметаною|сметаной|сметанному соусі|сметанному соусе|sour cream'],
  [['apples'], 'яблук|яблука|яблок|яблока|apple|apples'],
  [['eggs'], 'яєць|яйця|яйца|яиц|egg|eggs'],
  [['dill'], 'кропу|укроп|укропа'],
  [['tomato'], 'помідорів|помидоры|помидоров|томатів|tomato|tomatoes'],
  [['cabbage'], 'капусти|капусты|капусту'],
  [['garlic'], 'часнику|чеснок|чеснока'],
];

const names = new Map<string, readonly string[]>();
for (const { id, kind } of INGREDIENTS) {
  if (kind === 'supply') continue;
  for (const name of ingredientSearchNames(id)) {
    const phrase = prepareRecipeSearch(name).phrase;
    if (phrase.length >= 3 && !names.has(phrase)) names.set(phrase, [id]);
  }
}
const informalWords = new Map<string, readonly string[]>();
for (const [ids, aliases] of informalNames) {
  for (const alias of aliases.split('|')) {
    names.set(alias, ids);
    if (!alias.includes(' ') && alias.length >= 5) informalWords.set(alias, ids);
  }
}
const maxPhraseLength = Math.max(...[...names.keys()].map((name) => name.split(' ').length));

function oneEdit(word: string, alias: string) {
  if (Math.abs(word.length - alias.length) > 1) return false;
  let index = 0;
  while (index < word.length && word[index] === alias[index]) index++;
  const a = word.slice(index), b = alias.slice(index);
  if (word.length !== alias.length) return a.slice(1) === b || b.slice(1) === a;
  return a.slice(1) === b.slice(1) || a.length > 1 && a[0] === b[1] && a[1] === b[0] && a.slice(2) === b.slice(2);
}

export function requestedIngredients(message: string): readonly (readonly string[])[] {
  const words = prepareRecipeSearch(message).phrase.split(' ').filter(Boolean);
  const groups = new Set<readonly string[]>();
  for (let offset = 0; offset < words.length; offset++) {
    let size = Math.min(maxPhraseLength, words.length - offset);
    let match: readonly string[] | undefined;
    for (; size > 0; size--) {
      match = names.get(words.slice(offset, offset + size).join(' '));
      if (match) break;
    }
    if (match) {
      groups.add(match);
      offset += size - 1;
    } else if (words[offset].length >= 5) {
      const similar = new Set([...informalWords].filter(([alias]) => oneEdit(words[offset], alias)).map(([, ids]) => ids));
      if (similar.size === 1) groups.add([...similar][0]);
    }
  }
  if ([...groups].some((ids) => ids !== chicken && ids.some((id) => chicken.includes(id)))) groups.delete(chicken);
  return [...new Map([...groups].map((ids) => [ids.join(','), ids])).values()].slice(0, 16);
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
