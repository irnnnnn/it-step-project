// Maps a receipt product name to stable catalog ingredient ids with the shared food lexicon (stage 19.1).
// Receipt names are abbreviated ("ФІЛЕ КУР ОХОЛ"), so a small list of receipt abbreviations is expanded
// first. Approximate spellings are suggestions and do not select a product automatically.
import { getIngredient } from '@/src/data/ingredients';
import { getFoodConcept, recognizeFoodTokens, type FoodMention } from '@/src/lib/food/lexicon';
import { foodTokens, searchStem } from '@/src/lib/food/normalize';
import type { PantryUnit } from '@/src/data/pantryStock';
import { normalizeReceiptLine, type ReceiptAmount, type ReceiptLine } from './parse';

export type ReceiptMatchKind =
  /** One reading, preselected. */
  | 'exact'
  /** A likely reading from descriptive words or a suggested correction. */
  | 'probable'
  /** Several readings and no reason to prefer one; the user chooses. */
  | 'ambiguous'
  /** The catalog has no such product. */
  | 'none'
  /** Not food: bags, napkins, hygiene, tobacco. Never added to the fridge. */
  | 'non-food';

export interface ReceiptCandidate { ingredientId: string; label: string; labelEn: string }

export interface ReceiptMatch {
  kind: ReceiptMatchKind;
  ingredientId: string | null;
  candidates: ReceiptCandidate[];
}

/** Receipt abbreviations, folded to lowercase. Only expansions with one obvious meaning. */
const ABBREVIATIONS: Readonly<Record<string, string>> = {
  кур: 'куряче', курин: 'куряче', курк: 'курка', охол: 'охолоджене', охл: 'охолоджене', заморож: 'заморожене', зам: 'заморожене',
  вершк: 'вершкове', верш: 'вершкове', соняшн: 'соняшникова', сонячн: 'соняшникова', олив: 'оливкова',
  кисломол: 'кисломолочний', к: '', тв: 'твердий', плав: 'плавлений', ультрапаст: 'ультрапастеризоване',
  пастер: 'пастеризоване', свин: 'свинина', ялов: 'яловичина', тел: 'телятина', сметан: 'сметана', молок: 'молоко',
  помід: 'помідори', огір: 'огірки', карт: 'картопля', цибул: 'цибуля', морк: 'морква', буряк: 'буряк', капуст: 'капуста',
  гречк: 'гречка', борошн: 'борошно', макар: 'макарони', пшен: 'пшеничний', житн: 'житній', яйц: 'яйця', яйце: 'яйця',
};

/** Words that describe the sale, not the product: weight, grade, packaging, brand markers. */
const SALE_WORDS = new Set([
  'ваг', 'вагова', 'ваговий', 'вагове', 'вагові', 'вагов', 'ваі', 'ват', 'на', 'вагу', 'фас', 'фасов', 'фасована', 'фасований', 'уп', 'упак', 'пак',
  'пет', 'пл', 'пляш', 'бут', 'ст', 'б', 'с0', 'с1', 'с2', 'св', 'сі', 'тм', 'тов', 'гр', 'г', 'кг', 'мл', 'л', 'шт', 'kg', 'g', 'ml', 'l', 'pcs',
  'сітка', 'сітці', 'пакет', 'лоток', 'лотку', 'акція', 'мита', 'митий', 'мита', 'гладкі', 'ріпчаста', 'weight', 'loose', 'pack',
]);

// Folded word stems that mark goods which are not food. Checked before the lexicon, so «пакет» never
// becomes a product and «зубна паста» never becomes pasta.
const NON_FOOD = [
  /^пакет/u, /^майк/u, /^серветк/u, /^рушник/u, /^туалетн/u, /^папір/u, /^зубн/u, /^щітк/u, /^мило/u, /^шампун/u, /^гель/u,
  /^порош/u, /^засіб/u, /^засоб/u, /^мийн/u, /^губк/u, /^цигар/u, /^сигар/u, /^тютюн/u, /^стік/u, /^батарей/u, /^лампоч/u,
  /^підгуз/u, /^прокладк/u, /^дезодор/u, /^крем$/u, /^бритв/u, /^фольг/u, /^плівк/u, /^пергамент/u, /^рукав/u, /^свічк/u,
  /^запальн/u, /^сірник/u, /^корм/u, /^наповнювач/u, /^журнал/u, /^газет/u, /^bag$/u, /^napkin/u, /^tissue/u, /^toothpaste$/u,
  /^soap$/u, /^shampoo$/u, /^detergent$/u, /^cigarette/u, /^battery$/u, /^batteries$/u,
];

/** Folded tokens of a receipt name with abbreviations expanded and sale words, numbers and units removed. */
export function receiptNameTokens(name: string): string[] {
  const words = foodTokens(name.replace(/\d+(?:[.,]\d+)?\s*%/gu, ' ').replace(/\d+(?:[.,]\d+)?\s*(?:кг|г|гр|мл|л|шт|kg|g|ml|l|pcs)(?![\p{L}])/giu, ' '));
  return words.flatMap((word) => {
    if (/^\d/u.test(word)) return [];
    const expanded = Object.hasOwn(ABBREVIATIONS, word) ? ABBREVIATIONS[word] : word;
    return expanded && !SALE_WORDS.has(expanded) ? expanded.split(' ') : [];
  });
}

const isNonFoodWord = (word: string) => NON_FOOD.some((pattern) => pattern.test(word));

/** The first word names the goods («Пакет майка», «Зубна паста»); «Молоко ... пакет» stays food. */
export function isNonFoodName(name: string) {
  const words = foodTokens(name).filter((word) => !/^\d/u.test(word));
  return words.length > 0 && isNonFoodWord(words[0]);
}

function candidate(id: string): ReceiptCandidate | null {
  const ingredient = getIngredient(id);
  return ingredient && !ingredient.kind ? { ingredientId: id, label: ingredient.label, labelEn: ingredient.labelEn } : null;
}

/** True when every word of one of the ingredient's names occurs in the receipt name («Твердий сир» needs «твердий»). */
function named(id: string, stems: ReadonlySet<string>) {
  const ingredient = getIngredient(id);
  if (!ingredient) return false;
  const names = [ingredient.label, ingredient.labelEn, ...(ingredient.synonyms?.uk ?? []), ...(ingredient.synonyms?.en ?? [])];
  return names.some((text) => {
    const words = foodTokens(text).map(searchStem);
    return words.length > 0 && words.every((word) => stems.has(word));
  });
}

/** How many words of the receipt name also occur in the ingredient's names (by conservative stem). */
function overlap(id: string, stems: ReadonlySet<string>) {
  const ingredient = getIngredient(id);
  if (!ingredient) return 0;
  const names = [ingredient.label, ingredient.labelEn, ...(ingredient.synonyms?.uk ?? []), ...(ingredient.synonyms?.en ?? [])];
  const own = new Set(names.flatMap((text) => foodTokens(text).map(searchStem)));
  let count = 0;
  for (const stem of stems) if (own.has(stem)) count++;
  return count;
}

function recognize(tokens: readonly string[]): { mentions: FoodMention[]; approximate: boolean } {
  const direct = recognizeFoodTokens(tokens);
  if (direct.length) return { mentions: direct, approximate: false };
  // Receipts put the noun first: «ФІЛЕ КУР» is «куряче філе». Swapping two neighbours is a reading, not a guess.
  for (let index = 0; index + 1 < tokens.length; index++) {
    const swapped = [tokens[index + 1], tokens[index]];
    const found = recognizeFoodTokens(swapped).filter((mention) => mention.end - mention.start === 2);
    if (found.length) return { mentions: found, approximate: false };
  }
  // Words between the noun and its adjective («Хліб тостовий пшеничний»): two-word names only, flagged.
  for (let first = 0; first < tokens.length; first++) {
    for (let second = first + 2; second < tokens.length; second++) {
      for (const pair of [[tokens[first], tokens[second]], [tokens[second], tokens[first]]]) {
        const found = recognizeFoodTokens(pair).filter((mention) => mention.end - mention.start === 2);
        if (found.length) return { mentions: found, approximate: true };
      }
    }
  }
  const fuzzy = recognizeFoodTokens(tokens, { approximate: true });
  if (!fuzzy.length && tokens.includes('філє')) {
    // A common OCR confusion in «ФІЛЕ КУР». Only offer the repaired reading as a suggestion.
    const corrected = recognize(tokens.map((token) => token === 'філє' ? 'філе' : token));
    return { mentions: corrected.mentions.map((mention) => ({ ...mention, approximate: true })), approximate: true };
  }
  return { mentions: fuzzy, approximate: fuzzy.length > 0 };
}

export function matchReceiptName(name: string): ReceiptMatch {
  const normalized = normalizeReceiptLine(name, /\p{Script=Cyrillic}/u.test(name));
  if (isNonFoodName(normalized)) return { kind: 'non-food', ingredientId: null, candidates: [] };
  const tokens = receiptNameTokens(normalized);
  if (!tokens.length) return { kind: 'none', ingredientId: null, candidates: [] };
  const { mentions, approximate } = recognize(tokens);
  if (!mentions.length) return { kind: 'none', ingredientId: null, candidates: [] };

  // The product noun comes first on a receipt; the longest phrase wins when several start together.
  const head: FoodMention = [...mentions].sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start))[0];
  const stems = new Set(tokens.map(searchStem));
  const readings = head.concepts.map((concept) => ({ concept, main: concept.ids[0] }));
  const ids = [...new Set([...head.ids, ...mentions.filter((m) => m !== head).flatMap((m) => m.ids)])];
  const candidates = ids.map(candidate).filter((item): item is ReceiptCandidate => item !== null);
  if (!candidates.length) {
    // Every reading is a household item (e.g. tap water): nothing to store in the fridge.
    return { kind: head.ids.some((id) => getIngredient(id)?.kind) ? 'non-food' : 'none', ingredientId: null, candidates: [] };
  }
  const scored = candidates.map((item) => ({ item, score: overlap(item.ingredientId, stems) }))
    .sort((a, b) => b.score - a.score);
  const ordered = scored.map(({ item }) => item);
  if (head.approximate || head.start > 0) return { kind: 'probable', ingredientId: null, candidates: ordered.slice(0, 6) };

  const single = readings.length === 1 && !readings[0].concept.category && candidate(readings[0].main);
  if (single) {
    const main = readings[0].main;
    const separateName = mentions.some((mention) => mention.start >= head.end && mention.concepts.some((concept) =>
      !concept.category && !head.ids.includes(concept.ids[0]) && named(concept.ids[0], stems)));
    if (separateName) return { kind: 'ambiguous', ingredientId: null, candidates: ordered.slice(0, 6) };
    // A more specific catalog product named by the extra words wins over the concept's main product.
    const best = scored[0];
    const mainScore = scored.find(({ item }) => item.ingredientId === main)?.score ?? 0;
    const chosen = best.score > mainScore && scored.filter(({ score }) => score === best.score).length === 1 ? best.item.ingredientId : main;
    const sorted = [ordered.find((item) => item.ingredientId === chosen)!, ...ordered.filter((item) => item.ingredientId !== chosen)];
    // «СИР 200Г»: the word names a whole family (hard, cottage, brined…) and the main reading needs a word the
    // receipt does not print. That is a choice for the user, not a match.
    if (!named(chosen, stems) && candidates.length > 1) return { kind: 'ambiguous', ingredientId: null, candidates: ordered.slice(0, 6) };
    return { kind: approximate || chosen !== main ? 'probable' : 'exact', ingredientId: chosen, candidates: sorted.slice(0, 6) };
  }
  // Several readings («сир»): a descriptive word may single one out («кисломолочний»), otherwise the user picks.
  const top = scored[0];
  const unique = top.score > 0 && scored.filter(({ score }) => score === top.score).length === 1 &&
    readings.some(({ concept }) => concept.ids.includes(top.item.ingredientId));
  return {
    kind: unique ? 'probable' : 'ambiguous',
    ingredientId: unique ? top.item.ingredientId : null,
    candidates: ordered.slice(0, 6),
  };
}

/** Concept label used when a name is ambiguous, e.g. «сир». */
export function conceptLabel(key: string) {
  return getFoodConcept(key)?.label ?? null;
}

export const RECEIPT_OCR_REVIEW_THRESHOLD = 70;

export function receiptReviewMatch(line: Pick<ReceiptLine, 'name' | 'uncertain' | 'confidence'>) {
  const match = matchReceiptName(line.name);
  const lowConfidence = line.confidence !== undefined && line.confidence < RECEIPT_OCR_REVIEW_THRESHOLD;
  return { ...match, ingredientId: lowConfidence || line.uncertain.includes('name') ? null : match.ingredientId, lowConfidence };
}

export function preselectReceiptLine(line: ReceiptLine, { ingredientId }: ReceiptMatch = receiptReviewMatch(line)) {
  return ingredientId !== null && receiptStock(line) !== null && line.uncertain.length === 0;
}

export interface ReceiptStock { quantity: number; unit: PantryUnit }

/**
 * Quantity to store for a receipt line, in the unit printed on the receipt. Grams stay grams and
 * millilitres stay millilitres: no density is assumed. Returns null when the receipt does not say.
 */
export function receiptStock(line: Pick<ReceiptLine, 'quantity' | 'quantityUnit' | 'packageAmount' | 'weighed'>): ReceiptStock | null {
  if (line.quantity === null || line.quantity <= 0 || line.quantityUnit === null) return null;
  if (line.quantityUnit !== 'pcs') return { quantity: round3(line.quantity), unit: line.quantityUnit };
  if (line.weighed || !Number.isInteger(line.quantity)) return null;
  const pack: ReceiptAmount | null = line.packageAmount;
  if (!pack) return { quantity: line.quantity, unit: 'pcs' };
  return { quantity: round3(pack.value * line.quantity), unit: pack.unit };
}

const round3 = (value: number) => Math.round(value * 1000) / 1000;
