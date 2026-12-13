// A bounded generator of Ukrainian and English word forms for catalog ingredient names.
//
// This is not a morphological analyser: it never reduces user text to a stem. It only expands the
// known catalog names (and curated synonyms) into their common case and number forms, so a user's
// word is recognised only if it is exactly one of those forms. Unusual paradigms are listed as
// irregular forms in src/data/foodLexicon.ts. Over-generated non-words are harmless because they
// are never typed; collisions with real words are blocked and checked by tests/foodLexicon.test.mjs.

import { isCyrillic } from './normalize';

const consonant = /[бвгджзйклмнпрстфхцчшщь]$/u;
const sibilant = /[жчшщ]$/u;

function addAll(out: Set<string>, stem: string, endings: readonly string[]) {
  for (const ending of endings) out.add(stem + ending);
}

/** к/г/х alternate before -і in the dative/locative of feminine and neuter nouns (гречка → гречці). */
function alternated(stem: string) {
  return stem.replace(/к$/u, 'ц').replace(/г$/u, 'з').replace(/х$/u, 'с');
}

/** Genitive plural with an inserted vowel (креветка → креветок, ніжки → ніжок). */
function insertedVowel(stem: string) {
  const match = /^(.*[бвгджзклмнпрстфхцчшщ])(к)$/u.exec(stem);
  return match ? [match[1] + 'ок', match[1] + 'ек'] : [];
}

function hardFeminine(out: Set<string>, stem: string) {
  addAll(out, stem, ['а', 'и', 'і', 'у', 'ою', 'ею', 'ам', 'ами', 'ах', '']);
  out.add(alternated(stem) + 'і');
  for (const form of insertedVowel(stem)) out.add(form);
}

function softFeminine(out: Set<string>, stem: string) {
  addAll(out, stem, ['я', 'і', 'ю', 'ею', 'ям', 'ями', 'ях', 'ь', '']);
}

function hardMasculine(out: Set<string>, stem: string) {
  addAll(out, stem, ['', 'а', 'у', 'ові', 'ом', 'ем', 'і', 'и', 'ів', 'ам', 'ами', 'ах']);
}

function softMasculine(out: Set<string>, stem: string) {
  addAll(out, stem, ['ь', 'я', 'ю', 'еві', 'ем', 'і', 'ів', 'ям', 'ями', 'ях']);
}

/** Noun forms of a nominative singular or plural catalog word. */
export function ukrainianNounForms(word: string): Set<string> {
  const out = new Set([word]);
  if (word.length < 3) return out;
  if (word.endsWith('ія')) {
    addAll(out, word.slice(0, -1), ['я', 'ї', 'ю', 'єю', 'й', 'ям', 'ями', 'ях']);
  } else if (word.endsWith('ії')) { // мідії
    addAll(out, word.slice(0, -1), ['ї', 'я', 'ю', 'й', 'ям', 'ями', 'ях']);
  } else if (/[бвгджзклмнпрстфхцчшщ]я$/u.test(word)) {
    softFeminine(out, word.slice(0, -1));
    if (word.endsWith('ця')) addAll(out, word.slice(0, -1), ['е', 'ем']); // яйця → яйце, яйцем
  } else if (word.endsWith('а')) {
    hardFeminine(out, word.slice(0, -1));
  } else if (word.endsWith('о')) {
    const stem = word.slice(0, -1);
    addAll(out, stem, ['а', 'у', 'ом', 'і', 'ам', 'ами', 'ах', '']);
    out.add(alternated(stem) + 'і');
    for (const form of insertedVowel(stem)) out.add(form);
  } else if (word.endsWith('це')) {
    addAll(out, word.slice(0, -1), ['я', 'ю', 'ем', 'і', 'ям', 'ями', 'ях']);
  } else if (/[бвгджзклмнпрстфхцчшщ]и$/u.test(word)) { // plural: помідори, креветки, гриби
    const stem = word.slice(0, -1);
    addAll(out, stem, ['', 'ів', 'ам', 'ами', 'ах', 'а', 'у', 'ом', 'ою', 'і', 'ові']);
    out.add(alternated(stem) + 'і');
    for (const form of insertedVowel(stem)) out.add(form);
  } else if (/[бвгджзклмнпрстфхцчшщ]і$/u.test(word)) { // soft plural: вишні, пельмені, сухарі
    const stem = word.slice(0, -1);
    addAll(out, stem, ['ів', 'ям', 'ями', 'ях', 'ь', 'я', 'ю', 'ею', 'ем', 'ей']);
  } else if (word.endsWith('ець') && word.length > 4) { // перець → перцю
    softMasculine(out, word.slice(0, -3) + 'ц');
  } else if (word.endsWith('ь')) {
    softMasculine(out, word.slice(0, -1));
  } else if (/[аеиоуі]й$/u.test(word)) {
    addAll(out, word.slice(0, -1), ['ю', 'я', 'єм', 'ї', 'їв', 'ям', 'ями', 'ях']);
  } else if (consonant.test(word)) {
    if (/[бвгджзклмнпрстфхцчшщ]ок$/u.test(word) && word.length >= 5) { // кабачок → кабачка
      hardMasculine(out, word.slice(0, -2) + 'к');
    } else {
      hardMasculine(out, word);
      if (sibilant.test(word)) addAll(out, word, ['ем', 'еві']);
      // і/о alternation (кріп → кропу) is not generated: it confuses «горіх» with «горох».
      // Such words are listed in IRREGULAR_FORMS.
    }
  }
  return out;
}

const adjectiveEnding = /(?:ий|ій|а|я|е|є|і)$/u;

/** Adjective forms, for words of multi-word names such as «куряче філе» or «твердий сир». */
export function ukrainianAdjectiveForms(word: string): Set<string> {
  const out = new Set([word]);
  if (word.length < 4 || !adjectiveEnding.test(word)) return out;
  const stem = word.replace(adjectiveEnding, '');
  if (/(?:ій|я|є)$/u.test(word) && !/[жчшщ]$/u.test(stem)) {
    addAll(out, stem, ['ій', 'ього', 'ьому', 'ім', 'я', 'ьої', 'ю', 'ьою', 'є', 'і', 'іх', 'іми']);
  } else {
    addAll(out, stem, ['ий', 'ого', 'ому', 'им', 'ім', 'а', 'ої', 'ій', 'у', 'ою', 'е', 'і', 'их', 'ими']);
  }
  return out;
}

export function englishForms(word: string): Set<string> {
  const out = new Set([word]);
  if (word.length < 3) return out;
  if (word.endsWith('ies')) out.add(word.slice(0, -3) + 'y');
  else if (word.endsWith('y') && !/[aeiou]y$/u.test(word)) out.add(word.slice(0, -1) + 'ies');
  if (word.endsWith('es')) out.add(word.slice(0, -2));
  if (word.endsWith('s') && !word.endsWith('ss')) out.add(word.slice(0, -1));
  else { out.add(word + 's'); if (/(?:o|ch|sh|x)$/u.test(word)) out.add(word + 'es'); }
  return out;
}

/** Forms of one word of a catalog name. Multi-word names also accept adjective agreement. */
export function wordForms(word: string, inPhrase: boolean): Set<string> {
  if (!isCyrillic(word)) return englishForms(word);
  const forms = ukrainianNounForms(word);
  if (inPhrase) for (const form of ukrainianAdjectiveForms(word)) forms.add(form);
  return forms;
}
