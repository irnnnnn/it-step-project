// Shared text normalization for food recognition (assistant, recipe search, product search and,
// later, receipt lines). Display text is never changed: these keys are only used for matching.

const apostrophes = /[’ʼ`‘´ʹ′]/gu;

/** Lowercase, unify apostrophes, drop Latin diacritics and fold letters users commonly interchange. */
export function foldFoodText(text: string): string {
  return text.toLowerCase().replaceAll(apostrophes, "'")
    .normalize('NFD').replaceAll(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC')
    .replaceAll('ё', 'е').replaceAll('ґ', 'г');
}

/**
 * Splits text into matching tokens. Hyphens, punctuation and repeated spaces separate words;
 * apostrophes are removed inside a word so «м'ясо», «м’ясо» and «мясо» share one key.
 */
export function foodTokens(text: string): string[] {
  return foldFoodText(text).replaceAll("'", '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

export const foodKey = (text: string) => foodTokens(text).join(' ');

const cyrillic = /\p{Script=Cyrillic}/u;
export const isCyrillic = (word: string) => cyrillic.test(word);

/** True when two words differ by one insertion, deletion, substitution or adjacent swap (first letter kept). */
export function differsByOneEdit(word: string, other: string) {
  if (word === other || word[0] !== other[0] || Math.abs(word.length - other.length) > 1) return false;
  let index = 0;
  while (index < word.length && word[index] === other[index]) index++;
  const a = word.slice(index), b = other.slice(index);
  if (word.length !== other.length) return a.slice(1) === b || b.slice(1) === a;
  return a.slice(1) === b.slice(1) || (a.length > 1 && a[0] === b[1] && a[1] === b[0] && a.slice(2) === b.slice(2));
}

const ukEnding = /(?:ями|ами|ого|ому|ими|ів|ій|ий|ою|ею|ям|ах|ях|ам|ом|ем|им|их|а|я|і|и|у|ю|е|о|ь)$/u;

/**
 * A conservative search key for ordinary (non-ingredient) words such as «суп», «запечена», «soups».
 * It is used only for ranking recipe titles; ingredient identity always comes from the lexicon.
 */
export function searchStem(word: string) {
  if (isCyrillic(word)) {
    const short = word.replace(ukEnding, '');
    return word.length >= 5 && short.length >= 4 ? short : word;
  }
  if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (word.length > 4 && /(?:ch|sh|x|o)es$/u.test(word)) return word.slice(0, -2);
  return word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
}
