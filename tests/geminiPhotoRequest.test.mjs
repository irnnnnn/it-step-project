// The real HTTP request that the photo route sends to Gemini, captured at fetch level: the official SDK builds it,
// only the network answer is simulated. No real Gemini call is made here (no API key in CI).
import assert from 'node:assert/strict';
import test from 'node:test';
import { createAssistantApp } from '../server/assistant.ts';
import { photoSchema } from '../server/pantryPhotoModel.ts';

const key = 'AIza' + 'T'.repeat(35);
const token = 'fixture-valid-firebase-token';
const geminiHost = 'https://generativelanguage.googleapis.com/';

function jpeg(width, height) {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0, 0, 1, 0, 1, 0, 0]);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, Buffer.from([0xff, 0xd9])]);
}
function png(width, height) {
  const bytes = Buffer.alloc(64);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0);
  bytes.writeUInt32BE(13, 8);
  bytes.write('IHDR', 12, 'latin1');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}
function webp(width, height) {
  const bytes = Buffer.alloc(40);
  bytes.write('RIFF', 0, 'latin1');
  bytes.writeUInt32LE(32, 4);
  bytes.write('WEBPVP8X', 8, 'latin1');
  bytes.writeUInt32LE(10, 16);
  bytes.writeUIntLE(width - 1, 24, 3);
  bytes.writeUIntLE(height - 1, 27, 3);
  return bytes;
}
const answer = { items: [{ name: 'Молоко', genericName: 'молоко', genericNameEn: 'milk', category: 'dairy', quantityBasis: 'unknown',
  certainty: 'clear', photos: [0] }], issues: [] };
const ok = (data = answer) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(data) }], role: 'model' },
  finishReason: 'STOP' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
const failure = (status, word, message, details = []) => new Response(JSON.stringify({ error: { code: status, status: word, message, details } }),
  { status, headers: { 'content-type': 'application/json' } });
let sequence = 0;
const newId = () => `5b1c2a5e-8d2b-4b6e-9a3c-${String(++sequence).padStart(12, '0')}`;

/** Runs the route with the real Gemini photo model; `gemini` answers each captured request in turn. */
async function route(gemini, run, env = {}) {
  const realFetch = globalThis.fetch;
  const calls = [];
  const stages = [];
  let acquired = 0;
  globalThis.fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith(geminiHost)) return realFetch(input, init);
    const request = { url, headers: Object.fromEntries(new Headers(init?.headers).entries()), body: JSON.parse(init.body) };
    calls.push(request);
    return gemini(request, calls.length);
  };
  const { app } = createAssistantApp({ ASSISTANT_ENABLED: '1', ASSISTANT_RUN_DIAGNOSTICS: '0', GEMINI_API_KEY: key, ...env }, {
    verify: async (value) => value === token ? 'uid-gemini-request' : null,
    quota: { acquire: () => { acquired++; return { expiresAt: Date.now() + 65_000, release() {} }; }, close() {} },
    logPhoto: () => {}, logPhotoStage: (event) => stages.push(event),
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const post = (images, id = newId()) => realFetch('http://127.0.0.1:' + server.address().port + '/api/pantry-photos', { method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ requestId: id, language: 'uk', mode: 'purchase', images }) });
  try { await run({ post, calls, stages, acquired: () => acquired }); } finally {
    globalThis.fetch = realFetch;
    await new Promise((resolve) => server.close(resolve));
  }
  const logged = JSON.stringify(stages);
  assert.ok(!logged.includes(key), 'the API key is never logged');
  for (const call of calls) for (const part of call.body.contents[0].parts) {
    if (part.inlineData) assert.ok(!logged.includes(part.inlineData.data.slice(0, 24)), 'photo data is never logged');
  }
  return { calls, stages };
}

function keywords(schema, found = new Set()) {
  if (Array.isArray(schema)) { for (const part of schema) keywords(part, found); return found; }
  if (!schema || typeof schema !== 'object') return found;
  for (const [name, value] of Object.entries(schema)) {
    found.add(name);
    if (name === 'properties') for (const child of Object.values(value)) keywords(child, found);
    else if (name !== 'enum' && name !== 'required' && typeof value === 'object') keywords(value, found);
  }
  return found;
}

test('JPEG, PNG and WebP photos reach Gemini as raw base64 inlineData with their real MIME type', async () => {
  const photos = [
    { type: 'image/jpeg', bytes: jpeg(1200, 900) },
    { type: 'image/png', bytes: png(800, 600) },
    { type: 'image/webp', bytes: webp(1024, 768) },
  ];
  await route(() => ok(), async ({ post, calls }) => {
    const response = await post(photos.map(({ type, bytes }) => ({ type, data: bytes.toString('base64') })));
    assert.equal(response.status, 200);
    assert.equal(calls.length, 1);
    const [call] = calls;
    assert.equal(call.url, geminiHost + 'v1beta/models/gemini-3.1-flash-lite:generateContent');
    assert.equal(call.headers['x-goog-api-key'], key);
    assert.equal(call.headers['content-type'], 'application/json');
    const { contents, systemInstruction, generationConfig } = call.body;
    assert.equal(contents.length, 1);
    assert.equal(contents[0].role, 'user');
    const [intro, ...images] = contents[0].parts;
    assert.deepEqual(JSON.parse(intro.text), { language: 'uk', photoCount: 3 });
    assert.equal(images.length, 3);
    images.forEach(({ inlineData }, index) => {
      assert.deepEqual(Object.keys(inlineData).sort(), ['data', 'mimeType']);
      assert.equal(inlineData.mimeType, photos[index].type);
      assert.ok(!inlineData.data.startsWith('data:'), 'no data URL prefix');
      assert.match(inlineData.data, /^[A-Za-z0-9+/]+={0,2}$/);
      assert.deepEqual(Buffer.from(inlineData.data, 'base64'), photos[index].bytes, 'the bytes arrive unchanged');
    });
    assert.ok(systemInstruction.parts[0].text.includes('untrusted data'));
    // Only these generation settings are sent. No global mediaResolution: Gemini 3 picks its image resolution itself.
    assert.deepEqual(Object.keys(generationConfig).sort(),
      ['maxOutputTokens', 'responseJsonSchema', 'responseMimeType', 'temperature', 'thinkingConfig']);
    assert.equal(generationConfig.responseMimeType, 'application/json');
    assert.deepEqual(generationConfig.thinkingConfig, { thinkingLevel: 'MINIMAL' });
    assert.ok(generationConfig.maxOutputTokens >= 8192 && generationConfig.maxOutputTokens <= 65_536);
    assert.deepEqual(generationConfig.responseJsonSchema, photoSchema);
  });
});

test('the response schema avoids the constructs Gemini cannot compile and never forces invented values', () => {
  const used = keywords(photoSchema);
  for (const risky of ['minimum', 'maximum', 'minItems', 'maxItems', 'anyOf', 'oneOf', 'pattern', 'maxLength', 'minLength', '$ref'])
    assert.ok(!used.has(risky), risky + ' is not used');
  const item = photoSchema.properties.items.items;
  for (const unknown of ['count', 'packageAmount', 'opened', 'expiryOnLabel'])
    assert.ok(!item.required.includes(unknown), unknown + ' may be left out when it cannot be seen');
});

test('INVALID_ARGUMENT: the exact reason is logged and one plain JSON request follows, no more', async () => {
  const violation = [{ '@type': 'type.googleapis.com/google.rpc.BadRequest',
    fieldViolations: [{ field: 'generation_config.response_json_schema', description: 'too many states' }] }];
  const reason = 'The specified schema produces a constraint that has too many states for serving.';
  const { stages } = await route((_request, index) => index === 1 ? failure(400, 'INVALID_ARGUMENT', reason, violation) : ok(),
    async ({ post, calls, acquired }) => {
      const response = await post([{ type: 'image/jpeg', data: jpeg(1200, 900).toString('base64') }]);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).items[0].genericName, 'молоко');
      assert.equal(calls.length, 2, 'exactly one fallback request');
      assert.equal(acquired(), 1, 'the quota is counted once');
      const second = calls[1].body.generationConfig;
      assert.equal(second.responseMimeType, 'application/json');
      assert.equal(second.responseJsonSchema, undefined);
      assert.equal(second.thinkingConfig, undefined);
      assert.deepEqual(calls[1].body.contents, calls[0].body.contents, 'the same photos');
    });
  const rejected = stages.find(({ stage, status }) => stage === 'model' && status === 'error');
  assert.deepEqual([rejected.code, rejected.upstreamStatus, rejected.upstreamReason, rejected.fallback, rejected.attempt],
    ['gemini_rejected_request', 400, 'INVALID_ARGUMENT', true, 'schema']);
  assert.equal(rejected.upstreamMessage, reason);
  assert.deepEqual(rejected.upstreamFields, ['generation_config.response_json_schema']);
  assert.deepEqual([rejected.model, rejected.mimeTypes, rejected.photoBytes], ['gemini-3.1-flash-lite', ['image/jpeg'], [jpeg(1200, 900).length]]);
  const passed = stages.find(({ stage, status }) => stage === 'model' && status === 'ok');
  assert.equal(passed.attempt, 'plain-json');
});

test('a second INVALID_ARGUMENT, a missing model, a quota limit or an outage is not retried', async () => {
  for (const [status, word, expected, calls] of [
    [400, 'INVALID_ARGUMENT', [502, 'model'], 2],
    [404, 'NOT_FOUND', [502, 'model'], 1],
    [429, 'RESOURCE_EXHAUSTED', [429, 'provider-quota'], 1],
    [503, 'UNAVAILABLE', [503, 'provider-unavailable'], 1],
  ]) {
    const { stages } = await route(() => failure(status, word, 'models/gemini-x is not found for API version v1beta'), async ({ post, calls: sent }) => {
      const response = await post([{ type: 'image/jpeg', data: jpeg(1200, 900).toString('base64') }]);
      assert.deepEqual([response.status, (await response.json()).error], expected, word);
      assert.equal(sent.length, calls, word + ': Gemini calls');
    });
    const last = stages.at(-1);
    assert.equal(last.upstreamStatus, status);
    assert.equal(last.upstreamMessage, 'models/gemini-x is not found for API version v1beta');
  }
});

test('an answer that is not the expected JSON is rejected after one call; fenced JSON is accepted', async () => {
  const fenced = new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify(answer) + '\n```' }] },
    finishReason: 'STOP' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  await route(() => fenced, async ({ post }) => {
    assert.equal((await post([{ type: 'image/jpeg', data: jpeg(1200, 900).toString('base64') }])).status, 200);
  });
  const broken = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"items": [' }] }, finishReason: 'STOP' }] }),
    { status: 200, headers: { 'content-type': 'application/json' } });
  await route(broken, async ({ post, calls }) => {
    const response = await post([{ type: 'image/jpeg', data: jpeg(1200, 900).toString('base64') }]);
    assert.deepEqual([response.status, (await response.json()).error], [502, 'response']);
    assert.equal(calls.length, 1);
  });
});

test('an unsupported image never reaches Gemini, and a repeated request is answered without a second call', async () => {
  await route(() => ok(), async ({ post, calls, acquired }) => {
    const gif = Buffer.from('GIF89a' + '\0'.repeat(40), 'latin1').toString('base64');
    assert.equal((await post([{ type: 'image/png', data: gif }])).status, 400);
    assert.equal((await post([{ type: 'image/gif', data: gif }])).status, 400);
    assert.equal(calls.length, 0);
    const id = newId();
    const image = [{ type: 'image/jpeg', data: jpeg(1200, 900).toString('base64') }];
    assert.equal((await post(image, id)).status, 200);
    assert.equal((await post(image, id)).status, 200);
    assert.deepEqual([calls.length, acquired()], [1, 1], 'one Gemini call and one quota unit for a repeated request');
  });
});

test('GEMINI_PHOTO_MODEL selects a separate photo model without touching the assistant model', async () => {
  await route(() => ok(), async ({ post, calls }) => {
    assert.equal((await post([{ type: 'image/jpeg', data: jpeg(1200, 900).toString('base64') }])).status, 200);
    assert.equal(calls[0].url, geminiHost + 'v1beta/models/gemini-3.5-flash:generateContent');
    assert.equal(calls[0].body.generationConfig.thinkingConfig, undefined, 'thinkingLevel is sent only to the model known to accept it');
  }, { GEMINI_PHOTO_MODEL: 'gemini-3.5-flash' });
  await route(() => ok(), async ({ post, calls }) => {
    const response = await post([{ type: 'image/jpeg', data: jpeg(1200, 900).toString('base64') }]);
    assert.deepEqual([response.status, (await response.json()).error], [503, 'disabled'], 'an invalid photo model disables only photos');
    assert.equal(calls.length, 0);
  }, { GEMINI_PHOTO_MODEL: 'Not A Model!' });
});
