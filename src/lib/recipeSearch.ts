import { getIngredient } from '@/src/data/ingredients';
import type { RecipeSummary } from '@/src/types/navigation';
import { recognizeFoodTokens } from '@/src/lib/food/lexicon';
import { differsByOneEdit, foodTokens, searchStem } from '@/src/lib/food/normalize';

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

type MatchIndex = {
  titleWords: readonly string[]; titleStems: ReadonlySet<string>; titleIds: ReadonlySet<string>;
  textWords: readonly string[]; textStems: ReadonlySet<string>; textIds: ReadonlySet<string>; ingredientIds: ReadonlySet<string>;
};
export type RecipeSearchIndex = { titles: readonly string[]; text: string; match: () => MatchIndex };

const catalogSearchIndexes = new WeakMap<RecipeSummary, RecipeSearchIndex>();

/**
 * Products named in recipe text. A category word («овочі») names no particular product, and a group word
 * («сир») is narrowed to the recipe's own ingredients when it has one of them.
 */
// Ingredient names repeat across recipes («Сіль», «Цибуля»), so each distinct text is read once.
const namedInText = new Map<string, readonly (readonly string[])[]>();
const tokenCache = new Map<string, readonly string[]>();
function tokensOf(text: string) {
  let tokens = tokenCache.get(text);
  if (!tokens) tokenCache.set(text, tokens = foodTokens(text));
  return tokens;
}
function productsNamedIn(text: string) {
  let named = namedInText.get(text);
  if (!named) namedInText.set(text, named = recognizeFoodTokens(tokensOf(text)).flatMap(({ concepts }) =>
    concepts.filter(({ category }) => !category).map((concept) => [...new Set([...concept.ids, ...concept.excludeIds])])));
  return named;
}

function mentionedIds(texts: readonly string[], ingredientIds: ReadonlySet<string>) {
  const ids = new Set<string>();
  for (const text of texts) for (const named of productsNamedIn(text)) {
    const own = named.filter((id) => ingredientIds.has(id));
    for (const id of own.length ? own : named) ids.add(id);
  }
  return ids;
}

export function getRecipeSearchIndex(recipe: RecipeSummary): RecipeSearchIndex {
  let index = catalogSearchIndexes.get(recipe);
  if (!index) {
    const titles = [recipe.title, recipe.english.title, ...(titleAliases[recipe.id] ?? [])].map(normalizeQueryText);
    const fields = getRecipeSearchFields(recipe);
    const text = [...titles, ...fields.map(separateWords)].join('\n');
    let match: MatchIndex | undefined;
    // Word forms and product ids are computed on the first search, not when the catalog loads.
    index = { titles, text, match: () => match ??= (() => {
      const titleWords = [...new Set(titles.flatMap(tokensOf))];
      const textWords = [...new Set(fields.flatMap(tokensOf))];
      const ingredientIds = new Set(recipe.ingredients.flatMap(({ ingredientId, pantryId }) => ingredientId ?? pantryId ?? []));
      return {
        titleWords, titleStems: new Set(titleWords.map(searchStem)), titleIds: mentionedIds(titles, ingredientIds),
        textWords, textStems: new Set(textWords.map(searchStem)), textIds: mentionedIds(fields, ingredientIds), ingredientIds,
      };
    })() };
    catalogSearchIndexes.set(recipe, index);
  }
  return index;
}

type QueryPart = { food: true; ids: ReadonlySet<string>; approximate: boolean } | { food: false; word: string; stem: string };

/** A recipe-search query: product names are resolved to ingredient ids, other words are matched as words. */
export function prepareRecipeQuery(text: string) {
  const { phrase, terms } = prepareRecipeSearch(text);
  const tokens = foodTokens(text);
  const parts: QueryPart[] = [];
  let next = 0;
  for (const mention of recognizeFoodTokens(tokens, { approximate: true })) {
    for (; next < mention.start; next++) parts.push({ food: false, word: tokens[next], stem: searchStem(tokens[next]) });
    parts.push({ food: true, approximate: mention.approximate,
      ids: new Set(mention.concepts.flatMap(({ ids, excludeIds, category }) => category ? ids : [...ids, ...excludeIds])) });
    next = mention.end;
  }
  for (; next < tokens.length; next++) parts.push({ food: false, word: tokens[next], stem: searchStem(tokens[next]) });
  return { phrase, terms, parts };
}

const hasAny = (set: ReadonlySet<string>, ids: ReadonlySet<string>) => [...ids].some((id) => set.has(id));
const wordMatches = (words: readonly string[], stems: ReadonlySet<string>, part: { word: string; stem: string }): boolean =>
  stems.has(part.stem) || words.some((word) => word.startsWith(part.word));
const nearWord = (words: readonly string[], word: string) =>
  word.length >= 5 && words.some((other) => other.length >= 5 && differsByOneEdit(searchStem(word), searchStem(other)));

/**
 * Relevance tier of a recipe for a query, or null when it does not match:
 * 1 exact title · 2 every word or product in the title · 3 named products are recipe ingredients ·
 * 4 word forms and synonyms in descriptions/ingredient notes · 5 a single-letter typo.
 * Every query word must match somewhere; a typo never matches a product that is merely similar
 * in spelling unless it is the only product within one edit.
 */
export function rankRecipeSearch(index: RecipeSearchIndex, { phrase, parts }: ReturnType<typeof prepareRecipeQuery>) {
  if (!parts.length) return 0;
  if (index.titles.includes(phrase)) return 1;
  const match = index.match();
  let tier = 2;
  for (const part of parts) {
    let found: number | null;
    if (part.food) {
      found = hasAny(match.titleIds, part.ids) ? 2 : hasAny(match.ingredientIds, part.ids) ? 3 : hasAny(match.textIds, part.ids) ? 4 : null;
      if (found !== null && part.approximate) found = 5;
    } else {
      // Ordinary words keep the earlier behaviour of matching anywhere in the recipe text.
      found = wordMatches(match.titleWords, match.titleStems, part) ? 2
        : match.textStems.has(part.stem) || index.text.includes(part.word) || match.textWords.some((word) => word.includes(part.word)) ? 4
        : nearWord(match.titleWords, part.word) || nearWord(match.textWords, part.word) ? 5 : null;
    }
    if (found === null) return null;
    tier = Math.max(tier, found);
  }
  return tier;
}
