import { getIngredient } from '@/src/data/ingredients';
import type { RecipeSummary } from '@/src/types/navigation';

export function normalizeRecipeSearch(text: string): string {
  return text.toLowerCase().replaceAll(/[’ʼ`‘]/gu, "'")
    .normalize('NFD').replaceAll(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC').trim();
}

export function ingredientSearchNames(id: string | undefined): readonly string[] {
  const ingredient = getIngredient(id);
  return ingredient ? [ingredient.label, ingredient.labelEn, ...(ingredient.synonyms?.uk ?? []), ...(ingredient.synonyms?.en ?? [])] : [];
}

const searchFields = new WeakMap<RecipeSummary, readonly string[]>();

export function getRecipeSearchFields(recipe: RecipeSummary): readonly string[] {
  const cached = searchFields.get(recipe);
  if (cached) return cached;
  const fields = [
    ...[recipe, recipe.english].flatMap(({ title, shortDescription, ingredients }) =>
      [title, shortDescription, ...ingredients.flatMap(({ name, note }) => note ? [name, `${name} ${note}`] : [name])]),
    ...recipe.ingredients.flatMap(({ ingredientId, pantryId }) => ingredientSearchNames(ingredientId ?? pantryId)),
  ].map(normalizeRecipeSearch);
  searchFields.set(recipe, fields);
  return fields;
}

const titleAliases: Readonly<Record<string, readonly string[]>> = {
  'ukrainian-borscht': ['український борщ', 'український червоний борщ', 'ukrainian borsch', 'ukrainian borshch'],
  'breakfast-syrnyky': ['сирники', 'сирники з кисломолочного сиру', 'syrniki', 'syrnyky', 'cottage cheese pancakes'],
  'baked-raisin-syrnyky': ['запечені сирники', 'baked syrniki'],
  'draniki': ['деруни', 'драники', 'картопляні млинці', 'deruny', 'potato pancakes'],
  'nalysnyky-cottage-cheese': ['налисники з сиром', 'млинці з сиром', 'nalysnyky', 'cheese crepes'],
  'porcupine-beef-meatballs': ['тефтелі їжачки', 'м’ясні кульки з рисом', 'porcupine meatballs'],
  'apfelstrudel': ['штрудель з яблуками', 'apple strudel'],
};

const separateWords = (text: string) => text.replaceAll(/[^\p{L}\p{N}']+/gu, ' ').trim();
const normalizeQueryText = (text: string) => separateWords(normalizeRecipeSearch(text));

export function prepareRecipeSearch(text: string) {
  const phrase = normalizeQueryText(text);
  return { phrase, terms: phrase ? [...new Set(phrase.split(' '))] : [] };
}

const catalogSearchIndexes = new WeakMap<RecipeSummary, { titles: readonly string[]; text: string }>();

export function getRecipeSearchIndex(recipe: RecipeSummary) {
  let index = catalogSearchIndexes.get(recipe);
  if (!index) {
    const titles = [recipe.title, recipe.english.title, ...(titleAliases[recipe.id] ?? [])].map(normalizeQueryText);
    const text = [...titles, ...getRecipeSearchFields(recipe).map(separateWords)].join('\n');
    index = { titles, text };
    catalogSearchIndexes.set(recipe, index);
  }
  return index;
}

export function rankRecipeSearch(
  { titles, text }: ReturnType<typeof getRecipeSearchIndex>,
  { phrase, terms }: ReturnType<typeof prepareRecipeSearch>,
) {
  if (!terms.length) return 0;
  if (titles.includes(phrase)) return 1;
  if (titles.some((title) => terms.every((term) => title.includes(term)))) return 2;
  return terms.every((term) => text.includes(term)) ? 3 : null;
}
