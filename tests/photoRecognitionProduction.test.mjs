// Stage 21.3: regression tests for the production photo recognition chain. Gemini itself is replaced by fixtures
// that throw the same error objects as @google/genai; no real model call is made here.
import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { ApiError } from '@google/genai';
import { createAssistantApp } from '../server/assistant.ts';
import { createRestFirestore } from '../server/firestoreRest.ts';
import { classifyRecognitionFailure, providerDetails } from '../server/pantryPhotoDiagnostics.ts';
import { photoMaxOutputTokens, photoSchema } from '../server/pantryPhotoModel.ts';
import { assistantSchemaForTests } from '../server/assistantModel.ts';
import { MAX_NAME_LENGTH, MAX_RECOGNIZED_ITEMS, readPhotoRecognition } from '../src/lib/pantryPhotos/contract.ts';
import { errorForStatus, requestRecognition } from '../src/lib/pantryPhotos/client.ts';
import { buildPhotoRows, suggestedStock } from '../src/lib/pantryPhotos/review.ts';

function jpeg(width, height) {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0, 0, 1, 0, 1, 0, 0]);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, Buffer.from([0xff, 0xd9])]);
}
const photo = { type: 'image/jpeg', data: jpeg(1200, 900).toString('base64') };
const token = 'fixture-valid-firebase-token';
const uid = 'private-user-id-21-3';
let sequence = 0;
const newId = () => `4a1c2a5e-8d2b-4b6e-9a3c-${String(++sequence).padStart(12, '0')}`;
const item = (overrides = {}) => ({
  name: 'Молоко Галичина 2,5 %', genericName: 'молоко', genericNameEn: 'milk', category: 'dairy', count: 1,
  packageAmount: { value: 900, unit: 'ml' }, opened: false, quantityBasis: 'label', expiryOnLabel: null, certainty: 'clear',
  alternatives: [], photos: [0], ...overrides,
});
/** The exact error object @google/genai throws for a non-OK HTTP answer. */
// A provider message with secrets mixed in: the readable reason is logged, the secrets are not.
const leakyKey = 'AIza' + 'S'.repeat(35);
const leakyData = 'QUJD'.repeat(30);
const providerText = `Request contains an invalid argument. key=${leakyKey} data=${leakyData} owner@example.com`;
const apiError = (status, word, message = providerText) =>
  new ApiError({ status, message: JSON.stringify({ error: { code: status, message, status: word } }) });

// Keywords the Gemini API documents as supported in responseJsonSchema (@google/genai GenerationConfig docs).
const supported = new Set(['$id', '$defs', '$ref', '$anchor', 'type', 'format', 'title', 'description', 'enum', 'items', 'prefixItems',
  'minItems', 'maxItems', 'minimum', 'maximum', 'anyOf', 'oneOf', 'properties', 'additionalProperties', 'required', 'propertyOrdering']);
function keywords(schema, found = new Set()) {
  if (Array.isArray(schema)) { for (const part of schema) keywords(part, found); return found; }
  if (!schema || typeof schema !== 'object') return found;
  for (const [key, value] of Object.entries(schema)) {
    found.add(key);
    if (key === 'properties') for (const child of Object.values(value)) keywords(child, found);
    else if (key !== 'enum' && key !== 'required' && typeof value === 'object') keywords(value, found);
  }
  return found;
}

test('root cause: the photo schema sends only JSON Schema keywords that Gemini supports', () => {
  const used = keywords(photoSchema);
  const unsupported = [...used].filter((key) => !supported.has(key));
  assert.deepEqual(unsupported, [], 'maxLength and pattern made the photo request differ from the working assistant request');
  // The assistant's schema, which uses the same key and model, already followed the list.
  assert.deepEqual([...keywords(assistantSchemaForTests)].filter((key) => !supported.has(key)), []);
  assert.ok(photoMaxOutputTokens >= 8192, 'a full fridge (up to 40 products) fits into the answer');
});

test('the limits removed from the schema are still enforced when the answer is checked', () => {
  const long = 'Сир '.repeat(60);
  const data = readPhotoRecognition({ items: [item({ name: long, expiryOnLabel: '31.12.2026' }), item({ expiryOnLabel: '2026-02-30' }),
    item({ expiryOnLabel: '2026-12-31' })], issues: [] }, 1);
  assert.ok(data.items[0].name.length <= MAX_NAME_LENGTH);
  assert.equal(data.items[0].expiryOnLabel, null, 'a date in another format is not trusted');
  assert.equal(data.items[1].expiryOnLabel, null, 'an impossible date is dropped');
  assert.equal(data.items[2].expiryOnLabel, '2026-12-31');
  const many = readPhotoRecognition({ items: Array.from({ length: 60 }, (_, index) => item({ name: 'Продукт ' + index })), issues: [] }, 1);
  assert.equal(many.items.length, MAX_RECOGNIZED_ITEMS);
});

test('Gemini and answer failures are classified into distinct, safe codes', () => {
  const plain = { timedOut: false, disconnected: false };
  const cases = [
    [apiError(400, 'INVALID_ARGUMENT'), 'gemini_rejected_request', 502, 'model'],
    [apiError(404, 'NOT_FOUND'), 'gemini_model_not_found', 502, 'model'],
    [apiError(403, 'PERMISSION_DENIED'), 'gemini_access_denied', 503, 'config'],
    [apiError(400, 'FAILED_PRECONDITION'), 'gemini_access_denied', 503, 'config'],
    [apiError(401, 'UNAUTHENTICATED'), 'gemini_access_denied', 503, 'config'],
    [apiError(429, 'RESOURCE_EXHAUSTED'), 'gemini_quota', 429, 'provider-quota'],
    [apiError(500, 'INTERNAL'), 'gemini_unavailable', 503, 'provider-unavailable'],
    [apiError(503, 'UNAVAILABLE'), 'gemini_unavailable', 503, 'provider-unavailable'],
    [apiError(504, 'DEADLINE_EXCEEDED'), 'gemini_timeout', 504, 'timeout'],
    [new TypeError('fetch failed'), 'gemini_network', 503, 'provider-unavailable'],
    [new SyntaxError('Unexpected end of JSON input'), 'response_invalid_json', 502, 'response'],
    [new Error('max-tokens'), 'response_truncated', 502, 'response'],
    [new Error('invalid'), 'response_schema', 502, 'response'],
    [new Error('provider-blocked'), 'gemini_blocked', 422, 'blocked'],
    [new Error('something else'), 'gemini_error', 503, 'unavailable'],
  ];
  for (const [error, code, httpStatus, clientError] of cases) {
    const result = classifyRecognitionFailure(error, plain);
    assert.deepEqual([result.code, result.httpStatus, result.error], [code, httpStatus, clientError], code);
    const logged = JSON.stringify(result);
    for (const secret of [leakyKey, leakyData, 'owner@example.com']) assert.ok(!logged.includes(secret));
  }
  assert.equal(classifyRecognitionFailure(new Error('aborted'), { timedOut: true, disconnected: false }).code, 'gemini_timeout');
  assert.equal(classifyRecognitionFailure(new Error('aborted'), { timedOut: false, disconnected: true }).code, 'cancelled');
  assert.deepEqual(providerDetails(apiError(503, 'UNAVAILABLE')), { status: 503, reason: 'UNAVAILABLE',
    message: 'Request contains an invalid argument. key=[key] [data] [email]', fields: undefined });
  assert.equal(providerDetails(apiError(503, 'not a known word')).reason, undefined);
});

async function withRoute(overrides, run, env = {}) {
  const logs = [];
  const stages = [];
  const { app } = createAssistantApp({ ASSISTANT_ENABLED: '1', ASSISTANT_RUN_DIAGNOSTICS: '0', ...env }, {
    verify: async (value) => value === token ? uid : null,
    generate: async () => ({ answer: 'unused', recipeIds: [] }),
    quota: { acquire: () => ({ expiresAt: Date.now() + 65_000, release() {} }), close() {} },
    logPhoto: (event) => logs.push(event), logPhotoStage: (event) => stages.push(event), ...overrides,
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/pantry-photos';
  const post = (id = newId()) => fetch(url, { method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ requestId: id, language: 'uk', mode: 'check', images: [photo] }) });
  try { await run({ post, logs, stages }); } finally { await new Promise((resolve) => server.close(resolve)); }
  const text = JSON.stringify([logs, stages]);
  for (const secret of [uid, token, photo.data.slice(0, 40), leakyKey, leakyData, 'owner@example.com', 'Молоко']) {
    assert.ok(!text.includes(secret), 'logs never contain ' + secret.slice(0, 12));
  }
  return { logs, stages };
}

test('every stage of a successful request is logged with the request id, duration and result of the check', async () => {
  const { stages } = await withRoute({ recognize: async () => ({ items: [item(), item({ name: 'Яйця', genericName: 'яйця', count: 10 })], issues: [] }) },
    async ({ post }) => {
      const response = await post();
      assert.equal(response.status, 200);
      const id = response.headers.get('x-request-id');
      assert.match(id, /^[a-f0-9]{12}$/);
      assert.equal((await response.json()).items.length, 2);
    });
  assert.deepEqual(stages.map(({ stage, status }) => stage + ':' + status), ['input:ok', 'auth:ok', 'quota:ok', 'model:ok', 'validation:ok']);
  assert.equal(new Set(stages.map(({ requestId }) => requestId)).size, 1);
  assert.ok(stages.every(({ durationMs }) => Number.isInteger(durationMs) && durationMs >= 0));
  assert.equal(stages[0].photos, 1);
  assert.ok(stages[0].bytes > 0);
  assert.deepEqual([stages[4].items, stages[4].issues], [2, 0]);
});

test('each failure reaches the browser as its own error word and is logged at the stage that failed', async () => {
  const scenarios = [
    { name: 'auth service down', overrides: { verify: async () => { throw new Error('auth-service'); } },
      expect: [503, 'auth-service'], stage: ['auth', 'auth_service_unavailable'] },
    { name: 'quota store not opened', overrides: { quota: undefined }, env: { ASSISTANT_QUOTA_BACKEND: 'firestore' },
      expect: [503, 'config'], stage: ['quota', 'quota_backend_missing'], skipQuota: true },
    { name: 'quota store error', overrides: { quota: { acquire: () => { throw Object.assign(new Error('x'), { status: 403 }); }, close() {} } },
      expect: [503, 'quota-service'], stage: ['quota', 'quota_backend_error'], upstreamStatus: 403 },
    { name: 'daily limit', overrides: { quota: { acquire: () => ({ error: 'quota' }), close() {} } }, expect: [429, 'quota'], stage: ['quota', 'quota_daily'] },
    { name: 'another request running', overrides: { quota: { acquire: () => ({ error: 'rate' }), close() {} } }, expect: [429, 'rate'], stage: ['quota', 'quota_rate'] },
    { name: 'model id not found', overrides: { recognize: async () => { throw apiError(404, 'NOT_FOUND'); } },
      expect: [502, 'model'], stage: ['model', 'gemini_model_not_found'], upstreamStatus: 404 },
    { name: 'model rejects request', overrides: { recognize: async () => { throw apiError(400, 'INVALID_ARGUMENT'); } },
      expect: [502, 'model'], stage: ['model', 'gemini_rejected_request'], upstreamStatus: 400 },
    { name: 'wrong key', overrides: { recognize: async () => { throw apiError(403, 'PERMISSION_DENIED'); } },
      expect: [503, 'config'], stage: ['model', 'gemini_access_denied'], upstreamStatus: 403 },
    { name: 'gemini quota', overrides: { recognize: async () => { throw apiError(429, 'RESOURCE_EXHAUSTED'); } },
      expect: [429, 'provider-quota'], stage: ['model', 'gemini_quota'], upstreamStatus: 429 },
    { name: 'gemini overloaded', overrides: { recognize: async () => { throw apiError(503, 'UNAVAILABLE'); } },
      expect: [503, 'provider-unavailable'], stage: ['model', 'gemini_unavailable'], upstreamStatus: 503 },
    { name: 'gemini unreachable', overrides: { recognize: async () => { throw new TypeError('fetch failed'); } },
      expect: [503, 'provider-unavailable'], stage: ['model', 'gemini_network'] },
    { name: 'invalid json', overrides: { recognize: async () => JSON.parse('{"items": [') },
      expect: [502, 'response'], stage: ['validation', 'response_invalid_json'] },
    { name: 'wrong shape', overrides: { recognize: async () => ({ products: [] }) }, expect: [502, 'response'], stage: ['validation', 'response_schema'] },
    { name: 'answer cut off', overrides: { recognize: async () => { throw new Error('max-tokens'); } },
      expect: [502, 'response'], stage: ['validation', 'response_truncated'] },
    { name: 'timeout', overrides: { photoTimeoutMs: 150, recognize: (_input, signal) => new Promise((_, reject) =>
      signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })) },
    expect: [504, 'timeout'], stage: ['model', 'gemini_timeout'], timeout: true },
  ];
  for (const scenario of scenarios) {
    const overrides = { ...scenario.overrides };
    let quotaOverride = {};
    if (scenario.skipQuota) {
      // No quota override and no ADC identity: the Firestore quota store cannot be opened.
      delete overrides.quota;
      quotaOverride = { quota: undefined };
    }
    const { stages, logs } = await withRoute({ recognize: async () => ({ items: [item()], issues: [] }), ...overrides, ...quotaOverride },
      async ({ post }) => {
        const response = await post();
        assert.deepEqual([response.status, (await response.json()).error], scenario.expect, scenario.name);
        assert.match(response.headers.get('x-request-id'), /^[a-f0-9]{12}$/);
      }, { ...scenario.env, ...(scenario.skipQuota ? { GOOGLE_APPLICATION_CREDENTIALS: '/nonexistent' } : {}) });
    const failed = stages.at(-1);
    assert.deepEqual([failed.stage, failed.status, failed.code], [scenario.stage[0], 'error', scenario.stage[1]], scenario.name);
    assert.equal(failed.upstreamStatus, scenario.upstreamStatus, scenario.name);
    assert.equal(failed.timeout, scenario.timeout, scenario.name);
    assert.equal(logs.at(-1).code, scenario.stage[1]);
    assert.ok(['ERROR', 'WARNING'].includes(failed.severity));
  }
});

test('a quota check slower than its deadline does not leave a counted lease behind', async () => {
  let released = 0;
  let finish;
  const late = new Promise((resolve) => { finish = resolve; });
  await withRoute({
    quota: { acquire: () => late, close() {} },
    recognize: async () => { throw new Error('the model must not be called'); },
  }, async ({ post }) => {
    const response = await post();
    assert.deepEqual([response.status, (await response.json()).error], [503, 'quota-service']);
    finish({ expiresAt: Date.now() + 65_000, release() { released++; } });
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  assert.equal(released, 1, 'the late reservation is released at once');
});

test('repeated requests: a retry after a failure calls the model again, a retry after success is replayed', async () => {
  let calls = 0;
  await withRoute({
    recognize: async () => {
      calls++;
      if (calls === 1) throw apiError(503, 'UNAVAILABLE');
      return { items: [item()], issues: [] };
    },
  }, async ({ post, logs }) => {
    const id = newId();
    assert.equal((await post(id)).status, 503);
    const second = await post(id);
    assert.equal(second.status, 200);
    const third = await post(id);
    assert.equal(third.status, 200);
    assert.equal(calls, 2, 'the replay answers the third request');
    assert.deepEqual(logs.map(({ code }) => code), ['gemini_unavailable', 'ok', 'replayed']);
  });
});

test('the browser maps server words, platform error pages and broken connections to distinct errors', async () => {
  assert.deepEqual([401, 403, 404, 413, 429, 500, 502, 503, 504, 400].map(errorForStatus),
    ['auth', 'auth', 'disabled', 'size', 'provider-quota', 'server', 'server', 'server', 'timeout', 'unavailable']);
  const realFetch = globalThis.fetch;
  const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  const answer = (status, body, headers = {}) => async () => new Response(body, { status, headers });
  const call = () => requestRecognition({ token, requestId: newId(), language: 'uk', mode: 'check', images: [photo],
    signal: new AbortController().signal });
  try {
    globalThis.fetch = answer(503, JSON.stringify({ error: 'provider-unavailable' }), { 'content-type': 'application/json', 'x-request-id': '0123456789ab' });
    assert.deepEqual(await call(), { ok: false, error: 'provider-unavailable', requestId: '0123456789ab' });
    globalThis.fetch = answer(502, '<html>Bad gateway</html>', { 'content-type': 'text/html' });
    assert.deepEqual(await call(), { ok: false, error: 'server', requestId: undefined });
    globalThis.fetch = answer(413, '<html>Too large</html>');
    assert.equal((await call()).error, 'size');
    globalThis.fetch = answer(503, JSON.stringify({ error: 'an unknown new word' }), { 'x-request-id': 'not-a-valid-id!' });
    assert.deepEqual(await call(), { ok: false, error: 'server', requestId: undefined });
    globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
    assert.equal((await call()).error, 'connection');
    globalThis.fetch = answer(200, JSON.stringify({ items: 'broken' }));
    assert.equal((await call()).error, 'response');
    globalThis.fetch = answer(200, JSON.stringify({ items: [], issues: [{ photo: 0, issue: 'dark' }] }));
    const empty = await call();
    assert.ok(empty.ok && empty.data.items.length === 0, 'no products is a valid answer the dialog explains separately');
  } finally {
    globalThis.fetch = realFetch;
    if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator); else delete globalThis.navigator;
  }
});

test('a stalled Firestore call is cut off instead of hanging the quota check', async () => {
  const server = http.createServer(() => { /* Never answers. */ });
  server.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const previous = process.env.FIRESTORE_EMULATOR_HOST;
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:' + server.address().port;
  try {
    const db = createRestFirestore({ projectId: 'demo-smakota-quota', emulator: true, requestTimeoutMs: 150 });
    const started = Date.now();
    await assert.rejects(db.doc('_assistantQuota/service').get());
    assert.ok(Date.now() - started < 2000);
  } finally {
    if (previous === undefined) delete process.env.FIRESTORE_EMULATOR_HOST; else process.env.FIRESTORE_EMULATOR_HOST = previous;
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

// Recognition quality cannot be measured without real Gemini calls. These fixtures only check that the app keeps
// its rules for the typical answers: unknown amounts stay unknown, nothing is invented, duplicates are not merged silently.
test('quality rules on typical fixture answers (full fridge, shelf, produce, packages, several photos, poor light)', () => {
  const none = () => [];
  const fridge = readPhotoRecognition({ items: [
    item(),
    item({ name: 'Сир твердий', genericName: 'твердий сир', genericNameEn: 'hard cheese', category: 'dairy', count: null, packageAmount: null,
      opened: true, quantityBasis: 'label' }),
    item({ name: 'Помідори', genericName: 'помідори', genericNameEn: 'tomatoes', category: 'vegetables', count: 3, packageAmount: null,
      quantityBasis: 'counted' }),
    item({ name: 'Яблука в пакеті', genericName: 'яблука', genericNameEn: 'apples', category: 'fruits', count: null, packageAmount: null,
      quantityBasis: 'unknown', certainty: 'likely' }),
    item({ name: 'Йогурт', genericName: 'йогурт', genericNameEn: 'yogurt', category: 'dairy', count: 2, quantityBasis: 'label',
      packageAmount: { value: 300, unit: 'g' }, expiryOnLabel: '2026-12-20', photos: [0, 1] }),
    item({ name: 'Ковбаса', genericName: 'ковбаса', genericNameEn: 'sausage', category: 'sausages', count: 1, packageAmount: null,
      quantityBasis: 'unknown', certainty: 'unsure', alternatives: ['Сосиски', 'Шинка'], photos: [1] }),
    item({ name: 'Ковбаса', genericName: 'ковбаса', genericNameEn: 'sausage', category: 'sausages', count: 1, packageAmount: null,
      quantityBasis: 'unknown', certainty: 'likely', photos: [1] }),
    item({ name: 'Ковбаса', genericName: 'ковбаса', genericNameEn: 'sausage', category: 'sausages', count: 1, packageAmount: null,
      quantityBasis: 'unknown', certainty: 'likely', photos: [2] }),
  ], issues: [{ photo: 2, issue: 'dark' }, { photo: 1, issue: 'partial' }] }, 3);

  const cheese = fridge.items[1];
  assert.deepEqual([cheese.opened, cheese.quantityBasis, cheese.count], [true, 'unknown', null], 'an opened package is never assumed full');
  assert.equal(suggestedStock(cheese), null);
  assert.equal(suggestedStock(fridge.items[3]), null, 'loose produce without a printed weight has no invented amount');
  assert.deepEqual(suggestedStock(fridge.items[2]), { quantity: 3, unit: 'pcs' });
  assert.equal(fridge.items[4].expiryOnLabel, '2026-12-20', 'only a printed date is used');
  assert.ok(fridge.items.every((product) => product !== fridge.items[4] ? product.expiryOnLabel === null : true));
  assert.deepEqual(fridge.issues, [{ photo: 2, issue: 'dark' }, { photo: 1, issue: 'partial' }]);

  const rows = buildPhotoRows(fridge, 'purchase', none);
  const [, cheeseRow, tomatoRow, appleRow, , unsureRow, sausageRow, sausageAgain] = rows;
  assert.deepEqual([cheeseRow.quantity, appleRow.quantity], ['', ''], 'unknown amounts are left for the user, not invented');
  assert.ok(cheeseRow.reasons.includes('opened') && appleRow.reasons.includes('unknown-quantity'));
  assert.equal(tomatoRow.quantity, '3');
  assert.equal(unsureRow.action, 'skip', 'an unsure reading is not preselected');
  assert.equal(sausageRow.action, 'new');
  // The same product on two different photos may be one item photographed twice: it is not added twice silently.
  assert.deepEqual([sausageAgain.duplicateOf, sausageAgain.action], [unsureRow.key, 'skip'], 'linked to the first sausage on another photo');
  assert.ok(sausageAgain.reasons.includes('possible-duplicate'));
  // A fridge check of products that are already stocked changes nothing by default.
  const stocked = buildPhotoRows(fridge, 'check', () => [{ id: 'existing' }]);
  assert.ok(stocked.every((row) => row.action === 'keep' || row.action === 'skip'));
});
