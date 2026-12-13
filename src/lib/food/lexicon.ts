// Recognises catalog products in free text by exact word forms (see wordForms.ts), longest phrase first.
// The index is built lazily from ingredients.json plus src/data/foodLexicon.ts and is shared by the
// assistant, recipe search and product search. It returns stable ingredient ids, never free text.
import { INGREDIENTS, getIngredient } from '@/src/data/ingredients';
import { BLOCKED_FORMS, CURATED_FOOD_CONCEPTS, DESCRIPTOR_WORDS, IRREGULAR_FORMS } from '@/src/data/foodLexicon';
import type { AllergenId, DislikedFoodId } from '@/src/types/supermarket';
import { differsByOneEdit, foodTokens } from './normalize';
import { wordForms } from './wordForms';

export interface FoodConcept {
  key: string;
  label: { uk: string; en: string };
  /** Products meant when the concept is wanted; ids[0] is the main product. */
  ids: readonly string[];
  /** Products removed when the concept is excluded. */
  excludeIds: readonly string[];
  /** Allergen groups meant when the user states an allergy to this concept. */
  allergens: readonly AllergenId[];
  /** Category exclusion enforced through an allergen group. */
  allergen?: AllergenId;
  dislike?: DislikedFoodId;
  category: boolean;
  curated: boolean;
}

export interface FoodMention {
  /** Token positions [start, end) in foodTokens(text). */
  start: number;
  end: number;
  text: string;
  concepts: readonly FoodConcept[];
  /** Union of the wanted ids of all concepts (an ambiguous name keeps every reading). */
  ids: readonly string[];
  approximate: boolean;
}

type Entry = { concepts: Set<string>; score: number };
type Phrase = { words: readonly string[]; forms: readonly ReadonlySet<string>[]; concept: string; score: number };

// Higher score wins when two names produce the same form; equal scores keep both readings.
const SCORE = { curatedLiteral: 4, curatedForm: 3, catalogLiteral: 2, catalogForm: 1 } as const;

interface Lexicon {
  concepts: Map<string, FoodConcept>;
  single: Map<string, Entry>;
  multi: Map<string, Phrase[]>;
  fuzzy: Map<string, string[]>;
  maxWords: number;
}

let lexicon: Lexicon | undefined;

function catalogNames(names: readonly string[]) {
  return names.flatMap((name) => name.replaceAll(/\([^)]*\)/gu, ' ').split(/\s*(?:\/|;|\bабо\b|\bor\b)\s*/u))
    .map((name) => foodTokens(name)).filter((words) => words.length > 0 && words.length <= 6 && !DESCRIPTOR_WORDS.has(words[0]));
}

function buildLexicon(): Lexicon {
  const concepts = new Map<string, FoodConcept>();
  const single = new Map<string, Entry>();
  const multi = new Map<string, Phrase[]>();
  const formCache = new Map<string, ReadonlySet<string>>();
  const formsOf = (word: string, inPhrase: boolean) => {
    const cacheKey = (inPhrase ? '+' : '-') + word;
    let forms = formCache.get(cacheKey);
    if (!forms) {
      const set = wordForms(word, inPhrase);
      for (const irregular of IRREGULAR_FORMS[word]?.split('|') ?? []) set.add(irregular);
      formCache.set(cacheKey, forms = set);
    }
    return forms;
  };

  const addSingle = (form: string, concept: string, score: number) => {
    if (form.length < 2 || (score < SCORE.curatedLiteral && BLOCKED_FORMS.has(form))) return;
    const entry = single.get(form);
    if (!entry || entry.score < score) single.set(form, { concepts: new Set([concept]), score });
    else if (entry.score === score) entry.concepts.add(concept);
  };
  const addName = (words: readonly string[], concept: string, curated: boolean, generate = true) => {
    const literal = curated ? SCORE.curatedLiteral : SCORE.catalogLiteral;
    const generated = curated ? SCORE.curatedForm : SCORE.catalogForm;
    if (words.length === 1) {
      addSingle(words[0], concept, literal);
      if (generate) for (const form of formsOf(words[0], false)) if (form !== words[0]) addSingle(form, concept, generated);
      return;
    }
    const forms = words.map((word) => generate ? formsOf(word, true) : new Set([word]));
    const phrase = { words, forms, concept, score: literal };
    for (const first of forms[0]) {
      const list = multi.get(first) ?? [];
      list.push(phrase);
      multi.set(first, list);
    }
  };

  for (const ingredient of INGREDIENTS) {
    if (ingredient.kind === 'supply') continue;
    const key = `ing:${ingredient.id}`;
    concepts.set(key, { key, label: { uk: ingredient.label, en: ingredient.labelEn }, ids: [ingredient.id], excludeIds: [ingredient.id],
      allergens: ingredient.allergens ?? [], category: false, curated: false });
    const names = catalogNames([ingredient.label, ingredient.labelEn, ...(ingredient.synonyms?.uk ?? []), ...(ingredient.synonyms?.en ?? [])]);
    for (const words of names) addName(words, key, false);
  }
  for (const curated of CURATED_FOOD_CONCEPTS) {
    const ids = (curated.ids ?? INGREDIENTS.filter((item) => item.kind !== 'supply' && curated.select?.(item)).map(({ id }) => id))
      .filter((id) => getIngredient(id));
    const excludeIds = (curated.excludeIds ?? ids).filter((id) => getIngredient(id));
    // A category names its own allergen group; a product group carries the allergens of its products
    // («горіхи» is tree nuts even though pesto, which also contains dairy, is in the group).
    const allergens = curated.allergen ? [curated.allergen] : [...new Set(ids.flatMap((id) => getIngredient(id)?.allergens ?? []))];
    const key = `group:${curated.key}`;
    concepts.set(key, { key, label: curated.label, ids, excludeIds, allergens, allergen: curated.allergen, dislike: curated.dislike,
      category: Boolean(curated.category), curated: true });
    for (const name of curated.names?.split('|') ?? []) addName(foodTokens(name), key, true);
    for (const name of curated.exact?.split('|') ?? []) addName(foodTokens(name), key, true, false);
  }
  const fuzzy = new Map<string, string[]>();
  for (const form of single.keys()) {
    if (form.length < 5) continue;
    const bucket = fuzzy.get(form[0]) ?? [];
    bucket.push(form);
    fuzzy.set(form[0], bucket);
  }
  const maxWords = Math.max(1, ...[...multi.values()].flat().map(({ words }) => words.length));
  return { concepts, single, multi, fuzzy, maxWords };
}

function getLexicon() {
  return lexicon ??= buildLexicon();
}

export function getFoodConcept(key: string) {
  return getLexicon().concepts.get(key);
}

export function getFoodConcepts(): ReadonlyMap<string, FoodConcept> {
  return getLexicon().concepts;
}

/** Concept keys for one exact word form, or an empty list. */
export function conceptsForForm(form: string): readonly string[] {
  return [...(getLexicon().single.get(form)?.concepts ?? [])];
}

/** The unique concept within one edit of a word, for typos in requests and searches (never for allergen checks). */
export function approximateConcept(word: string): string | undefined {
  const { fuzzy, single } = getLexicon();
  if (word.length < 6 || BLOCKED_FORMS.has(word) || single.has(word)) return;
  const found = new Set<string>();
  for (const form of fuzzy.get(word[0]) ?? []) {
    if (differsByOneEdit(word, form)) for (const concept of single.get(form)!.concepts) found.add(concept);
    if (found.size > 1) return;
  }
  return found.size === 1 ? [...found][0] : undefined;
}

function mention(lex: Lexicon, tokens: readonly string[], start: number, end: number, keys: Iterable<string>, approximate: boolean): FoodMention {
  const concepts = [...new Set(keys)].map((key) => lex.concepts.get(key)!);
  return { start, end, text: tokens.slice(start, end).join(' '), concepts, approximate,
    ids: [...new Set(concepts.flatMap(({ ids }) => ids))] };
}

/** Finds products in already tokenised text. */
export function recognizeFoodTokens(tokens: readonly string[], options: { approximate?: boolean } = {}): FoodMention[] {
  const lex = getLexicon();
  const found: FoodMention[] = [];
  for (let index = 0; index < tokens.length; index++) {
    let best: { size: number; score: number; concepts: Set<string> } | undefined;
    for (const phrase of lex.multi.get(tokens[index]) ?? []) {
      const size = phrase.words.length;
      if (index + size > tokens.length || (best && size < best.size)) continue;
      if (!phrase.forms.every((forms, offset) => forms.has(tokens[index + offset]))) continue;
      const exact = phrase.words.every((word, offset) => word === tokens[index + offset]);
      const score = phrase.score - (exact ? 0 : 1);
      if (!best || size > best.size || score > best.score) best = { size, score, concepts: new Set([phrase.concept]) };
      else if (score === best.score) best.concepts.add(phrase.concept);
    }
    const entry = lex.single.get(tokens[index]);
    if (!best && entry) best = { size: 1, score: entry.score, concepts: entry.concepts };
    if (best) {
      found.push(mention(lex, tokens, index, index + best.size, best.concepts, false));
      index += best.size - 1;
    } else if (options.approximate) {
      const approximate = approximateConcept(tokens[index]);
      if (approximate) found.push(mention(lex, tokens, index, index + 1, [approximate], true));
    }
  }
  return found;
}

export function recognizeFood(text: string, options: { approximate?: boolean } = {}) {
  return recognizeFoodTokens(foodTokens(text), options);
}

/** Ingredient ids named in a text (e.g. a receipt line or a product title), main readings first. */
export function recognizeIngredientIds(text: string): string[] {
  return [...new Set(recognizeFood(text).flatMap(({ ids }) => ids))];
}

/** Word forms with more than one reading; used by tests to review ambiguity in the catalog. */
export function ambiguousFoodForms(): ReadonlyMap<string, readonly string[]> {
  return new Map([...getLexicon().single].filter(([, entry]) => entry.concepts.size > 1)
    .map(([form, entry]) => [form, [...entry.concepts].sort()]));
}
