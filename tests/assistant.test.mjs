import assert from 'node:assert/strict';
import test from 'node:test';
import { createAssistantApp, answerAssistant } from '../server/assistant.ts';
import { freeLimits } from '../server/assistantQuotaPolicy.ts';
import { createQuotaFirestore } from '../server/assistantQuotaFirestore.ts';
import { generateKeyPairSync, sign } from 'node:crypto';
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
  const invalidDraft = await answerAssistant(input, async () => ({ answer: 'Use gentle heat.', generated: unsupported, recipeIds: [] }), signal);
  assert.equal(invalidDraft.generated, undefined);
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

test('five requested dinners keep distinct days and show full, empty and partially scheduled menus', async () => {
  const request = readRequest({ ...idea, language: 'uk', message: "Склади меню вечерь на п'ять днів для двох людей до 1500 грн" });
  const { plan } = await answerAssistant(request, async (prompt) => {
    assert.equal(prompt.intent, 'plan');
    return { answer: 'Параметри плану.', recipeIds: [], plan: { days: 2, servings: 4, budget: 2500 } };
  }, signal);
  assert.deepEqual([plan.days, plan.meals, plan.servings, plan.budget], [5, ['dinner'], 2, 1500]);

  const planner = { menuWeek: '2026-12-07', recipeRestrictions: emptyRestrictions, selectedDays: ['sat'],
    selectedMeals: ['lunch'], plannedServings: 4, diners: { adults: 4, children: 0 }, weeklyBudget: 2500,
    excludedRecipeIds: [], recipeSubstitutions: {}, selectedVibes: [],
    menuPreferences: { mode: 'balanced', useLeftovers: false, maxMinutes: 0, maxDifficulty: 'hard' } };
  const cart = { selectedStore: SUPERMARKETS[0], planningPantryStock: {}, budgetBasket: { entries: {}, customCount: 0 }, preparedMenuBatches: new Map() };
  const profile = { food: { maxMinutes: null, maxDifficulty: null } };
  const view = (menuEntries) => buildAssistantMenu(plan, emptyRestrictions, { ...planner, menuEntries },
    cart, profile, { evaluate: () => null });
  const empty = view([]);
  const days = ['mon', 'tue', 'wed', 'thu', 'fri'];
  assert.deepEqual(empty.mealsPreview.map(({ day }) => day), days);
  assert.equal(empty.coverage.filled, 5);
  assert.ok(empty.quote.amountUah <= plan.budget && empty.quote.unresolved === 0);
  assert.ok(empty.mealsPreview.every(({ meal, complete }) => meal === 'dinner' && complete));
  assert.ok(empty.added.every(({ servings }) => servings === 2));
  const before = empty.draft.filter(({ day }) => day === 'mon' || day === 'tue');
  const partial = view(before);
  assert.equal(partial.coverage.filled, 5);
  assert.deepEqual(partial.draft.slice(0, before.length), before);
  assert.equal(partial.mealsPreview.filter(({ dishes }) => dishes.some(({ isNew }) => isNew)).length, 3);
  assert.deepEqual(partial.mealsPreview.flatMap(({ dishes }) => dishes.filter(({ isNew }) => isNew).map(({ entry }) => entry)), partial.added);

  const full = view(empty.draft);
  assert.equal(full.coverage.filled, 5);
  assert.deepEqual(full.draft, empty.draft);
  assert.deepEqual(full.added, []);
  const side = [...assistantCatalog.values()].find((recipe) => recipe.dishType === 'side' && recipe.meals.includes('dinner'));
  const sideOnly = { day: 'mon', meal: 'dinner', id: 'existing-side', recipeId: side.id, servings: 2, source: 'manual' };
  const occupied = view([sideOnly]);
  assert.deepEqual(occupied.draft[0], sideOnly);
  assert.equal(occupied.mealsPreview[0].complete, false);
  assert.equal(occupied.coverage.counts.replace, 1);
  assert.equal(occupied.coverage.filled, 4);
  assert.ok(occupied.added.every(({ day }) => day !== 'mon'));
});

/** Every assistant error carries the request id from X-Request-Id, so the user can quote it; nothing else is added. */
async function errorBody(response) {
  const body = await response.json();
  const header = response.headers.get('x-request-id');
  assert.match(header ?? '', /^[0-9a-f]{12}$/);
  assert.deepEqual(Object.keys(body).sort(), ['error', 'requestId']);
  assert.equal(body.requestId, header);
  return { error: body.error };
}

test('endpoint checks authorization, hides sensitive text and handles malformed replies, quota and oversized requests', async () => {
  let remaining = 3;
  const quota = {
    acquire: () => remaining-- > 0 ? { expiresAt: Date.now() + 65_000, release() {} } : { error: 'quota' },
    close() {},
  };
  const knownToken = 'fixture-valid-firebase-token';
  let modelRequests = 0;
  const { app } = createAssistantApp({ ASSISTANT_ENABLED: '1', ASSISTANT_RUN_DIAGNOSTICS: '0' }, {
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
    assert.deepEqual(await errorBody(await post({ ...idea, message: 'invalid' }, knownToken)), { error: 'response' });
    assert.deepEqual(await errorBody(await post({ ...idea, message: 'provider quota' }, knownToken)), { error: 'provider-quota' });
    assert.deepEqual(await errorBody(await post(idea, knownToken)), { error: 'quota' });
    assert.equal(modelRequests, 3);
  } finally { await new Promise((resolve) => server.close(resolve)); quota.close(); }
});

test('disabled assistant needs no key and emulator auth cannot be enabled in production', async () => {
  const app = createAssistantApp({});
  assert.equal(typeof app.app, 'function');
  assert.equal((await app.diagnostics).ready, false);
  assert.equal(createFirebaseVerifier({ NODE_ENV: 'production', ASSISTANT_AUTH_EMULATOR: '1',
    ASSISTANT_AUTH_PROJECT_ID: 'demo-smakota', ASSISTANT_AUTH_API_KEY: 'test' }), undefined);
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
    { env: { ASSISTANT_RUN_DIAGNOSTICS: '0' }, dependencies: { verify, generate, quota: broken }, error: 'disabled' },
    { env: { ASSISTANT_ENABLED: '1', ASSISTANT_RUN_DIAGNOSTICS: '1' }, dependencies: { verify, generate, quota: broken }, error: 'disabled' },
    { env: { ASSISTANT_ENABLED: '1' }, dependencies: { verify, generate, quota: broken }, error: 'disabled' },
    { env: { ASSISTANT_ENABLED: '1', ASSISTANT_QUOTA_BACKEND: 'sqlite', ASSISTANT_QUOTA_DB: '/tmp/not-a-fallback.sqlite',
      ASSISTANT_RUN_DIAGNOSTICS: '0' }, dependencies: { verify, generate, quota: broken }, error: 'disabled' },
    { env: { ASSISTANT_ENABLED: '1', ASSISTANT_RUN_DIAGNOSTICS: '0', ASSISTANT_USER_DAILY: '0' },
      dependencies: { verify, generate, quota: broken }, error: 'disabled' },
    // A failing quota store and a lease too short for the model deadline are named as quota service problems.
    { env: { ASSISTANT_ENABLED: '1', ASSISTANT_RUN_DIAGNOSTICS: '0' }, dependencies: { verify, generate, quota: broken }, error: 'quota-service' },
    { env: { ASSISTANT_ENABLED: '1', ASSISTANT_RUN_DIAGNOSTICS: '0' }, dependencies: { verify, generate,
      quota: { acquire: () => ({ expiresAt: Date.now() + 500, release() {} }), close() {} } }, error: 'quota-service' },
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
      assert.deepEqual(await errorBody(response), { error: item.error });
    } finally { await new Promise((resolve) => server.close(resolve)); close(); }
  }
  assert.equal(generated, 0);
});

const productionConfig = {
  NODE_ENV: 'production',
  ASSISTANT_AUTH_PROJECT_ID: 'smakota2026-9ab79',
  VITE_FIREBASE_API_KEY: 'AIza' + 'a'.repeat(35),
  ASSISTANT_QUOTA_PROJECT_ID: 'smakota-ai-quota',
  ASSISTANT_QUOTA_BACKEND: 'firestore',
  GEMINI_API_KEY: 'secret-present-only-in-test',
};

test('only authentic, unexpired ID tokens for the main Firebase project can reach account lookup', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const now = 1_800_000_000;
  const claims = { iss: 'https://securetoken.google.com/smakota2026-9ab79', aud: 'smakota2026-9ab79', sub: 'verified',
    iat: now - 10, auth_time: now - 60, exp: now + 60 };
  const encoded = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const ticket = (patch = {}, header = { alg: 'RS256', kid: 'trusted' }) => {
    const compact = encoded(header) + '.' + encoded({ ...claims, ...patch });
    return compact + '.' + sign('RSA-SHA256', Buffer.from(compact), privateKey).toString('base64url');
  };
  let certReads = 0, projectReads = 0, lookups = 0, disabled = false;
  let projectNumber = '000000000000';
  const verifier = createFirebaseVerifier(productionConfig, async (url, options) => {
    if (new URL(url).hostname === 'www.googleapis.com') {
      certReads++;
      assert.match(url, /securetoken@system\.gserviceaccount\.com$/);
      return Response.json({ trusted: publicKey.export({ type: 'spki', format: 'pem' }) },
        { headers: { 'cache-control': 'public, max-age=180' } });
    }
    assert.equal(new URL(url).hostname, 'identitytoolkit.googleapis.com');
    if (new URL(url).pathname === '/v1/projects') {
      assert.equal(options.headers['x-goog-api-key'], productionConfig.VITE_FIREBASE_API_KEY);
      assert.equal(options.body, undefined);
      projectReads++;
      return Response.json({ projectId: projectNumber });
    }
    lookups++;
    return Response.json({ users: [{ localId: 'verified', disabled, emailVerified: true }] });
  }, () => now * 1000);
  assert.ok(verifier);
  await assert.rejects(verifier(ticket()), { code: 'CONFIG_INVALID' });
  assert.equal(lookups, 0);
  projectNumber = '457979148570';
  assert.equal(await verifier(ticket()), 'verified');
  assert.equal(await verifier(ticket({ aud: 'smakota-ai-quota', iss: 'https://securetoken.google.com/smakota-ai-quota' })), null);
  assert.equal(await verifier(ticket({ iss: 'https://securetoken.google.com/unrelated-app' })), null);
  assert.equal(await verifier(ticket({ exp: now })), null);
  assert.equal(await verifier(ticket({ iat: now + 1 })), null);
  assert.equal(await verifier(ticket({ auth_time: now })), null);
  assert.equal(await verifier(ticket({ sub: '' })), null);
  assert.equal(await verifier(ticket({}, { alg: 'none' }).replace(/[^.]+$/, '')), null);
  const parts = ticket().split('.');
  parts[2] = Buffer.alloc(256, 23).toString('base64url');
  assert.equal(await verifier(parts.join('.')), null);
  assert.equal(await verifier(ticket({}, { alg: 'RS256', kid: 'unknown' })), null);
  assert.equal(certReads, 1);
  assert.equal(projectReads, 2);
  assert.equal(lookups, 1);
  disabled = true;
  assert.equal(await verifier(ticket()), null);
});

test('project configuration rejects mismatched web config, swapped projects and credential files', () => {
  assert.equal(createFirebaseVerifier({ ...productionConfig, VITE_FIREBASE_PROJECT_ID: 'smakota-ai-quota' }), undefined);
  assert.equal(createQuotaFirestore({ ...productionConfig, ASSISTANT_QUOTA_PROJECT_ID: '' }), undefined);
  assert.equal(createQuotaFirestore({ ...productionConfig, ASSISTANT_QUOTA_PROJECT_ID: 'smakota2026-9ab79' }), undefined);
  assert.equal(createQuotaFirestore({ ...productionConfig, ASSISTANT_AUTH_PROJECT_ID: 'smakota-ai-quota' }), undefined);
  assert.equal(createQuotaFirestore({ ...productionConfig, ASSISTANT_QUOTA_BACKEND: 'sqlite' }), undefined);
  assert.equal(createQuotaFirestore({ ...productionConfig, GOOGLE_APPLICATION_CREDENTIALS: '/not-used/credential.json' }), undefined);
});
