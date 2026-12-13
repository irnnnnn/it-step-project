import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { ambiguousFoodForms, recognizeFood, recognizeIngredientIds } from '../src/lib/food/lexicon.ts';
import { foodTokens } from '../src/lib/food/normalize.ts';

const keys = (text) => recognizeFood(text).map(({ concepts }) => concepts.map(({ key }) => key).join('/'));
const one = (text) => {
  const found = recognizeFood(text);
  assert.equal(found.length, 1, `${text}: ${JSON.stringify(found.map(({ text: t }) => t))}`);
  return found[0];
};

test('recognises Ukrainian case and number forms of catalog products', () => {
  const paradigms = {
    'group:potato': 'картопля картоплі картоплю картоплею',
    'group:buckwheat': 'гречка гречки гречку гречкою',
    'group:beetroot': 'буряк буряка буряком буряки буряків',
    'group:chicken': 'курка курки курку куркою',
    'group:eggs': 'яйце яйця яєць яйцями',
    'group:mushrooms': 'гриби грибів грибами',
    'group:zucchini': 'кабачок кабачки кабачків кабачками',
    'group:cheese': 'сир сиру сиром',
    'group:milk': 'молоко молока молоком',
    'group:onion': 'цибуля цибулі цибулю цибулею',
    'group:carrot': 'морква моркви моркву морквою',
    'group:garlic': 'часник часнику часником',
  };
  for (const [key, forms] of Object.entries(paradigms)) {
    for (const form of forms.split(' ')) assert.deepEqual(keys(form), [key], form);
  }
});

test('recognises multi-word names with adjective agreement as one product', () => {
  const cases = [
    ['куряче філе', 'chicken_fillet'], ['курячим філе', 'chicken_fillet'], ['курячого філе', 'chicken_fillet'],
    ['курячі стегна', 'chicken_thigh'], ['курячих стегон', 'chicken_thigh'],
    ['вершкове масло', 'butter'], ['вершкового масла', 'butter'], ['вершковим маслом', 'butter'],
    ['твердий сир', 'hard_cheese'], ['твердим сиром', 'hard_cheese'], ['твердого сиру', 'hard_cheese'],
    ['томатною пастою', 'tomato_paste'], ['кисломолочного сиру', 'cottage_cheese'],
  ];
  for (const [text, id] of cases) assert.equal(one(text).ids[0], id, text);
});

test('normalises case, apostrophes, hyphens, punctuation and extra spaces', () => {
  for (const text of ["М'ЯСО", 'м’ясо', 'мʼясо', 'мясо', '  м`ясо!!! ']) assert.deepEqual(keys(text), ['group:meat'], text);
  assert.deepEqual(foodTokens('  Цибуля-порей,  КУРЯЧЕ   філе… '), ['цибуля', 'порей', 'куряче', 'філе']);
  assert.equal(one('цибуля-порей').ids[0], 'leek');
  assert.equal(one('Аґрус').ids[0], 'gooseberries');
});

test('keeps synonyms and English names but never matches by substring', () => {
  assert.equal(one('бульбою').ids[0], 'potato');
  assert.equal(one('печерицями').ids[0], 'mushrooms');
  assert.deepEqual(recognizeIngredientIds('Potatoes, carrots and chicken thighs'), ['potato', 'carrot', 'chicken_thigh']);
  // Mandatory false-substring examples from the audit.
  assert.deepEqual(keys('грибів'), ['group:mushrooms']);
  assert.ok(!recognizeIngredientIds('грибів').some((id) => id.startsWith('fish') || id === 'cod' || id === 'salmon'));
  assert.deepEqual(keys('часник'), ['group:garlic']);
  assert.ok(!recognizeIngredientIds('часник часнику').some((id) => id.startsWith('tea')));
  assert.deepEqual(keys('морква'), ['group:carrot']);
  assert.deepEqual(recognizeIngredientIds('масло'), ['butter']);
  assert.ok(!recognizeIngredientIds('масло').some((id) => id.endsWith('oil')));
  assert.deepEqual(keys('горохові оладки'), []);
});

test('ordinary words and «raw» adjectives are not products', () => {
  for (const text of ['сира риба', 'сирі овочі']) assert.ok(!recognizeIngredientIds(text).includes('hard_cheese'), text);
  for (const word of ['салат', 'суп', 'вечеря', 'чай', 'страва', 'рецепт', 'так', 'savory oats', 'in stock']) {
    assert.deepEqual(keys(word), [], word);
  }
});

test('the catalog lexicon has no word form with two unrelated readings', () => {
  assert.deepEqual([...ambiguousFoodForms()], []);
});

test('products recognised in real recipe titles are ingredients of those recipes or carry no allergen surprise', () => {
  const surprises = [];
  for (const recipe of PLANNER_RECIPES) {
    const ids = new Set(recipe.pantryIds);
    for (const title of [recipe.title, recipe.english.title]) for (const { concepts, text } of recognizeFood(title)) {
      for (const concept of concepts) {
        const present = [...concept.ids, ...concept.excludeIds].some((id) => ids.has(id));
        const allergenOnlyFromTitle = concept.allergens.some((allergen) => !recipe.allergens.includes(allergen));
        if (!present && allergenOnlyFromTitle) surprises.push(`${recipe.id}: ${text} → ${concept.key}`);
      }
    }
  }
  assert.deepEqual(surprises, []);
});

test('typo tolerance is opt-in and only for a unique, long enough product', () => {
  assert.deepEqual(recognizeFood('картплі'), []);
  assert.equal(recognizeFood('картплі', { approximate: true })[0].ids[0], 'potato');
  assert.equal(recognizeFood('картплі', { approximate: true })[0].approximate, true);
  assert.deepEqual(recognizeFood('салат', { approximate: true }), []);
});
