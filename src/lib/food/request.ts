// Reads what a cooking request says about products: which are wanted, available, optional,
// temporarily excluded, missing at home, or named as an allergy/intolerance.
//
// Scope rules: a marker («без», «з», «немає», «алергія на», «можна» …) applies to the products of its
// clause. Clauses end at sentence punctuation and contrast words («але», «проте», «but»). A comma
// starts a new clause; a clause with no marker of its own continues the previous list
// («без молока, яєць та сиру»). A product takes the nearest marker before it, otherwise the first
// marker after it («цибулю не хочу»), otherwise the inherited or neutral role (wanted).
import type { AllergenId, DislikedFoodId } from '@/src/types/supermarket';
import { foldFoodText, foodTokens } from './normalize';
import { recognizeFoodTokens, type FoodConcept, type FoodMention } from './lexicon';

export type FoodRole = 'want' | 'required' | 'have' | 'optional' | 'allowed' | 'exclude' | 'missing' | 'allergy' | 'intolerance';

const markerList: ReadonlyArray<readonly [FoodRole, string]> = [
  ['exclude', 'без|окрім|крім|кроме|не хочу|не хочеться|не люблю|не їм|не їмо|не їсти|не можна|не треба|не потрібно|не потрібен|не потрібна|' +
    'не додавай|не додавати|не використовуй|не використовувати|не з|не із|не зі|не бажано|уникай|уникати|виключи|виключити|прибери|прибрати|' +
    'without|no|not with|except|excluding|exclude|avoid|dont want|do not want|dont like|do not like|hate|skip|free|no more|не надо|не нужно'],
  ['missing', 'немає|нема|нема вдома|немає вдома|закінчився|закінчилась|закінчилася|закінчилося|закінчилось|закінчились|закінчилися|' +
    'скінчився|скінчилась|скінчилося|скінчилися|не маю|не маємо|не залишилось|нет|закончился|закончилась|закончились|' +
    'dont have|do not have|out of|ran out of|have no|i have no|we have no|run out of'],
  ['allergy', 'алергія на|алергію на|алергії на|алергія|алергічний на|алергічна на|алергічні на|алергічний|алергічна|' +
    'allergic to|allergy to|allergies to|allergic|allergy|allergies|аллергия на|аллергия'],
  ['intolerance', 'непереносимість|непереносимості|не переношу|не переносить|не переносять|intolerance|intolerant to|intolerant|непереносимость'],
  ['have', 'є|маю|маємо|у мене є|в мене є|залишилось|залишилася|залишився|залишились|лишилось|лишилися|i have|we have|have|got|есть'],
  ['required', 'обовязково|обовязково з|тільки з|лише з|тільки із|лише із|must have|must include|only with|only using'],
  ['optional', 'бажано|бажано з|бажано із|можна з|можна із|можна зі|можливо|можливо з|якщо можна|по можливості|' +
    'preferably|ideally|maybe|optionally|if possible|can include|could include'],
  ['allowed', 'можна|підійде|підходить|допустимо|дозволено|ok|okay|fine|allowed|is fine|are fine'],
  ['want', 'з|із|зі|хочу|хочеться|потрібно|потрібна|потрібен|додай|with|using|use|from|want|с|со|из|хочу'],
];

const markers = new Map<string, FoodRole>();
for (const [role, list] of markerList) for (const marker of list.split('|')) {
  const key = foodTokens(marker).join(' ');
  if (!markers.has(key)) markers.set(key, role);
}
const postfixOnly = new Set(['free']);
const prepositions = new Set(['без', 'окрім', 'крім', 'кроме', 'з', 'із', 'зі', 'с', 'со', 'из', 'на', 'with', 'without', 'no', 'except',
  'excluding', 'using', 'from', 'to', 'of']);
const maxMarkerWords = Math.max(...[...markers.keys()].map((key) => key.split(' ').length));
const contrast = new Set(['але', 'проте', 'однак', 'зате', 'а', 'але ж', 'but', 'however', 'though', 'although', 'whereas', 'но', 'однако']);
const filler = new Set(('мені мене як що можна для хочу приготувати приготуй зроби зробити рецепт рецепти рецепта покажи сьогодні будь ласка є моїх ' +
  'продуктів холодильнику та і й або чи щось щоб якусь якийсь якась страву страва страви з зі із на у в до по the an and for what cook today with ' +
  'using from can you i me a recipe recipes make show need want have some something dish dishes please idea ideas жодних ніяких ніякої жодної ' +
  'бажано проте але без not no').split(' '));

export interface RoleMention extends FoodMention { role: FoodRole }

export interface ParsedFoodRequest {
  mentions: readonly RoleMention[];
  /** Product groups to cook with (wanted, required or available); each group is "any of these ids". */
  wanted: readonly (readonly string[])[];
  required: readonly (readonly string[])[];
  available: readonly (readonly string[])[];
  optional: readonly (readonly string[])[];
  allowed: readonly string[];
  /** Products excluded for this request only (not saved to the profile). */
  excludedIds: readonly string[];
  /** Category exclusions enforced through allergen groups for this request («без риби»). */
  excludedCategories: readonly AllergenId[];
  dislikes: readonly DislikedFoodId[];
  missingIds: readonly string[];
  /** Allergen groups the user explicitly called an allergy or an intolerance. */
  allergies: readonly AllergenId[];
  intolerances: readonly AllergenId[];
  /** Words outside product names and markers, for title matching. */
  freeTokens: readonly string[];
  /** Concepts by role, for prompts and explanations. */
  concepts: Readonly<Record<FoodRole, readonly FoodConcept[]>>;
}

type Clause = { tokens: string[]; link: 'start' | 'comma' };

function splitClauses(text: string): Clause[] {
  const clauses: Clause[] = [];
  for (const sentence of foldFoodText(text).split(/[.!?;:\n]+/u)) {
    let link: Clause['link'] = 'start';
    for (const part of sentence.split(/[,()[\]«»"]+|\s[-–—]\s/u)) {
      let tokens: string[] = [];
      const words = foodTokens(part);
      for (let index = 0; index < words.length; index++) {
        const pair = words.slice(index, index + 2).join(' ');
        const word = contrast.has(pair) ? pair : contrast.has(words[index]) ? words[index] : undefined;
        if (word) {
          if (tokens.length) clauses.push({ tokens, link });
          tokens = [];
          link = 'start';
          index += word.split(' ').length - 1;
        } else tokens.push(words[index]);
      }
      if (tokens.length) clauses.push({ tokens, link });
      link = 'comma';
    }
  }
  return clauses;
}

function findMarkers(tokens: readonly string[]) {
  const found: { start: number; end: number; role: FoodRole; postfix: boolean; prefix: boolean }[] = [];
  for (let index = 0; index < tokens.length; index++) {
    for (let size = Math.min(maxMarkerWords, tokens.length - index); size > 0; size--) {
      const key = tokens.slice(index, index + size).join(' ');
      const role = markers.get(key);
      if (role) {
        // «можна», «підійде» follow the product they allow («часник можна»); before a verb they say nothing about it.
        // Prepositions («без», «з», "without") govern only what follows them.
        found.push({ start: index, end: index + size, role, postfix: postfixOnly.has(key) || role === 'allowed',
          prefix: prepositions.has(key.split(' ').at(-1)!) });
        index += size - 1;
        break;
      }
    }
  }
  return found;
}

const broadWanted = new Set(['group:vegetables', 'group:fruits', 'group:greens']);

export function parseFoodRequest(text: string): ParsedFoodRequest {
  const mentions: RoleMention[] = [];
  const freeTokens: string[] = [];
  let inherited: FoodRole | undefined;
  for (const { tokens, link } of splitClauses(text)) {
    const found = findMarkers(tokens);
    const markerAt = new Set(found.flatMap(({ start, end }) => Array.from({ length: end - start }, (_, i) => start + i)));
    // A marker word is never read as a product («є», «з»).
    const foods = recognizeFoodTokens(tokens.map((token, index) => markerAt.has(index) ? '\u0000' : token), { approximate: true });
    const fallback = link === 'comma' && !found.length ? inherited : undefined;
    let last: FoodRole | undefined;
    for (const food of foods) {
      const before = found.filter(({ end, postfix }) => end <= food.start && !postfix).at(-1);
      const next = found.find(({ start, prefix }) => start >= food.end && !prefix);
      // «gluten free» binds only the word right before it.
      const after = next && postfixOnly.has(tokens.slice(next.start, next.end).join(' ')) && next.start !== food.end
        ? found.find(({ start, postfix }) => start >= food.end && !postfix) : next;
      const role = before?.role ?? after?.role ?? fallback ?? 'want';
      mentions.push({ ...food, role });
      last = role;
    }
    const covered = new Set(foods.flatMap(({ start, end }) => Array.from({ length: end - start }, (_, i) => start + i)));
    const clauseRole = found.at(-1)?.role ?? fallback;
    if (clauseRole !== 'exclude' && clauseRole !== 'missing' && clauseRole !== 'allergy' && clauseRole !== 'intolerance') {
      tokens.forEach((token, index) => {
        if (!covered.has(index) && !markerAt.has(index) && token.length > 2 && !filler.has(token)) freeTokens.push(token);
      });
    }
    inherited = last ?? (found.length ? found.at(-1)!.role : fallback);
  }
  return summarize(mentions, freeTokens);
}

function summarize(mentions: RoleMention[], freeTokens: string[]): ParsedFoodRequest {
  const byRole = (roles: readonly FoodRole[]) => mentions.filter(({ role }) => roles.includes(role));
  const excludedIds = new Set<string>();
  const excludedCategories = new Set<AllergenId>();
  const dislikes = new Set<DislikedFoodId>();
  const allergies = new Set<AllergenId>();
  const intolerances = new Set<AllergenId>();
  for (const { role, concepts } of mentions) for (const concept of concepts) {
    if (role === 'exclude') {
      if (concept.category && concept.allergen) excludedCategories.add(concept.allergen);
      else concept.excludeIds.forEach((id) => excludedIds.add(id));
      if (concept.dislike) dislikes.add(concept.dislike);
    } else if (role === 'allergy' || role === 'intolerance') {
      const target = role === 'allergy' ? allergies : intolerances;
      if (concept.allergens.length) concept.allergens.forEach((id) => target.add(id));
      else concept.excludeIds.forEach((id) => excludedIds.add(id));
    }
  }
  const blocked = (id: string) => excludedIds.has(id);
  const groups = (roles: readonly FoodRole[], broad: 'only' | 'skip' | 'any') => {
    const list = byRole(roles).flatMap(({ concepts }) => concepts.flatMap((concept) => {
      const isBroad = broadWanted.has(concept.key);
      if ((broad === 'only' && !isBroad) || (broad === 'skip' && isBroad)) return [];
      const ids = concept.ids.filter((id) => !blocked(id));
      return ids.length ? [ids] : [];
    }));
    return [...new Map(list.map((ids) => [ids.join(','), ids])).values()];
  };
  const missingIds = [...new Set(byRole(['missing']).flatMap(({ concepts }) => concepts.flatMap(({ ids }) => ids)))];
  const concepts = Object.fromEntries((['want', 'required', 'have', 'optional', 'allowed', 'exclude', 'missing', 'allergy', 'intolerance'] as const)
    .map((role) => [role, [...new Set(byRole([role]).flatMap(({ concepts: list }) => list))]])) as unknown as ParsedFoodRequest['concepts'];
  return {
    mentions,
    wanted: groups(['want', 'required', 'have'], 'skip'),
    required: groups(['required'], 'skip'),
    available: groups(['have'], 'skip'),
    optional: [...groups(['optional'], 'any'), ...groups(['want', 'required', 'have'], 'only')],
    allowed: [...new Set(byRole(['allowed']).flatMap(({ ids }) => ids))],
    excludedIds: [...excludedIds], excludedCategories: [...excludedCategories], dislikes: [...dislikes],
    missingIds, allergies: [...allergies], intolerances: [...intolerances],
    freeTokens: [...new Set(freeTokens)], concepts,
  };
}
