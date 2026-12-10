import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runAssistantDiagnostics } from '../server/assistantDiagnostics.ts';
import { readAssistantConfig } from '../server/assistantConfig.ts';

const env = {
  NODE_ENV: 'production',
  VITE_FIREBASE_API_KEY: 'AIza' + 'b'.repeat(35),
  GEMINI_API_KEY: 'test-private-gemini-marker',
};
const privateToken = 'test-private-access-token-marker';
const privateError = 'private-error-marker';
const stages = ['environment', 'runtime_controls', 'gemini_config', 'auth_project', 'quota_project', 'auth_api', 'adc_init', 'adc_access_token',
  'firestore_sdk', 'firestore_api', 'document_read', 'transaction', 'document_delete', 'firestore_close', 'readiness'];

function fixture(failStage, failure, stalled = false) {
  const calls = [];
  const writes = [];
  function call(stage, value) {
    calls.push(stage);
    if (stage === failStage) {
      if (stalled) return new Promise(() => {});
      throw failure;
    }
    return value;
  }
  let reads = 0;
  const probe = { get: async () => call(reads++ ? 'document_delete' : 'document_read', { exists: false }) };
  const db = {
    collection(name) {
      assert.equal(name, '_assistantQuota');
      return { doc: () => probe };
    },
    runTransaction: async (fn, options) => {
      assert.deepEqual(options, { maxAttempts: 1 });
      call('transaction');
      return fn({ get: async () => ({ exists: false }), create: (ref) => writes.push(['create', ref]),
        delete: (ref) => writes.push(['delete', ref]) });
    },
    terminate: async () => call('firestore_close'),
  };
  const backend = {
    quotaCollection: '_assistantQuota',
    initializeQuotaIdentity: () => call('adc_init', {
      projectId: 'smakota-ai-quota', emulator: false, auth: { getAccessToken: async () => call('adc_access_token', privateToken) },
    }),
    createQuotaDb: () => call('firestore_sdk', db),
    probeQuotaApi: async (identity, token, signal) => {
      assert.equal(identity.projectId, 'smakota-ai-quota');
      assert.equal(token, privateToken);
      signal.addEventListener('abort', () => calls.push('api_aborted'), { once: true });
      return call('firestore_api');
    },
  };
  const checkAuthKey = async (key) => {
    assert.equal(key, env.VITE_FIREBASE_API_KEY);
    return call('auth_api');
  };
  return { backend, calls, writes, probe, checkAuthKey };
}

async function diagnose(testFixture, options = {}, config = env) {
  const events = [];
  const result = await runAssistantDiagnostics(config, {
    loadBackend: async () => testFixture.backend,
    checkAuthKey: testFixture.checkAuthKey,
    emit: (event) => events.push(event),
    ...options,
  });
  for (const event of events) {
    assert.ok(event.durationMs >= 0);
    assert.equal(event.event, 'assistant_diagnostics');
  }
  const report = JSON.stringify(events);
  for (const secret of [privateToken, privateError, env.GEMINI_API_KEY, env.VITE_FIREBASE_API_KEY]) {
    assert.equal(report.includes(secret), false);
  }
  return { result, events };
}

test('diagnostics emit every step before starting the next operation and commit create/delete in one transaction', async () => {
  const mock = fixture();
  const events = [];
  const original = mock.backend.probeQuotaApi;
  mock.backend.probeQuotaApi = async (...args) => {
    assert.equal(events.at(-1).stage, 'firestore_sdk');
    return original(...args);
  };
  const result = await runAssistantDiagnostics(env, {
    loadBackend: async () => mock.backend, checkAuthKey: mock.checkAuthKey, emit: (event) => events.push(event),
  });
  assert.equal(result.ready, true);
  assert.deepEqual(events.map(({ stage }) => stage), stages);
  assert.equal(events[0].authKeySource, 'VITE_FIREBASE_API_KEY');
  assert.equal(Object.keys(events[0].sources).length, 12);
  assert.ok(Object.values(events[0].sources).every((source) => source === 'default'));
  assert.equal(events.find(({ stage }) => stage === 'firestore_api').transport, 'rest');
  assert.equal(events.find(({ stage }) => stage === 'document_read').transport, 'grpc');
  assert.deepEqual(mock.writes, [['create', mock.probe], ['delete', mock.probe]]);
});

test('diagnostics classify access, configuration, provider and network failures without logging secrets', async (t) => {
  const cases = [
    ['PERMISSION_DENIED', 'document_read', { code: 7 }],
    ['PERMISSION_DENIED', 'firestore_api', { response: { status: 403 } }],
    ['PERMISSION_DENIED', 'auth_api', { status: 403 }],
    ['UNAUTHENTICATED', 'adc_access_token', { response: { status: 401 } }],
    ['DEADLINE_EXCEEDED', 'transaction', { code: 4 }],
    ['UNAVAILABLE', 'document_read', { code: 14 }],
    ['NOT_FOUND', 'firestore_api', { status: 404 }],
    ['API_DISABLED', 'firestore_api', { status: 403, error: { status: 'PERMISSION_DENIED', details: [{ reason: 'SERVICE_DISABLED' }] } }],
    ['API_DISABLED', 'transaction', { code: 7, reason: 'SERVICE_DISABLED' }],
    ['NETWORK_ERROR', 'firestore_api', { cause: { code: 'ENOTFOUND' } }],
    ['NETWORK_ERROR', 'document_read', { code: 14, details: 'DNS resolution failed' }],
    ['ADC_UNAVAILABLE', 'adc_access_token', { details: 'Could not load the default credentials' }],
    ['UNKNOWN', 'adc_access_token', {}],
    ['UNKNOWN', 'firestore_sdk', {}],
    ['UNKNOWN', 'document_delete', {}],
  ];
  for (const [code, stage, error] of cases) {
    await t.test(code + ' at ' + stage, async () => {
      const mock = fixture(stage, { ...error, message: privateError, config: { headers: { authorization: privateToken } } });
      const { result, events } = await diagnose(mock);
      assert.deepEqual(result, { ready: false, code, failedStage: stage });
      assert.equal(events.find((event) => event.stage === stage).status, 'error');
      assert.equal(events.at(-1).code, code);
      if (stage === 'auth_api') assert.equal(events.find((event) => event.stage === 'transaction').status, 'ok');
    });
  }
});

test('missing and invalid configuration emit separate checks and skip network activity', async () => {
  const mock = fixture();
  const { result, events } = await diagnose(mock, {}, {
    ...env, GEMINI_API_KEY: undefined, ASSISTANT_AUTH_PROJECT_ID: 'bogus', ASSISTANT_QUOTA_PROJECT_ID: 'smakota2026-9ab79',
  });
  assert.deepEqual(result, { ready: false, failedStage: 'environment', code: 'CONFIG_INVALID' });
  assert.deepEqual(events[0].missing, ['GEMINI_API_KEY']);
  for (const stage of ['gemini_config', 'auth_project', 'quota_project']) {
    assert.equal(events.find((event) => event.stage === stage).code, 'CONFIG_INVALID');
  }
  assert.equal(events.find(({ stage }) => stage === 'adc_init').status, 'skipped');
  assert.deepEqual(mock.calls, []);
});

test('an invalid Firestore transport fails closed before ADC', async () => {
  const mock = fixture();
  const { result } = await diagnose(mock, {}, { ...env, ASSISTANT_FIRESTORE_TRANSPORT: 'invalid' });
  assert.deepEqual(result, { ready: false, failedStage: 'quota_project', code: 'CONFIG_INVALID' });
  assert.deepEqual(mock.calls, []);
});

test('configuration uses central defaults and reports safe overrides without altering project isolation', () => {
  const config = readAssistantConfig(env);
  assert.equal(config.enabled, false);
  assert.equal(config.diagnostics, true);
  assert.equal(config.model, 'gemini-3.1-flash-lite');
  assert.equal(config.authProject, 'smakota2026-9ab79');
  assert.equal(config.quotaProject, 'smakota-ai-quota');
  assert.equal(config.firestore, true);
  assert.equal(config.transport, 'grpc');
  assert.deepEqual(config.limits, { perUser: 5, service: 50, intervalMs: 5000, parallel: 4 });
  assert.deepEqual(config.missing, []);
  assert.deepEqual(config.invalid, []);
  assert.deepEqual(readAssistantConfig({ GEMINI_API_KEY: env.GEMINI_API_KEY }).missing,
    ['ASSISTANT_AUTH_API_KEY or VITE_FIREBASE_API_KEY']);
  const key = 'AIza' + 'c'.repeat(35);
  const overrides = readAssistantConfig({ ...env, ASSISTANT_ENABLED: '1', ASSISTANT_RUN_DIAGNOSTICS: '0',
    ASSISTANT_AUTH_API_KEY: key, GEMINI_MODEL: 'gemini-override', ASSISTANT_FIRESTORE_TRANSPORT: 'rest',
    ASSISTANT_USER_DAILY: '3', ASSISTANT_SERVICE_DAILY: '40', ASSISTANT_INTERVAL_MS: '8000', ASSISTANT_PARALLEL: '2' });
  assert.equal(overrides.enabled, true);
  assert.equal(overrides.diagnostics, false);
  assert.equal(overrides.authKeySource, 'ASSISTANT_AUTH_API_KEY');
  assert.equal(overrides.authApiKey, key);
  assert.equal(overrides.model, 'gemini-override');
  assert.equal(overrides.transport, 'rest');
  assert.equal(overrides.sources.ASSISTANT_QUOTA_PROJECT_ID, 'default');
  assert.equal(overrides.sources.ASSISTANT_USER_DAILY, 'environment');
  assert.deepEqual(overrides.limits, { perUser: 3, service: 40, intervalMs: 8000, parallel: 2 });
});

test('explicit invalid controls, limits, keys or routing cannot silently fall back', async () => {
  const mock = fixture();
  const invalid = { ASSISTANT_ENABLED: 'yes', ASSISTANT_RUN_DIAGNOSTICS: '', ASSISTANT_QUOTA_PROJECT_ID: 'smakota2026-9ab79',
    ASSISTANT_USER_DAILY: '0', ASSISTANT_SERVICE_DAILY: '100001', ASSISTANT_INTERVAL_MS: '5', ASSISTANT_PARALLEL: '1.5',
    ASSISTANT_AUTH_API_KEY: '', GEMINI_MODEL: '' };
  const { result, events } = await diagnose(mock, {}, { ...env, ...invalid });
  assert.deepEqual(result, { ready: false, failedStage: 'runtime_controls', code: 'CONFIG_INVALID' });
  assert.deepEqual(new Set(events.at(-1).invalid), new Set(Object.keys(invalid)));
  assert.equal(events[0].sources.ASSISTANT_RUN_DIAGNOSTICS, 'environment');
  assert.deepEqual(mock.calls, []);
  assert.ok(readAssistantConfig({ ...env, GEMINI_API_KEY: env.VITE_FIREBASE_API_KEY }).invalid.includes('GEMINI_API_KEY'));
});

test('stage deadline logs the timeout immediately, aborts HTTPS and skips the writes', async () => {
  const mock = fixture('firestore_api', undefined, true);
  const { result, events } = await diagnose(mock, { stageTimeouts: { firestore_api: 10 } });
  assert.deepEqual(result, { ready: false, failedStage: 'firestore_api', code: 'DEADLINE_EXCEEDED' });
  const timed = events.find(({ stage }) => stage === 'firestore_api');
  assert.equal(timed.deadline, 'stage');
  assert.equal(events.find(({ stage }) => stage === 'transaction').status, 'skipped');
  assert.ok(mock.calls.includes('api_aborted'));
  assert.deepEqual(mock.writes, []);
});

test('overall deadline identifies the active cold-start stage and still emits readiness', async () => {
  const { result, events } = await diagnose(fixture('adc_access_token', undefined, true), { timeoutMs: 100 });
  assert.equal(result.failedStage, 'adc_access_token');
  assert.equal(events.find(({ stage }) => stage === 'adc_access_token').deadline, 'overall');
  assert.equal(events.at(-1).ready, false);
});
