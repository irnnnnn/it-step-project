import assert from 'node:assert/strict';
import test from 'node:test';
import { answerAssistant } from '../server/assistantAnswer.ts';
import { readRequest } from '../src/lib/assistant/contract.ts';
import { assistantCatalog, explicitRestrictions } from '../src/lib/assistant/food.ts';
import { recognizeIngredientIds } from '../src/lib/food/lexicon.ts';
import { parseFoodRequest } from '../src/lib/food/request.ts';
import { getRecipeSearchIndex, prepareRecipeQuery, rankRecipeSearch } from '../src/lib/recipeSearch.ts';

test('independent Ukrainian clause and ingredient review', () => {
  const mushrooms = explicitRestrictions('Без грибів');
  assert.ok(mushrooms.avoidedIngredients.includes('mushrooms'));
  assert.ok(!mushrooms.selectedAllergens.includes('fish'));
  const milk = parseFoodRequest('Без молока, але з картоплею і куркою');
  assert.ok(milk.excludedIds.includes('milk'));
  assert.ok(milk.wanted.some((group) => group.includes('potato')));
  assert.ok(milk.wanted.some((group) => group.includes('chicken_fillet')));
  assert.ok(!milk.excludedIds.includes('potato') && !milk.excludedIds.includes('chicken_fillet'));
  const grains = parseFoodRequest('Приготуй з гречкою та буряком');
  for (const id of ['buckwheat', 'beetroot']) assert.ok(grains.wanted.some((group) => group.includes(id)));

  const unavailable = parseFoodRequest('Є курка, але немає цибулі');
  assert.deepEqual(unavailable.missingIds, ['onion']);
  assert.deepEqual(unavailable.allergies, []);
  assert.deepEqual(unavailable.excludedIds, []);
});

test('independent English search and boundary cases exclude unrelated concepts', () => {
  const collect = (query) => [...assistantCatalog.values()].filter((recipe) =>
    rankRecipeSearch(getRecipeSearchIndex(recipe), prepareRecipeQuery(query)) !== null);
  const ukrainian = collect('картоплю').map(({ id }) => id);
  assert.ok(ukrainian.includes('roasted-chicken-potatoes'));
  assert.deepEqual(collect('potatoes').map(({ id }) => id), ukrainian);
  assert.equal(collect('картоплю бзджґрфл').length, 0);
  assert.deepEqual(recognizeIngredientIds('помідорами'), recognizeIngredientIds('томатами'));
  assert.deepEqual(recognizeIngredientIds('courgettes'), recognizeIngredientIds('zucchini'));
  assert.deepEqual(recognizeIngredientIds('sweet potato'), ['sweet_potato']);
  const english = parseFoodRequest('Fish-free soup with mushrooms');
  assert.deepEqual(english.excludedCategories, ['fish']);
  assert.ok(english.wanted.some((group) => group.includes('mushrooms')));
  const missing = parseFoodRequest('Cook with chicken, but I ran out of onions');
  assert.deepEqual(missing.missingIds, ['onion']);
  assert.deepEqual(missing.allergies, []);
});

test('catalog and returned recipes keep saved allergens even if harmless text appears in the next turn', async () => {
  const dairy = [...assistantCatalog.values()].filter(({ allergens }) => allergens.includes('dairy'));
  assert.ok(dairy.length > 0);
  const input = readRequest({
    message: 'Cook with chicken and potatoes, but I ran out of onions',
    language: 'en', intent: 'ideas', candidates: dairy.slice(0, 4).map(({ id }) => id),
    history: [{ role: 'user', text: 'Dairy is fine.' }],
    context: { restrictions: { selectedAllergens: ['dairy'] } },
  });
  let candidates;
  const reply = await answerAssistant(input, async (prompt) => {
    candidates = prompt.candidates;
    // The provider's selection is advisory. These fixture IDs are validated locally.
    return { answer: 'Here are the options.', recipeIds: [dairy[0].id, ...candidates.map(({ id }) => id)] };
  }, new AbortController().signal);
  assert.ok(candidates.length > 0 && reply.recipeIds.length > 0);
  for (const id of [...candidates.map((row) => row.id), ...reply.recipeIds]) {
    assert.ok(!assistantCatalog.get(id).allergens.includes('dairy'), id);
  }
});

test('negated allergy must not add a fish allergy', { todo: 'Confirmed morphology follow-up' }, () => {
  assert.deepEqual(parseFoodRequest('Не маю алергії на рибу').allergies, []);
});

test('second explicit verb should reset the exclusion scope', { todo: 'Confirmed morphology follow-up' }, () => {
  const input = parseFoodRequest('Гриби не додавай і цибулю додай');
  assert.ok(input.excludedIds.includes('mushrooms'));
  assert.ok(!input.excludedIds.includes('onion'));
  assert.ok(input.wanted.some((group) => group.includes('onion')));
});

test('English synonym eggplant applies the same request exclusion as aubergine', { todo: 'Confirmed English lexicon follow-up' }, () => {
  assert.ok(parseFoodRequest('without aubergine').excludedIds.includes('eggplant'));
  assert.ok(parseFoodRequest('without eggplant').excludedIds.includes('eggplant'));
});
