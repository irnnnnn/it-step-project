import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerAssistant, createAssistantApp } from '../server/assistant.ts';
import { createGeminiModel } from '../server/assistantModel.ts';
import { readReply, readRequest, replyDrafts } from '../src/lib/assistant/contract.ts';
import { assistantCatalog, cookingSafety, generatedServingSubstitutions, rankAssistantCandidates, scaleGeneratedRecipe } from '../src/lib/assistant/food.ts';
import { asksToScale, requestedDishCount, requestedIngredients } from '../src/lib/assistant/query.ts';

const signal = new AbortController().signal;
const query = (message, options = {}) => readRequest({ message, language: 'uk', intent: 'ideas', ...options });
const modelReply = (answer, extra) => ({ answer, recipeIds: [], ...extra });
const pantryDraft = {
  title: 'Стегна на морквяно-картопляній подушці',
  description: 'Стегна з підрум’яненою шкіркою й овочами. Сметану подай окремо.',
  servings: 2, minutes: 55, appliances: ['oven'],
  ingredients: [
    { id: 'chicken_thigh', quantity: 450, unit: 'g' },
    { id: 'potato', quantity: 350, unit: 'g' },
    { id: 'onion', quantity: 80, unit: 'g' },
    { id: 'carrot', quantity: 100, unit: 'g' },
    { id: 'sour_cream', quantity: 90, unit: 'g' },
  ],
  steps: ['Розігрій духовку до 200 °C. Наріж картоплю, моркву й цибулю однаковими шматочками.',
    'Виклади овочі в жаростійку форму, а зверху поклади курячі стегна шкіркою догори.',
    'Запікай до готовності овочів і температури 74 °C у найтовстішій частині стегна.',
    'Дай страві трохи відпочити й подай зі сметаною.'],
};

test('maps Ukrainian and Russian inflections, cut names, English and unambiguous typos to canonical ingredients', () => {
  const source = [
    'Що приготувати зі сметани, картоплі, цибулі, моркви та курячих стегон?',
    'Что можно приготовить со сметаны, картошки, лука, моркови и курицы (бедро)?',
    'Sour cream, potato, onion, carrots and chicken thigh',
    'Сметана, картплі, цибуля, морква і куряче стегно',
  ];
  for (const message of source) {
    assert.deepEqual(requestedIngredients(message).flat(), ['sour_cream', 'potato', 'onion', 'carrot', 'chicken_thigh'], message);
  }
});

test('the reported five-product prompt supports a complete draft even without a catalog choice', async () => {
  const events = [];
  const reply = await answerAssistant(query('Що приготувати зі сметани, картоплі, цибулі, моркви та курячих стегон?'), async (prompt) => {
    assert.equal(prompt.intent, 'ideas');
    assert.deepEqual(prompt.requestedIngredients.map((group) => group[0][0]),
      ['sour_cream', 'potato', 'onion', 'carrot', 'chicken_thigh']);
    assert.ok(pantryDraft.ingredients.every(({ id }) => prompt.draftIngredients.some((item) => item.id === id)));
    assert.ok(prompt.candidates.every(({ ingredients }) => ingredients.some(([id]) => id === 'chicken_thigh')));
    return modelReply('Запечи стегна разом із овочами, а сметану подай окремо.', { generatedRecipes: [pantryDraft] });
  }, signal, (event) => events.push(event));
  assert.deepEqual(reply.recipeIds, []);
  assert.equal(reply.answer, 'Запечи стегна разом із овочами, а сметану подай окремо.');
  assert.equal(replyDrafts(readReply(reply))[0].ingredients[0].quantity, 450);
  assert.ok(cookingSafety(reply.generated, 'uk').some((tip) => tip.includes('74 °C')));
  assert.deepEqual(generatedServingSubstitutions(reply.generated).map(({ rule, amount }) => [rule.id, amount.value]),
    [['plain-greek-yogurt', 90]]);
  assert.ok(events.some(({ outcome }) => outcome === 'provider_ok'));
  assert.ok(events.some(({ outcome }) => outcome === 'no_catalog_match'));
});

test('Russian queries use the interface language and recover relevant cards when the model omits IDs', async () => {
  const events = [];
  const reply = await answerAssistant(query('Что приготовить из картошки и курицы?', { language: 'en' }), async (prompt) => {
    assert.equal(prompt.language, 'en');
    assert.equal(prompt.requestedIngredients[0][0][0], 'potato');
    return modelReply('Try a roasted chicken and potato dish.');
  }, signal, (event) => events.push(event));
  assert.ok(reply.recipeIds.length > 1);
  assert.ok(reply.recipeIds.includes('roasted-chicken-potatoes'));
  assert.equal(reply.answer, 'Try a roasted chicken and potato dish.');
  assert.equal(reply.catalogFallback, true);
  assert.ok(events.some(({ outcome }) => outcome === 'catalog_fallback'));
});

test('three simple chicken and potato ideas stay distinct and contain both products', async () => {
  const ids = rankAssistantCandidates('Запропонуй три прості страви з картоплі та курки.', () => 0, 3);
  const reply = await answerAssistant(query('Запропонуй три прості страви з картоплі та курки.'), async (prompt) => {
    assert.equal(prompt.desired, 3);
    return modelReply('Три різні ідеї з куркою й картоплею.', { recipeIds: ids });
  }, signal);
  assert.equal(new Set(reply.recipeIds).size, 3);
  for (const id of reply.recipeIds) {
    const ingredients = assistantCatalog.get(id).ingredients.map(({ ingredientId, pantryId }) => ingredientId ?? pantryId);
    assert.ok(ingredients.includes('potato') && ingredients.some((item) => /^(?:chicken_|whole_chicken)/u.test(item)));
  }
});

test('explicit counts survive the answer pipeline without catalog padding or extra model requests', async () => {
  const text = 'Запропонуй три страви з курячих стегон, картоплі, сметани, цибулі та моркви';
  for (const prompt of [text, 'Запропонуй три рецепти', 'Предложи три рецепта', 'Suggest three recipes']) {
    assert.equal(requestedDishCount(prompt), 3, prompt);
  }
  const alternateDrafts = [pantryDraft,
    { ...pantryDraft, title: 'Стегна, тушковані з овочами', appliances: ['stove'],
      steps: ['Підрум’янь стегна.', 'Тушкуй їх з овочами до 74 °C всередині птиці.', 'Подай сметану окремо.'] },
    { ...pantryDraft, title: 'Запіканка з курятини й картоплі',
      steps: ['Наріж овочі тонкими скибками.', 'Поклади нарізане м’ясо між шарами овочів.', 'Запечи до 74 °C всередині м’яса. Подай зі сметаною.'] },
  ];
  let calls = 0;
  const run = (drafts) => answerAssistant(query(text), async (prompt) => {
    calls++;
    assert.equal(prompt.desired, 3);
    return modelReply('Три перевірені варіанти.', { generatedRecipes: drafts, sections: [{ title: 'Три страви', items: ['Спробуй кожну.'] }] });
  }, signal);
  const full = readReply(await run(alternateDrafts));
  assert.equal(full.requestedRecipeCount, 3);
  assert.equal(replyDrafts(full).length, 3);
  const incomplete = readReply(await run([...alternateDrafts.slice(0, 2), { ...alternateDrafts[2], servings: 0 }]));
  assert.equal(incomplete.requestedRecipeCount, 3);
  assert.equal(replyDrafts(incomplete).length, 2);
  assert.deepEqual(incomplete.recipeIds, []);
  assert.doesNotMatch(incomplete.answer, /Три/);
  assert.equal(incomplete.sections, undefined);
  assert.equal(calls, 2);
});

test('fridge requests use only explicitly shared stock and preserve the active thread', async () => {
  const text = 'Що можна приготувати з продуктів у моєму холодильнику?';
  const events = [];
  const noConsent = await answerAssistant(query(text), () => assert.fail('No provider request is needed without ingredients'),
    signal, (event) => events.push(event.outcome));
  assert.match(noConsent.answer, /Врахувати мої дані/);
  assert.deepEqual(events, ['pantry_clarification']);
  const reply = await answerAssistant(query(text, {
    history: [{ role: 'user', text: 'Покажи простий спосіб приготування.' }],
    context: { pantry: [{ ingredient: 'carrot', quantity: 300, unit: 'g' }] },
  }), async (prompt) => {
    assert.deepEqual(prompt.settings.pantry.map(({ id }) => id), ['carrot']);
    assert.equal(prompt.history.length, 1);
    return modelReply('Спробуй запекти моркву.');
  }, signal);
  assert.match(reply.answer, /моркву/);
});

test('new drafts can use requested sour cream and thighs, accept several options and do not imitate catalog names', async () => {
  const sauce = { ...pantryDraft, title: 'Курячі стегна під сметанною підливою' };
  const second = { ...pantryDraft, title: 'Овочевий сотейник зі стегнами' };
  const reply = await answerAssistant(query('Створи новий рецепт курки у сметанному соусі.'), async (prompt) => {
    assert.equal(prompt.newRecipe, true);
    assert.deepEqual(prompt.candidates, []);
    assert.ok(prompt.draftIngredients.some(({ id }) => id === 'sour_cream'));
    return modelReply('Стегна в сметанному соусі.', { generatedRecipes: [sauce] });
  }, signal);
  assert.equal(reply.generated.title, sauce.title);
  const novel = await answerAssistant(query('Запропонуй рецепт, якого немає в каталозі.'), async (prompt) => {
    assert.equal(prompt.newRecipe, true);
    const fakeCatalog = { ...pantryDraft, title: assistantCatalog.get('ukrainian-borscht').title };
    return modelReply('Можна запекти стегна з овочами.', { generatedRecipes: [fakeCatalog, second] });
  }, signal);
  assert.deepEqual(replyDrafts(novel).map(({ title }) => title), [second.title]);
  const several = await answerAssistant(query('Запропонуй три прості страви з картоплі та курки.'), async () =>
    modelReply('Спробуй два способи.', { generatedRecipes: [sauce, second] }), signal);
  assert.equal(replyDrafts(several).length, 2);
});

test('answers the named borscht with its catalog recipe and preserves general cooking advice without a match', async () => {
  const borscht = await answerAssistant(query('Як приготувати борщ?'), async (prompt) => {
    assert.equal(prompt.intent, 'recipe');
    assert.equal(prompt.recipe.id, 'ukrainian-borscht');
    assert.ok(prompt.steps.length >= 3);
    return modelReply('Підготуй бульйон, овочі й бурякову засмажку.');
  }, signal);
  assert.equal(borscht.recipeIds[0], 'ukrainian-borscht');
  assert.equal(borscht.sections[0].title, 'Кроки з каталогу');
  const technique = await answerAssistant(query('Чому емульсія розшарувалася?', {
    history: [{ role: 'assistant', text: 'Вливай олію в суміш тонкою цівкою.' }],
  }), async (prompt) => {
    assert.equal(prompt.intent, 'recipe');
    assert.equal(prompt.history[0].role, 'assistant');
    return modelReply('Додавай олію повільніше.', { sections: [{ title: 'Як відновити емульсію',
      items: ['Почни з невеликої кількості води.', 'Поступово вбий суміш вінчиком.'] }] });
  }, signal);
  assert.deepEqual(technique.recipeIds, []);
  assert.equal(technique.answer, 'Додавай олію повільніше.');
  assert.equal(technique.sections[0].items.length, 2);
});

test('five dinners for two with a budget use explicit request parameters and verified substitution stays scoped', async () => {
  const plan = await answerAssistant(query('Склади вечері на п’ять днів для двох людей до 1500 грн.'), async (prompt) => {
    assert.equal(prompt.intent, 'plan');
    return modelReply('Готово до розрахунку.', { plan: { days: 1, meals: ['lunch'], budget: 1800, servings: 3 } });
  }, signal);
  assert.deepEqual([plan.plan.days, plan.plan.servings, plan.plan.meals, plan.plan.budget], [5, 2, ['dinner'], 1500]);
  const ask = async (text, options) => answerAssistant(query(text, options),
    async () => modelReply('Запропоную відповідний варіант.'), signal);
  assert.deepEqual((await ask('Чим можна замінити сметану?')).ingredientSubstitutions, ['plain-greek-yogurt', 'lactose-free-sour-cream']);
  // Yogurt can curdle in a hot sauce; only the lactose-free sour cream, verified for hot sauces, remains.
  assert.deepEqual((await ask('Чим замінити сметану в гарячому соусі?')).ingredientSubstitutions, ['lactose-free-sour-cream']);
  assert.equal((await ask('Чим замінити сметану?', { context: { restrictions: { selectedAllergens: ['dairy'] } } })).ingredientSubstitutions, undefined);
});

test('serving follow-up applies exact quantities without changing temperatures and cooking time', () => {
  const servings = asksToScale('Перерахуй попередній рецепт на чотири порції.');
  const recipe = scaleGeneratedRecipe(pantryDraft, servings, 'uk');
  assert.equal(recipe.servings, 4);
  assert.deepEqual(recipe.ingredients.map(({ quantity }) => quantity), [900, 700, 160, 200, 180]);
  assert.equal(recipe.minutes, 55);
  assert.ok(recipe.steps.join(' ').includes('74 °C'));
  assert.equal(pantryDraft.servings, 2);
});

test('Gemini SDK adapter sends one structured request and parses the model text', async (t) => {
  const reply = modelReply('Запечи стегна з овочами.', { generatedRecipes: [pantryDraft] });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const request = new Request(input, init);
    requests.push({ url: request.url, body: await request.json() });
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text: JSON.stringify(reply) }] } }] });
  });
  const model = createGeminiModel('fixture-server-key', 'gemini-3.1-flash-lite');
  assert.deepEqual(await model({ language: 'uk', request: 'Что приготовить?' }, signal), reply);
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /gemini-3\.1-flash-lite:generateContent/u);
  assert.equal(requests[0].body.generationConfig.responseMimeType, 'application/json');
  assert.equal(requests[0].body.generationConfig.responseJsonSchema.properties.generatedRecipes.maxItems, 3);
});

test('rejects unsafe optional fields independently and emits events without private text or provider errors', async () => {
  const events = [];
  let requests = 0, admissions = 0;
  const { app } = createAssistantApp({ ASSISTANT_ENABLED: '1', ASSISTANT_RUN_DIAGNOSTICS: '0' }, {
    verify: async () => 'private-fixture-id',
    quota: { acquire: () => ++admissions <= 3 ? { expiresAt: Date.now() + 65000, release() {} } : { error: 'quota' }, close() {} },
    log: (event) => events.push(event),
    generate: async () => {
      requests++;
      if (requests === 1) return modelReply('Спробуй запікання.', { generatedRecipes: [{ ...pantryDraft, minutes: -1 }, pantryDraft],
        sections: [{ title: 'Ціна', items: ['15 грн'] }] });
      if (requests === 2) throw new Error('private-provider-message');
      throw Object.assign(new Error('private-provider-quota'), { status: 429 });
    },
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const send = () => fetch('http://127.0.0.1:' + server.address().port + '/api/assistant', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer private-fixture-token' },
      body: JSON.stringify({ message: 'Запропонуй страву з картоплі й курки. secret prompt marker', intent: 'ideas', language: 'uk' }),
    });
    const usable = await send();
    assert.equal(usable.status, 200);
    assert.equal(replyDrafts(readReply(await usable.json())).length, 1);
    // Error bodies add only the request id, which matches the X-Request-Id header.
    const error = async (response) => {
      const { requestId, ...rest } = await response.json();
      assert.equal(requestId, response.headers.get('x-request-id'));
      assert.match(requestId, /^[0-9a-f]{12}$/);
      return rest;
    };
    assert.deepEqual(await error(await send()), { error: 'unavailable' });
    assert.deepEqual(await error(await send()), { error: 'provider-quota' });
    assert.deepEqual(await error(await send()), { error: 'quota' });
    assert.equal(requests, 3);
    assert.deepEqual(events.map(({ outcome }) => outcome), [
      'provider_ok', 'optional_field_rejected', 'optional_field_rejected', 'no_catalog_match', 'reply',
      'provider_error', 'provider_quota', 'request_quota',
    ]);
    assert.ok(events.every((event) => event.event === 'assistant_request' && event.provider === 'fixture' && event.durationMs >= 0 &&
      /^[0-9a-f]{12}$/.test(event.requestId)));
    assert.doesNotMatch(JSON.stringify(events), /private-|secret prompt marker/u);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});
