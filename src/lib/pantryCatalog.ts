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

export function searchPantryItems(query: string, items: readonly HomePantryItem[] = HOME_PANTRY_ITEMS) {
  const terms = matchText(query).split(' ').filter(Boolean);
  return items.filter((item) => searchFields.get(item.id)?.some((field) => terms.every((word) => field.includes(word))));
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
