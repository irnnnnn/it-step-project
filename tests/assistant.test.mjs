import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createAssistantApp, answerAssistant } from '../server/assistant.ts';
import { freeLimits, openAssistantQuota } from '../server/assistantQuota.ts';
import { createFirebaseVerifier } from '../server/assistantAuth.ts';
import { readRequest } from '../src/lib/assistant/contract.ts';
import { assistantCatalog, compatible, emptyRestrictions, explicitRestrictions, generatedNutrition } from '../src/lib/assistant/food.ts';
import { buildAssistantMenu } from '../src/lib/assistant/planning.ts';
import { assistantHistorySchema, assistantRecipesSchema } from '../src/lib/assistant/storage.ts';
import { SUPERMARKETS } from '../src/data/supermarkets.ts';

const idea = { message: 'What can I make?', language: 'en', intent: 'ideas', history: [] };
const signal = new AbortController().signal;
const generated = { title: 'Warm Apple and Carrot Bowl', description: 'A warm bowl with lightly sautéed apples.',
  servings: 2, minutes: 18, ingredients: [{ id: 'apple', quantity: 180, unit: 'g' }, { id: 'carrot', quantity: 80, unit: 'g' }],
  steps: ['Wash the produce.', 'Cut it into small pieces.', 'Sauté until tender.'], appliances: ['stove'] };

test('forwards only bounded canonical context and excludes expired pantry rows', async () => {
  const { context } = readRequest({ ...idea, authToken: 'token', email: 'irrelevant@example.test', context: {
    notes: 'private', uid: 'private', pantry: [{ ingredient: 'potato', quantity: 300, unit: 'g', expiresOn: '2020-01-01' },
      { ingredient: 'carrot', quantity: null, unit: null }],
  } });
  assert.equal(Object.hasOwn(context, 'uid'), false);
  await answerAssistant(readRequest({ ...idea, context }), async (model) => {
    assert.ok(model.candidates.length <= 8);
    assert.deepEqual(model.settings.pantry.map(({ id, quantity }) => [id, quantity]), [['carrot', null]]);
    assert.ok(!JSON.stringify(model).includes('private'));
    return { answer: 'I can help with a recipe.', recipeIds: [] };
  }, signal);
  assert.throws(() => readRequest({ ...idea, message: 'a'.repeat(1201) }));
  assert.throws(() => readRequest({ ...idea, candidates: Array.from({ length: 9 }, () => 'potato') }));
});

test('accepts only shortlisted recipe IDs and enforces both stated and saved restrictions', async () => {
  const dairy = [...assistantCatalog.values()].find((recipe) => recipe.allergens.includes('dairy'));
  const safe = [...assistantCatalog.values()].find((recipe) =>
    compatible(recipe, { ...emptyRestrictions, selectedAllergens: ['dairy'] }));
  const input = readRequest({ ...idea, message: 'Something without dairy or mushrooms', candidates: [dairy.id, safe.id] });
  const result = await answerAssistant(input, async () => ({
    answer: 'Dinner idea.', recipeIds: [dairy.id, safe.id, 'invented', 'vegetable-ragout'],
  }), signal);
  assert.deepEqual(result.restrictions.selectedAllergens, ['dairy']);
  assert.deepEqual(result.restrictions.selectedDislikes, ['mushrooms']);
  assert.ok(!result.recipeIds.includes(dairy.id));
  assert.ok(!result.recipeIds.includes('invented'));
  assert.ok(explicitRestrictions('Без молочних продуктів').selectedAllergens.includes('dairy'));
  await assert.rejects(() => answerAssistant(input, async () => ({ answer: 'Total 12 UAH', recipeIds: [] }), signal));
});

test('validates generated recipes and does not accept an unlisted product or restricted allergen', async () => {
  const recipe = { ...generated, ingredients: [ { ...generated.ingredients[0], id: 'apples' }, generated.ingredients[1] ] };
  const input = readRequest({ ...idea, message: 'A warm apple and carrot recipe' });
  const reply = await answerAssistant(input, async () => ({ answer: 'Try this draft.', generated: recipe, recipeIds: [] }), signal);
  assert.equal(reply.generated?.title, recipe.title);
  const vegan = await answerAssistant(readRequest({ ...idea, message: 'vegan ideas' }),
    async () => ({ answer: 'Try this draft.', generated: recipe, recipeIds: [] }), signal);
  assert.equal(vegan.generated, undefined);
  const unsupported = { ...recipe, ingredients: [{ id: 'carrot', quantity: 90, unit: 'cup' }, recipe.ingredients[0]] };
  await assert.rejects(() => answerAssistant(input, async () => ({ answer: 'Draft', generated: unsupported, recipeIds: [] }), signal));
  assert.equal(generatedNutrition({ ...recipe, ingredients: [{ id: 'oil', quantity: 1, unit: 'tbsp' }] }), null);
});

test('uses existing substitution rules and no replacement for excluded ingredients', async () => {
  const input = readRequest({ ...idea, intent: 'substitute', recipeId: 'ukrainian-borscht' });
  const reply = await answerAssistant(input, async (prompt) => {
    assert.ok(prompt.substitutions.length);
    return { answer: 'Available substitutions.', recipeIds: [] };
  }, signal);
  assert.ok(reply.substitution.length);
  const exclude = await answerAssistant(readRequest({ ...input, context: { restrictions: { selectedAllergens: ['dairy'] } } }),
    async () => ({ answer: 'Check alternatives.', recipeIds: ['invented'] }), signal);
  assert.ok(!exclude.substitution?.some((row) => row.ruleId === 'plain-greek-yogurt'));
});

test('planner preview uses package prices, respects the budget and keeps existing meals', () => {
  const planner = { menuEntries: [], recipeRestrictions: emptyRestrictions, selectedDays: ['mon'], selectedMeals: ['dinner'],
    plannedServings: 2, diners: { adults: 2, children: 0 }, weeklyBudget: 1500, excludedRecipeIds: [], recipeSubstitutions: {}, selectedVibes: [],
    menuPreferences: { mode: 'balanced', useLeftovers: false, maxMinutes: 0, maxDifficulty: 'hard' } };
  const cart = { selectedStore: SUPERMARKETS[0], planningPantryStock: {}, budgetBasket: { entries: {}, customCount: 0 }, preparedMenuBatches: new Map() };
  const profile = { food: { maxMinutes: null, maxDifficulty: null } };
  const model = { evaluate: () => null };
  const noBudget = buildAssistantMenu({ meals: ['dinner'], days: 1, budget: 0 }, emptyRestrictions, planner, cart, profile, model);
  assert.equal(noBudget.added.length, 0);
  assert.ok(noBudget.coverage.counts.budget + noBudget.coverage.counts.pricing > 0);
  const draft = buildAssistantMenu({ meals: ['dinner'], days: 1, budget: 1500, servings: 3 }, emptyRestrictions, planner, cart, profile, model);
  assert.ok(draft.added.length > 0 && draft.quote.amountUah <= 1500);
  assert.ok(draft.added.every(({ servings }) => servings === 3));
  assert.ok(draft.groceries.purchases.length > 0);
  assert.deepEqual(planner.menuEntries, []);
  const next = buildAssistantMenu({ meals: ['dinner'], days: 2, budget: 1500 }, emptyRestrictions,
    { ...planner, menuEntries: draft.draft }, cart, profile, model);
  assert.deepEqual(next.draft[0], draft.draft[0]);
  const dairy = [...assistantCatalog.values()].find((recipe) => recipe.allergens.includes('dairy'));
  const existing = { id: 'existing-dish', recipeId: dairy.id, day: 'mon', meal: 'dinner', servings: 2, source: 'manual' };
  const restricted = buildAssistantMenu({ meals: ['dinner'], days: 2, budget: 1500 },
    { ...emptyRestrictions, selectedAllergens: ['dairy'] }, { ...planner, menuEntries: [existing] }, cart, profile, model);
  assert.equal(restricted.existingIncompatible, 1);
  assert.deepEqual(restricted.draft[0], existing);
  assert.ok(restricted.added.every(({ recipeId }) => !assistantCatalog.get(recipeId).allergens.includes('dairy')));
});

test('durable quotas arbitrate concurrent processes and survive restart', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'assistant-quota-'));
  const path = join(temp, 'limits.sqlite');
  const limit = { ...freeLimits, perUser: 2, service: 3, parallel: 1 };
  let db = openAssistantQuota(path, limit);
  const other = openAssistantQuota(path, limit);
  const now = Date.parse('2026-12-09T12:00:00Z');
  try {
    const first = db.acquire('alice', now);
    assert.equal(other.acquire('alice', now + 4000).error, 'rate');
    assert.equal(other.acquire('bob', now + 4000).error, 'rate');
    first.release();
    assert.equal(other.acquire('alice', now + 15).error, 'rate');
    db.close();
    db = openAssistantQuota(path, limit);
    db.acquire('alice', now + 5000).release();
    assert.equal(db.acquire('alice', now + 8000).error, 'quota');
    db.acquire('bob', now + 9000).release();
    assert.equal(other.acquire('new-uid', now + 9001).error, 'quota');
    db.acquire('alice', now + 86_400_000).release();
  } finally { db.close(); other.close(); await rm(temp, { recursive: true, force: true }); }
});

test('endpoint checks authorization, hides sensitive text and handles malformed replies, quota and oversized requests', async () => {
  const quota = openAssistantQuota(':memory:', { ...freeLimits, intervalMs: 0, perUser: 3 });
  const knownToken = 'fixture-valid-firebase-token';
  let modelRequests = 0;
  const { app } = createAssistantApp({ ASSISTANT_ENABLED: '1' }, {
    quota,
    verify: async (token) => token === knownToken ? 'specific-private-uid' : null,
    generate: async (input) => {
      modelRequests++;
      assert.ok(!JSON.stringify(input).includes('example.test'));
      assert.ok(!JSON.stringify(input).includes('specific-private-uid'));
      assert.ok(!JSON.stringify(input).includes(knownToken));
      if (input.request.includes('invalid')) return { answer: '<script>bad()</script>' };
      if (input.request.includes('quota')) throw Object.assign(new Error('private-provider-message'), { status: 429 });
      return { answer: 'Find a recipe using the available ingredients.', recipeIds: ['vegetable-ragout'] };
    },
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const url = 'http://127.0.0.1:' + server.address().port + '/api/assistant';
    const post = (data, token, headers = {}) => fetch(url, { method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers },
      body: JSON.stringify(data) });
    assert.equal((await post(idea)).status, 401);
    assert.equal((await post(idea, 'not-a-verified-token-at-all')).status, 401);
    assert.equal((await post(idea, knownToken, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await post({ ...idea, message: 'x'.repeat(20_000) }, knownToken)).status, 413);
    const response = await post({ ...idea, message: 'Ideas specific-private-uid a@example.test ' + knownToken }, knownToken);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await (await post({ ...idea, message: 'invalid' }, knownToken)).json(), { error: 'response' });
    assert.deepEqual(await (await post({ ...idea, message: 'provider quota' }, knownToken)).json(), { error: 'provider-quota' });
    assert.deepEqual(await (await post(idea, knownToken)).json(), { error: 'quota' });
    assert.equal(modelRequests, 3);
  } finally { await new Promise((resolve) => server.close(resolve)); quota.close(); }
});

test('disabled assistant needs no key, emulator auth cannot be enabled in production, and storage is explicit', () => {
  const app = createAssistantApp({});
  assert.equal(typeof app.app, 'function');
  assert.equal(createFirebaseVerifier({ NODE_ENV: 'production', ASSISTANT_AUTH_EMULATOR: '1',
    VITE_FIREBASE_PROJECT_ID: 'demo-smakota', VITE_FIREBASE_API_KEY: 'test' }), undefined);
  assert.deepEqual(assistantHistorySchema.restore({ enabled: false, items: [{ id: 'saved', title: 'old', messages: [] }] }),
    { enabled: false, items: [] });
  assert.deepEqual(assistantRecipesSchema.restore({ recipes: [{ id: 'saved', recipe: { ...generated, servings: -3 } }] }), { recipes: [] });
});

test('assistant uses conservative default limits and fails closed on authorization or quota storage errors', async () => {
  assert.deepEqual(freeLimits, { perUser: 5, service: 50, intervalMs: 5000, parallel: 4 });
  let generated = 0;
  const generate = async () => { generated++; return { answer: 'One idea.', recipeIds: [] }; };
  const verify = async () => 'verified-uid';
  const broken = { acquire: async () => { throw Object.assign(new Error('private IAM failure'), { code: 7 }); }, close() {} };

  const config = [
    { env: {}, dependencies: { verify, generate, quota: broken }, error: 'disabled' },
    { env: { ASSISTANT_ENABLED: '1', ASSISTANT_QUOTA_BACKEND: 'firestore', ASSISTANT_QUOTA_DB: '/tmp/not-a-fallback.sqlite' },
      dependencies: { verify, generate }, error: 'disabled' },
    { env: { ASSISTANT_ENABLED: '1' }, dependencies: { verify, generate, quota: broken }, error: 'unavailable' },
    { env: { ASSISTANT_ENABLED: '1' }, dependencies: { verify, generate,
      quota: { acquire: () => ({ expiresAt: Date.now() + 500, release() {} }), close() {} } }, error: 'unavailable' },
  ];
  for (const item of config) {
    const { app, close } = createAssistantApp(item.env, item.dependencies);
    const server = app.listen(0, '127.0.0.1');
    try {
      await new Promise((resolve) => server.once('listening', resolve));
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/assistant', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer fictional-valid-firebase-token' },
        body: JSON.stringify(idea),
      });
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: item.error });
    } finally { await new Promise((resolve) => server.close(resolve)); close(); }
  }
  assert.equal(generated, 0);
});
