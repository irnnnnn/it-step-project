import { HOME_PANTRY_CATEGORIES, HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { localizePantryCategory, localizePantryItem } from '@/src/data/translations';
import { normalizeRecipeSearch, ingredientSearchNames } from '@/src/lib/recipeSearch';
import type { AppLanguage } from '@/src/context/SettingsContext';
import type { HomePantryItem } from '@/src/types/supermarket';

const commonIds = [
  'eggs', 'milk', 'potato', 'onion', 'carrot', 'chicken_fillet', 'tomato', 'cucumber',
  'garlic', 'butter', 'oil', 'rice', 'pasta', 'flour', 'hard_cheese', 'cabbage',
  'apples', 'bananas', 'white_bread', 'sour_cream', 'buckwheat', 'oats', 'salt', 'black_pepper',
  'olive_oil', 'sugar', 'yogurt', 'lemon', 'cottage_cheese', 'chicken_thigh', 'pepper', 'zucchini',
  'beetroot', 'tomato_paste', 'parsley', 'dill', 'mushrooms', 'tomato_sauce', 'tinned_tomatoes',
];

const byId = new Map(HOME_PANTRY_ITEMS.map((item) => [item.id, item]));
const matchText = (text: string) => normalizeRecipeSearch(text).replaceAll(/[^\p{L}\p{N}']+/gu, ' ').trim();
const searchFields = new Map(HOME_PANTRY_ITEMS.map((item) => [item.id, [item.id, ...ingredientSearchNames(item.id)].map(matchText)]));
const cyrillic = /^\p{Script=Cyrillic}+$/u;
const ending = /(?:ами|ями|ого|ому|ими|ій|ий|ою|ею|ів|ей|ах|ях|ам|ям|а|я|і|и|у|ю|е)$/u;

function stem(word: string) {
  const short = word.replace(ending, '');
  return cyrillic.test(word) && word.length >= 5 && short.length >= 3 ? short : word;
}

function differsByOne(word: string, candidate: string) {
  if (word[0] !== candidate[0] || Math.abs(word.length - candidate.length) > 1) return false;
  const firstDifference = [...word].findIndex((letter, index) => letter !== candidate[index]);
  if (firstDifference < 0) return Math.abs(word.length - candidate.length) <= 1;
  const left = word.slice(firstDifference);
  const right = candidate.slice(firstDifference);
  if (word.length > candidate.length) return left.slice(1) === right;
  if (candidate.length > word.length) return right.slice(1) === left;
  return left.slice(1) === right.slice(1) ||
    (left[0] === right[1] && left[1] === right[0] && left.slice(2) === right.slice(2));
}

export function searchPantryItems(query: string, items: readonly HomePantryItem[] = HOME_PANTRY_ITEMS) {
  const terms = matchText(query).split(' ').filter(Boolean);
  const exact = items.filter((item) => searchFields.get(item.id)?.some((field) => terms.every((word) => field.includes(word))));
  if (exact.length || !terms.length) return exact;
  return items.filter((item) => searchFields.get(item.id)?.some((field) => {
    const words = field.split(' ').map(stem);
    return terms.every((term) => field.includes(term) || words.some((word) =>
      word === stem(term) || (term.length >= 5 && differsByOne(stem(term), word))));
  }));
}

export function groupPantryItems(items: readonly HomePantryItem[], language: AppLanguage) {
  const groups = new Map<string, HomePantryItem[]>();
  for (const item of items) {
    const group = groups.get(item.category) ?? [];
    group.push(localizePantryItem(item, language));
    groups.set(item.category, group);
  }
  return HOME_PANTRY_CATEGORIES.flatMap((category) => {
    const group = groups.get(category.id);
    return group ? [{ ...localizePantryCategory(category, language), items: group.sort((a, b) => a.label.localeCompare(b.label, language)) }] : [];
  });
}

export function getPantryAddSuggestions(recentIds: readonly string[], usage: Readonly<Record<string, number>>) {
  const frequent = Object.entries(usage)
    .filter(([id, count]) => count > 1 && byId.has(id))
    .sort(([idA, a], [idB, b]) => b - a || idA.localeCompare(idB))
    .slice(0, 6).map(([id]) => id);
  const recent = [...new Set(recentIds)].filter((id) => byId.has(id) && !frequent.includes(id)).slice(0, 6);
  const common = commonIds.filter((id) => !recent.includes(id) && !frequent.includes(id)).slice(0, 24);
  const shown = new Set([...recent, ...frequent, ...common]);
  return {
    recent: recent.map((id) => byId.get(id)!),
    frequent: frequent.map((id) => byId.get(id)!),
    common: common.map((id) => byId.get(id)!),
    remaining: HOME_PANTRY_ITEMS.filter(({ id }) => !shown.has(id)),
  };
}
