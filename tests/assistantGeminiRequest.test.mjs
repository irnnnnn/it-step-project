// The real HTTP request the cooking assistant sends to Gemini, captured at fetch level: the official SDK builds it and
// only the network answer is simulated. These tests do NOT call the real Gemini API (no API key in CI); they check the
// request body, the stage diagnostics and how every provider failure reaches the user.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createAssistantApp } from '../server/assistant.ts';
import { assistantPlanSchemaForTests, assistantSchemaForTests } from '../server/assistantModel.ts';
import { readReply } from '../src/lib/assistant/contract.ts';

const key = 'AIza' + 'K'.repeat(35);
const token = 'fixture-valid-firebase-token-assistant';
const uid = 'private-uid-assistant-recovery';
const geminiHost = 'https://generativelanguage.googleapis.com/';
const planMessage = "Склади вечері на п'ять днів для двох людей до 1500 грн";
const ideasMessage = 'Запропонуй три різні рецепти з картоплі';
const context = {
  restrictions: { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' },
  pantry: [{ ingredient: 'potato', quantity: 2, unit: 'kg', expiresOn: null }, { ingredient: 'onion', quantity: 1, unit: 'kg', expiresOn: null }],
  adults: 2, children: 0, servings: 2, budget: 1500, goals: {}, menu: [], liked: [], favorites: [],
};
const ok = (data, finishReason = 'STOP') => new Response(JSON.stringify({
  candidates: [{ content: { parts: [{ text: typeof data === 'string' ? data : JSON.stringify(data) }], role: 'model' }, finishReason }],
  usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 120, thoughtsTokenCount: 0 },
}), { status: 200, headers: { 'content-type': 'application/json' } });
// The provider message includes a key and an email, which must never reach the logs.
const failure = (status, word, message = `Request failed key=${key} owner@example.com`) =>
  new Response(JSON.stringify({ error: { code: status, status: word, message } }), { status, headers: { 'content-type': 'application/json' } });
const planAnswer = { answer: 'Готово.', plan: { days: 5, meals: ['dinner'], servings: 2, budget: 1500 } };
const ideasAnswer = { answer: 'Ось ідеї.', recipeIds: [] };

/** Runs the assistant route with the real Gemini model wrapper; `gemini` answers each captured request in turn. */
async function route(gemini, run, overrides = {}) {
  const realFetch = globalThis.fetch;
  const calls = [];
  const stages = [];
  const events = [];
  let acquired = 0;
  globalThis.fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith(geminiHost)) return realFetch(input, init);
    const request = { url, headers: Object.fromEntries(new Headers(init?.headers).entries()), body: JSON.parse(init.body), signal: init?.signal };
    calls.push(request);
    return gemini(request, calls.length);
  };
  const { app } = createAssistantApp({ ASSISTANT_ENABLED: '1', ASSISTANT_RUN_DIAGNOSTICS: '0', GEMINI_API_KEY: key }, {
    verify: async (value) => value === token ? uid : null,
    quota: { acquire: () => { acquired++; return { expiresAt: Date.now() + 65_000, release() {} }; }, close() {} },
    log: (event) => events.push(event), logStage: (event) => stages.push(event), ...overrides,
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const post = (message, intent, extra = {}) => realFetch('http://127.0.0.1:' + server.address().port + '/api/assistant', { method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ message, intent, language: 'uk', history: [], candidates: [], ...extra }) });
  try { await run({ post, calls, stages, events, acquired: () => acquired }); } finally {
    globalThis.fetch = realFetch;
    await new Promise((resolve) => server.close(resolve));
  }
  const logged = JSON.stringify([stages, events]);
  for (const secret of [key, token, uid, 'owner@example.com', planMessage, ideasMessage]) {
    assert.ok(!logged.includes(secret), 'logs never contain keys, tokens, user ids, emails or the user\'s text');
  }
  return { calls, stages, events };
}

function keywords(schema, found = new Set()) {
  if (Array.isArray(schema)) schema.forEach((item) => keywords(item, found));
  else if (schema && typeof schema === 'object') {
    for (const [name, value] of Object.entries(schema)) {
      found.add(name);
      if (name === 'properties') Object.values(value).forEach((item) => keywords(item, found));
      else if (name !== 'enum' && name !== 'required') keywords(value, found);
    }
  }
  return found;
}
// The keywords the official API description (discovery revision 20261214) lists as supported for responseJsonSchema.
const supported = new Set(['$id', '$defs', '$ref', '$anchor', 'type', 'format', 'title', 'description', 'enum', 'items', 'prefixItems',
  'minItems', 'maxItems', 'minimum', 'maximum', 'anyOf', 'oneOf', 'properties', 'additionalProperties', 'required', 'propertyOrdering']);

test('1. a five-day dinner plan sends a compact schema request with the plan parameters and logs every stage', async () => {
  await route(() => ok(planAnswer), async ({ post, calls, stages, acquired }) => {
    const response = await post(planMessage, 'plan', { context });
    assert.equal(response.status, 200);
    const requestId = response.headers.get('x-request-id');
    assert.match(requestId, /^[0-9a-f]{12}$/);
    const reply = readReply(await response.json());
    assert.deepEqual(reply.plan, { days: 5, meals: ['dinner'], servings: 2, budget: 1500, adults: undefined, children: undefined, maxMinutes: undefined });
    assert.equal(calls.length, 1);
    assert.equal(acquired(), 1);
    const [{ url, headers, body }] = calls;
    assert.equal(url, geminiHost + 'v1beta/models/gemini-3.1-flash-lite:generateContent');
    assert.equal(headers['x-goog-api-key'], key);
    assert.ok(!url.includes(key), 'the key travels in a header, not in the URL');
    const config = body.generationConfig;
    assert.equal(config.responseMimeType, 'application/json');
    assert.deepEqual(Object.keys(config.responseJsonSchema.properties).sort(), ['answer', 'plan', 'restrictions']);
    assert.deepEqual(config.responseJsonSchema, assistantPlanSchemaForTests);
    assert.equal(config.maxOutputTokens, 700);
    assert.deepEqual(config.thinkingConfig, { thinkingLevel: 'MINIMAL' });
    assert.equal(body.contents.length, 1);
    assert.equal(body.contents[0].role, 'user');
    assert.ok(body.systemInstruction.parts[0].text.includes('Smakota'));
    const prompt = JSON.parse(body.contents[0].parts[0].text);
    assert.equal(prompt.intent, 'plan');
    assert.deepEqual(prompt.planParameters, { days: 5, meals: ['dinner'], servings: 2, budget: 1500 });
    assert.equal(prompt.settings.pantry, undefined, 'planning does not send the pantry it never uses');
    assert.deepEqual(prompt.candidates, []);
    assert.deepEqual(prompt.draftIngredients, []);
    assert.ok(Buffer.byteLength(body.contents[0].parts[0].text) < 6000, 'the plan prompt stays small');
    assert.ok(!JSON.stringify(body).includes(uid) && !JSON.stringify(body).includes(token));
    assert.deepEqual(stages.map(({ stage, status }) => `${stage}:${status}`),
      ['input:ok', 'auth:ok', 'quota:ok', 'context:ok', 'catalog:ok', 'model:ok', 'response:ok', 'validation:ok', 'result:ok']);
    assert.ok(stages.every((event) => event.requestId === requestId && event.event === 'assistant_stage' && event.durationMs >= 0));
    const model = stages.find(({ stage }) => stage === 'model');
    assert.equal(model.model, 'gemini-3.1-flash-lite');
    assert.equal(model.intent, 'plan');
    assert.equal(model.schema, 'plan');
    assert.equal(model.attempt, 'schema');
    assert.equal(model.finishReason, 'STOP');
    assert.ok(model.requestBytes > 0 && model.responseBytes > 0 && model.outputTokens === 120);
    const catalog = stages.find(({ stage }) => stage === 'catalog');
    assert.equal(typeof catalog.recipes, 'number');
  });
});

test('2-3. recipe ideas from pantry products use the full schema; both schemas use only supported keywords', async () => {
  for (const schema of [assistantSchemaForTests, assistantPlanSchemaForTests]) {
    assert.deepEqual([...keywords(schema)].filter((name) => !supported.has(name)), []);
  }
  await route(() => ok(ideasAnswer), async ({ post, calls }) => {
    const response = await post(ideasMessage, 'ideas', { context });
    assert.equal(response.status, 200);
    const config = calls[0].body.generationConfig;
    assert.deepEqual(config.responseJsonSchema, assistantSchemaForTests);
    assert.equal(config.maxOutputTokens, 2300);
    const prompt = JSON.parse(calls[0].body.contents[0].parts[0].text);
    assert.equal(prompt.desired, 3, 'three distinct recipes are requested');
    assert.ok(prompt.settings.pantry.some(({ id }) => id === 'potato'), 'ideas still use the pantry');
    assert.ok(prompt.candidates.length > 0 && prompt.candidates.length <= 8, 'only a short, relevant catalog shortlist is sent');
  });
});

test('5. without personal context nothing personal is sent', async () => {
  await route(() => ok(ideasAnswer), async ({ post, calls, stages }) => {
    assert.equal((await post(ideasMessage, 'ideas')).status, 200);
    const prompt = JSON.parse(calls[0].body.contents[0].parts[0].text);
    assert.deepEqual(Object.keys(prompt.settings), ['restrictions']);
    assert.equal(stages.find(({ stage }) => stage === 'context').personalized, false);
  });
});

test('8. a 400 INVALID_ARGUMENT gets exactly one plain JSON request; a second 400 is reported, never retried again', async () => {
  await route((_request, call) => call === 1 ? failure(400, 'INVALID_ARGUMENT', `Invalid JSON payload: response_json_schema too complex key=${key}`)
    : ok(ideasAnswer), async ({ post, calls, stages, acquired }) => {
    const response = await post(ideasMessage, 'ideas');
    assert.equal(response.status, 200);
    assert.equal(calls.length, 2);
    assert.equal(acquired(), 1, 'the fallback uses the same quota reservation');
    const retry = calls[1].body.generationConfig;
    assert.equal(retry.responseJsonSchema, undefined);
    assert.equal(retry.thinkingConfig, undefined);
    assert.equal(retry.responseMimeType, 'application/json');
    assert.ok(calls[1].body.systemInstruction.parts[0].text.includes('Return one JSON object'));
    const rejected = stages.find(({ stage, status }) => stage === 'model' && status === 'error');
    assert.equal(rejected.code, 'gemini_rejected_request');
    assert.equal(rejected.upstreamStatus, 400);
    assert.equal(rejected.upstreamReason, 'INVALID_ARGUMENT');
    assert.equal(rejected.fallback, true);
    assert.match(rejected.upstreamMessage, /response_json_schema too complex/);
    assert.equal(stages.find(({ stage, status }) => stage === 'model' && status === 'ok').attempt, 'plain-json');
  });
  await route(() => failure(400, 'INVALID_ARGUMENT'), async ({ post, calls }) => {
    const response = await post(ideasMessage, 'ideas');
    assert.equal(response.status, 502);
    const body = await response.json();
    assert.equal(body.error, 'model');
    assert.equal(body.requestId, response.headers.get('x-request-id'));
    assert.equal(calls.length, 2);
  });
});

test('8. 429, 500 and 503 from Gemini each reach the user as their own error after a single call', async () => {
  const cases = [[429, 'RESOURCE_EXHAUSTED', 429, 'provider-quota', 'gemini_quota'],
    [500, 'INTERNAL', 503, 'provider-unavailable', 'gemini_unavailable'],
    [503, 'UNAVAILABLE', 503, 'provider-unavailable', 'gemini_unavailable'],
    [403, 'PERMISSION_DENIED', 503, 'config', 'gemini_access_denied'],
    [404, 'NOT_FOUND', 502, 'model', 'gemini_model_not_found']];
  for (const [status, word, httpStatus, error, code] of cases) {
    await route(() => failure(status, word), async ({ post, calls, stages, events }) => {
      const response = await post(ideasMessage, 'ideas');
      assert.equal(response.status, httpStatus, String(status));
      assert.equal((await response.json()).error, error);
      assert.equal(calls.length, 1, 'no automatic retry for ' + status);
      const failed = stages.find(({ status: state }) => state === 'error');
      assert.deepEqual([failed.stage, failed.code, failed.upstreamStatus, failed.upstreamReason], ['model', code, status, word]);
      assert.equal(events.at(-1).code, code);
      assert.equal(events.at(-1).upstreamStatus, status);
    });
  }
});

test('8. when Gemini fails for a plan request, the plan parameters read locally are returned with a clear note', async () => {
  await route(() => failure(503, 'UNAVAILABLE'), async ({ post, calls, stages, events }) => {
    const response = await post(planMessage, 'plan', { context });
    assert.equal(response.status, 200);
    const reply = readReply(await response.json());
    assert.equal(reply.plan.days, 5);
    assert.deepEqual(reply.plan.meals, ['dinner']);
    assert.equal(reply.plan.servings, 2);
    assert.equal(reply.plan.budget, 1500);
    assert.match(reply.answer, /не відповів/);
    assert.equal(calls.length, 1);
    assert.deepEqual(stages.filter(({ status }) => status === 'error').map(({ stage, code, upstreamStatus }) => [stage, code, upstreamStatus]),
      [['model', 'gemini_unavailable', 503]]);
    assert.equal(stages.find(({ stage }) => stage === 'validation').code, 'local_plan_fallback');
    assert.deepEqual(events.map(({ outcome }) => outcome), ['local_plan_fallback']);
  });
});

test('9. a timeout names the model stage; a plan still gets its local parameters', async () => {
  const hang = (request) => new Promise((_, reject) => request.signal?.addEventListener('abort', () => reject(request.signal.reason)));
  await route(hang, async ({ post, stages }) => {
    const response = await post(ideasMessage, 'ideas');
    assert.equal(response.status, 504);
    assert.equal((await response.json()).error, 'timeout');
    const failed = stages.find(({ status }) => status === 'error');
    assert.deepEqual([failed.stage, failed.code, failed.timeout], ['model', 'gemini_timeout', true]);
  }, { assistantTimeoutMs: 300 });
  await route(hang, async ({ post }) => {
    const response = await post(planMessage, 'plan');
    assert.equal(response.status, 200);
    assert.equal(readReply(await response.json()).plan.days, 5);
  }, { assistantTimeoutMs: 300 });
});

test('9. broken or truncated JSON is a response failure, not a provider failure', async () => {
  for (const [answer, finish, code] of [['{"answer": "Обірвано', 'STOP', 'response_invalid_json'],
    [JSON.stringify(ideasAnswer), 'MAX_TOKENS', 'response_truncated']]) {
    await route(() => ok(answer, finish), async ({ post, stages }) => {
      const response = await post(ideasMessage, 'ideas');
      assert.equal(response.status, 502);
      assert.equal((await response.json()).error, 'response');
      const failed = stages.find(({ status }) => status === 'error');
      assert.deepEqual([failed.stage, failed.code], ['response', code]);
      assert.equal(stages.find(({ stage }) => stage === 'model').status, 'ok', 'Gemini itself answered');
    });
  }
  // A well-formed reply with an invalid required field is a validation failure.
  await route(() => ok({ answer: '', recipeIds: [] }), async ({ post, stages }) => {
    assert.equal((await post(ideasMessage, 'ideas')).status, 502);
    assert.deepEqual(stages.filter(({ status }) => status === 'error').map(({ stage, code }) => [stage, code]), [['validation', 'response_schema']]);
  });
});

test('10. requests without a valid token, or over the quota, never reach Gemini and carry a request id', async () => {
  await route(() => ok(ideasAnswer), async ({ calls }) => {
    const { app } = createAssistantApp({ ASSISTANT_ENABLED: '1', ASSISTANT_RUN_DIAGNOSTICS: '0', GEMINI_API_KEY: key }, {
      verify: async () => null, quota: { acquire: () => ({ error: 'quota' }), close() {} }, log: () => {}, logStage: () => {},
    });
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    try {
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/assistant', { method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer some-other-users-token-value' },
        body: JSON.stringify({ message: ideasMessage, intent: 'ideas', language: 'uk' }) });
      assert.equal(response.status, 401);
      const body = await response.json();
      assert.deepEqual(Object.keys(body).sort(), ['error', 'requestId']);
    } finally { await new Promise((resolve) => server.close(resolve)); }
    assert.equal(calls.length, 0);
  });
  await route(() => ok(ideasAnswer), async ({ post, calls, stages }) => {
    assert.equal((await post(ideasMessage, 'ideas')).status, 429);
    assert.equal(calls.length, 0);
    assert.equal(stages.find(({ status }) => status === 'error').code, 'quota_daily');
  }, { quota: { acquire: () => ({ error: 'quota' }), close() {} } });
});

test('10. a quota store that does not answer fails within the quota deadline instead of eating the model budget', async () => {
  await route(() => ok(ideasAnswer), async ({ post, calls, stages }) => {
    const started = performance.now();
    const response = await post(ideasMessage, 'ideas');
    assert.ok(performance.now() - started < 4500);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, 'quota-service');
    assert.equal(calls.length, 0);
    assert.deepEqual(stages.filter(({ status }) => status === 'error').map(({ stage, code }) => [stage, code]), [['quota', 'quota_timeout']]);
  }, { quota: { acquire: () => new Promise(() => {}), close() {} } });
});
