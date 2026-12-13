import assert from 'node:assert/strict';
import test from 'node:test';
import { answerAssistant } from '../server/assistant.ts';
import { readReply, readRequest } from '../src/lib/assistant/contract.ts';
import { assistantCatalog, compatible, emptyRestrictions, explicitRestrictions, mergeRestrictions, rankAssistantCandidates } from '../src/lib/assistant/food.ts';
import { requestedIngredients } from '../src/lib/assistant/query.ts';
import { parseFoodRequest } from '../src/lib/food/request.ts';

const signal = new AbortController().signal;
const ask = (message, options = {}) => readRequest({ message, language: 'uk', intent: 'ideas', ...options });
const roles = (text) => parseFoodRequest(text).mentions.map(({ text: word, role }) => `${word}:${role}`);
const hasAll = (recipeId, groups) => groups.every((group) => assistantCatalog.get(recipeId).pantryIds.some((id) => group.includes(id)));
const chicken = ['chicken_fillet', 'chicken_thigh', 'chicken_thigh_fillet', 'whole_chicken'];

test('the ten audit requests get the right role for every product', () => {
  const cases = {
    'Приготуй щось із гречкою та буряком': ['гречкою:want', 'буряком:want'],
    'Що можна зробити з картоплею та куркою?': ['картоплею:want', 'куркою:want'],
    'Хочу вечерю без грибів': ['грибів:exclude'],
    'Без молока, але з картоплею і куркою': ['молока:exclude', 'картоплею:want', 'куркою:want'],
    'З рисом, але без морепродуктів': ['рисом:want', 'морепродуктів:exclude'],
    'Не хочу цибулю, проте часник можна': ['цибулю:exclude', 'часник:allowed'],
    'Без яєць та молока': ['яєць:exclude', 'молока:exclude'],
    'Є курка, картопля та сметана, але немає цибулі': ['курка:have', 'картопля:have', 'сметана:have', 'цибулі:missing'],
    'Можна з грибами, але не з рибою': ['грибами:optional', 'рибою:exclude'],
    "Без м'яса, бажано з овочами": ['мяса:exclude', 'овочами:optional'],
  };
  for (const [text, expected] of Object.entries(cases)) assert.deepEqual(roles(text), expected, text);
});

test('«без грибів» does not create a fish restriction and exclusions do not capture wanted products', () => {
  const mushrooms = explicitRestrictions('Хочу вечерю без грибів');
  assert.deepEqual(mushrooms.selectedAllergens, []);
  assert.deepEqual(mushrooms.selectedDislikes, ['mushrooms']);
  assert.ok(mushrooms.avoidedIngredients.includes('mushrooms') && !mushrooms.avoidedIngredients.includes('fish'));

  const milk = explicitRestrictions('Без молока, але з картоплею і куркою');
  assert.deepEqual(milk.selectedAllergens, []);
  assert.ok(milk.avoidedIngredients.includes('milk'));
  for (const id of ['potato', ...chicken]) assert.ok(!milk.avoidedIngredients.includes(id), id);
  assert.deepEqual(requestedIngredients('Без молока, але з картоплею і куркою'), [['potato'], chicken]);
  // «молоко» is a product, not every dairy product.
  assert.ok(!milk.avoidedIngredients.includes('sour_cream') && !milk.avoidedIngredients.includes('hard_cheese'));
  assert.ok(explicitRestrictions('Без молочних продуктів').selectedAllergens.includes('dairy'));
});

test('lists after a comma keep the exclusion, contrast words end it', () => {
  const list = explicitRestrictions('Без молока, яєць та сиру');
  for (const id of ['milk', 'eggs', 'hard_cheese', 'cottage_cheese']) assert.ok(list.avoidedIngredients.includes(id), id);
  assert.deepEqual(roles('Без часнику, але з цибулею'), ['часнику:exclude', 'цибулею:want']);
  assert.deepEqual(roles('Цибулю не хочу'), ['цибулю:exclude']);
  assert.deepEqual(roles('Чим можна замінити сметану?'), ['сметану:want']);
});

test('category words exclude their whole group; products exclude their family only', () => {
  assert.deepEqual(explicitRestrictions('З рисом, але без морепродуктів').selectedAllergens, ['shellfish']);
  assert.deepEqual(explicitRestrictions('Можна з грибами, але не з рибою').selectedAllergens, ['fish']);
  const meat = explicitRestrictions("Без м'яса, бажано з овочами");
  assert.ok(meat.avoidedIngredients.includes('pork') && meat.avoidedIngredients.includes('chicken_fillet'));
  assert.ok(!meat.avoidedIngredients.includes('salmon') && !meat.avoidedIngredients.includes('carrot'));
  const onion = explicitRestrictions('Не хочу цибулю, проте часник можна');
  assert.ok(onion.avoidedIngredients.includes('red_onion') && !onion.avoidedIngredients.includes('garlic'));
  assert.deepEqual(explicitRestrictions('Без масла').avoidedIngredients, ['butter']);
});

test('missing at home is not an allergy or an exclusion, and allergies are explicit', () => {
  for (const text of ['Немає молока', 'Молоко закінчилось', 'I have no milk']) {
    const restrictions = explicitRestrictions(text);
    assert.deepEqual([restrictions.selectedAllergens, restrictions.avoidedIngredients], [[], []], text);
    assert.ok(parseFoodRequest(text).missingIds.includes('milk'), text);
  }
  assert.deepEqual(explicitRestrictions('У мене алергія на горіхи та мед').selectedAllergens, ['tree_nuts', 'honey']);
  assert.deepEqual(parseFoodRequest('Алергія на молоко').allergies, ['dairy']);
  assert.deepEqual(parseFoodRequest('Непереносимість лактози').intolerances, ['dairy']);
  assert.deepEqual(parseFoodRequest('nut allergy, I have potatoes').allergies, ['tree_nuts']);
  // An ambiguous wish is not turned into a categorical restriction.
  const plain = explicitRestrictions('Хочу щось легке на вечерю');
  assert.deepEqual([plain.selectedAllergens, plain.avoidedIngredients, plain.selectedDislikes], [[], [], []]);
});

test('English requests use the same mechanism', () => {
  const restrictions = explicitRestrictions('Chicken and potatoes without mushrooms or dairy');
  assert.deepEqual(restrictions.selectedAllergens, ['dairy']);
  assert.deepEqual(restrictions.selectedDislikes, ['mushrooms']);
  assert.deepEqual(requestedIngredients('Chicken and potatoes without mushrooms or dairy'), [chicken, ['potato']]);
  assert.deepEqual(roles('gluten free pasta with chicken'), ['gluten:exclude', 'pasta:want', 'chicken:want']);
});

test('recognised products drive candidate selection', () => {
  const ids = rankAssistantCandidates('Що можна зробити з картоплею та куркою?', () => 0, 8);
  assert.ok(ids.length >= 2);
  assert.ok(ids.every((id) => hasAll(id, [['potato'], chicken])), ids.join());
  // Three named products: every card has at least two; a dish without the missing onion comes first.
  const named = [chicken, ['potato'], ['sour_cream']];
  const missing = rankAssistantCandidates('Є курка, картопля та сметана, але немає цибулі', () => 0, 5);
  assert.ok(missing.length > 0 && missing.every((id) => named.filter((group) => hasAll(id, [group])).length >= 2), missing.join());
  assert.ok(!assistantCatalog.get(missing[0]).pantryIds.includes('onion'));
  const optional = rankAssistantCandidates('Можна з грибами, але не з рибою', (recipe) =>
    compatible(recipe, explicitRestrictions('Можна з грибами, але не з рибою')) ? 0 : null, 5);
  assert.ok(optional.length && optional.every((id) => assistantCatalog.get(id).pantryIds.some((item) => /mushroom|porcini|shiitake/u.test(item))));
  assert.ok(optional.every((id) => !assistantCatalog.get(id).allergens.includes('fish')));
});

test('end to end: no dish has buckwheat and beetroot, so the assistant says so and offers partial matches', async () => {
  const events = [];
  const reply = await answerAssistant(ask('Приготуй щось із гречкою та буряком'), async (prompt) => {
    assert.deepEqual(prompt.requestedIngredients.map((group) => group[0][0]), ['buckwheat', 'beetroot']);
    assert.equal(prompt.requestDetails.catalogHasAllRequested, false);
    return { answer: 'Ось ідеї.', recipeIds: [] };
  }, signal, (event) => events.push(event));
  assert.ok(reply.answer.includes('немає перевіреної страви'), reply.answer);
  assert.ok(reply.recipeIds.length > 0);
  assert.ok(reply.recipeIds.every((id) => hasAll(id, [['buckwheat']]) || hasAll(id, [['beetroot']])));
  assert.ok(events.some(({ outcome }) => outcome === 'partial_match_fallback'));
  readReply(reply);
});

test('end to end: exclusions reach the model and filter its choices; wanted products are kept', async () => {
  const dairyChicken = [...assistantCatalog.values()].find((recipe) => hasAll(recipe.id, [['potato'], chicken]) && recipe.pantryIds.includes('milk'));
  const reply = await answerAssistant(ask('Без молока, але з картоплею і куркою'), async (prompt) => {
    assert.deepEqual(prompt.requestedIngredients.map((group) => group[0][0]), ['potato', 'chicken_fillet']);
    assert.deepEqual(prompt.requestDetails.excluded, ['молоко']);
    assert.ok(prompt.candidates.length > 0);
    assert.ok(prompt.candidates.every(({ ingredients }) => !ingredients.some(([id]) => id === 'milk')));
    return { answer: 'Запечи курку з картоплею.', recipeIds: [prompt.candidates[0].id, ...(dairyChicken ? [dairyChicken.id] : [])] };
  }, signal);
  assert.ok(reply.recipeIds.length > 0);
  assert.ok(reply.recipeIds.every((id) => hasAll(id, [['potato'], chicken]) && !assistantCatalog.get(id).pantryIds.includes('milk')));
  assert.ok(reply.restrictions.avoidedIngredients.includes('milk'));
  readReply(reply);
});

test('end to end: saved allergens stay in force whatever the text says', async () => {
  const context = { restrictions: { selectedAllergens: ['dairy'], selectedDislikes: ['garlic'] } };
  const dairy = [...assistantCatalog.values()].find((recipe) => recipe.allergens.includes('dairy') && recipe.pantryIds.includes('potato'));
  const reply = await answerAssistant(ask('Можна з молоком і сиром, часник можна, картопля є', { context, candidates: [dairy.id] }), async (prompt) => {
    assert.deepEqual(prompt.settings.restrictions.selectedAllergens, ['dairy']);
    assert.ok(prompt.candidates.every(({ allergens }) => !allergens.includes('dairy')));
    return { answer: 'Ідеї.', recipeIds: [dairy.id] };
  }, signal);
  assert.ok(!reply.recipeIds.includes(dairy.id));
  // The reply carries only what the text stated; the profile itself is never edited by the assistant.
  assert.deepEqual(reply.restrictions.selectedAllergens, []);
  const merged = mergeRestrictions({ ...emptyRestrictions, ...context.restrictions }, reply.restrictions);
  assert.deepEqual([merged.selectedAllergens, merged.selectedDislikes], [['dairy'], ['garlic']]);
});

test('end to end: missing products are avoided by drafts but never become restrictions', async () => {
  const reply = await answerAssistant(ask('Є курка, картопля та сметана, але немає цибулі'), async (prompt) => {
    assert.deepEqual(prompt.requestDetails.missingAtHome, ['цибуля']);
    assert.ok(!prompt.draftIngredients.some(({ id }) => id === 'onion'));
    assert.deepEqual(prompt.settings.restrictions.avoidedIngredients, []);
    return { answer: 'Спробуй курку зі сметаною.', recipeIds: [] };
  }, signal);
  assert.deepEqual(reply.restrictions.avoidedIngredients, []);
  assert.ok(reply.recipeIds.length > 0);
});

test('end to end in English: the same request is understood and answered in English', async () => {
  const reply = await answerAssistant(readRequest({ message: 'Something with potatoes and chicken but no mushrooms', language: 'en', intent: 'ideas' }),
    async (prompt) => {
      assert.deepEqual(prompt.requestedIngredients.map((group) => group[0][0]), ['potato', 'chicken_fillet']);
      assert.deepEqual(prompt.requestDetails.excluded, ['mushrooms']);
      return { answer: 'Try a roast.', recipeIds: [] };
    }, signal);
  assert.ok(reply.recipeIds.length > 0);
  assert.ok(reply.recipeIds.every((id) => !assistantCatalog.get(id).pantryIds.includes('mushrooms')));
  assert.ok(reply.answer.startsWith('These dishes passed'));
});
