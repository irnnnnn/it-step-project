import assert from 'node:assert/strict';
import test from 'node:test';
import { classifySyncFailure, isSyncIssueCode, OPERATION_AUTO_RETRIES, retryDelay, syncHealth, syncIssue } from '../src/lib/firebase/syncIssues.ts';
import { buildSyncDiagnostics, syncArea } from '../src/lib/firebase/syncDiagnostics.ts';
import { criticalIssueMessage } from '../src/components/account/criticalIssueMessages.ts';

const failures = ['signed-out', 'invalid-data', 'incompatible-data', 'conflict', 'operation-collision', 'review-required', 'retryable',
  'pantry-queue-pending', 'pantry-migration-pending', 'pantry-migration-review', 'unavailable', 'timeout', 'resource-exhausted',
  'permission-denied', 'unauthenticated', 'storage', 'unknown'];

test('every low-level failure maps to a classified issue with Ukrainian and English text', () => {
  for (const failure of failures) {
    const issue = classifySyncFailure(failure);
    assert.ok(isSyncIssueCode(issue.code), failure);
    for (const text of [...issue.message, ...issue.hint]) assert.ok(text.trim().length > 10, `${failure}: ${text}`);
    assert.notEqual(issue.message[0], issue.message[1], `${failure} must be localized`);
    assert.match(issue.message[0], /[а-яіїєґ]/i);
  }
  assert.equal(classifySyncFailure({ code: 'conflict' }).code, 'revision-conflict');
  assert.equal(classifySyncFailure(new Error('boom')).code, 'internal-error');
  assert.equal(classifySyncFailure('something-new').code, 'internal-error');
});

test('classification separates temporary, re-login and manual problems', () => {
  for (const code of ['unavailable', 'timeout', 'resource-exhausted', 'retryable', 'pantry-migration-pending', 'unknown']) {
    const issue = classifySyncFailure(code);
    assert.equal(issue.retryable, true, code);
    assert.equal(issue.autoRetry, true, code);
    assert.equal(issue.reauth, false, code);
  }
  for (const code of ['permission-denied', 'unauthenticated', 'signed-out']) {
    const issue = classifySyncFailure(code);
    assert.equal(issue.reauth, true, code);
    assert.equal(issue.autoRetry, false, code);
    assert.equal(issue.recovery, 'sign-in-again');
  }
  for (const code of ['conflict', 'review-required', 'invalid-data']) {
    assert.equal(classifySyncFailure(code).manual, true, code);
    assert.equal(classifySyncFailure(code).autoRetry, false, code);
  }
  // The server may hold part of this change: it is retried, never treated as a conflict.
  assert.equal(classifySyncFailure('operation-collision').manual, false);
  assert.equal(classifySyncFailure('operation-collision').retryable, true);
  assert.equal(classifySyncFailure('unavailable', false).code, 'offline');
  assert.equal(classifySyncFailure('conflict', false).code, 'revision-conflict');
  assert.match(syncIssue('offline').message[0], /недоступне/);
});

test('automatic retries back off and are capped', () => {
  let previous = 0;
  for (let attempt = 0; attempt < 20; attempt++) {
    const delay = retryDelay(attempt);
    assert.ok(delay >= previous, `attempt ${attempt}`);
    assert.ok(delay <= 5 * 60_000);
    previous = delay;
  }
  assert.equal(retryDelay(0), 2000);
  assert.ok(retryDelay(0, 'quota-exceeded') > retryDelay(0));
  assert.ok(retryDelay(50, 'quota-exceeded') <= 10 * 60_000);
  assert.ok(OPERATION_AUTO_RETRIES > 0 && OPERATION_AUTO_RETRIES <= 5);
});

test('sync health is one predictable state', () => {
  assert.equal(syncHealth({ status: 'saved', failures: [] }), 'saved');
  assert.equal(syncHealth({ status: 'syncing', failures: [] }), 'saving');
  assert.equal(syncHealth({ status: 'pending', failures: [] }), 'saving');
  assert.equal(syncHealth({ status: 'offline', connection: 'unavailable', failures: [] }), 'offline');
  assert.equal(syncHealth({ status: 'error', connection: 'timeout', failures: [] }), 'attention');
  assert.equal(syncHealth({ status: 'error', connection: 'permission-denied', failures: [] }), 'reauth');
  assert.equal(syncHealth({ status: 'error', connection: 'unauthenticated', failures: [] }), 'reauth');
  assert.equal(syncHealth({ status: 'conflict', failures: [{ status: 'conflict', code: 'conflict' }] }), 'conflict');
  assert.equal(syncHealth({ status: 'error', failures: [{ status: 'error', code: 'invalid-data' }] }), 'attention');
  assert.equal(syncHealth({ status: 'error', failures: [{ status: 'error', code: 'permission-denied' }] }), 'reauth');
});

test('diagnostics contain codes and counters but no personal or food data', () => {
  const report = buildSyncDiagnostics({
    status: 'error', online: true, connection: 'timeout', connectionAttempts: 2, synced: true,
    lastSyncedAt: '2026-12-13T10:00:00.000Z', migration: 'complete', appVersion: 'dev', now: new Date('2026-12-13T11:00:00.000Z'),
    schema: { syncCache: 1, cart: 6, planner: 4 },
    operations: [
      { area: syncArea('smakota-cart'), kind: 'cook', sentParts: 0, totalParts: 1, ageMinutes: 3,
        failure: { code: 'operation-collision', status: 'error', attempts: 1, autoRetryPending: true } },
      { area: 'alice@example.test', kind: 'edit', sentParts: 1, totalParts: 2 },
    ],
  });
  const text = JSON.stringify(report);
  assert.equal(report.network, 'online');
  assert.equal(report.worker.connectionIssue, 'timeout');
  assert.equal(report.queue.total, 2);
  assert.equal(report.queue.failed, 1);
  assert.equal(report.queue.operations[0].error.code, 'operation-collision');
  assert.equal(report.queue.operations[1].stage, 'partly-sent');
  assert.equal(report.queue.operations[1].area, 'other');
  assert.doesNotMatch(text, /@|alice|uid|token|apiKey|password|milk|молоко/i);
  assert.equal(syncArea('smakota-account-goals'), 'personal');
  assert.equal(syncArea('smakota-cooking:abc'), 'cooking-progress');
});

test('a failed cooking action names its actual cause', () => {
  const stale = 'Запаси змінилися. Перевірте кількості й підтвердьте ще раз.';
  assert.equal(criticalIssueMessage('cook', undefined)[0], stale);
  assert.equal(criticalIssueMessage('cook', { reason: 'stock-changed' })[0], stale);
  assert.equal(criticalIssueMessage('cook', { reason: 'rejected', code: 'conflict' })[0], stale);
  const offline = criticalIssueMessage('cook', { reason: 'offline' });
  assert.match(offline[0], /інтернету/);
  assert.match(offline[0], /не записано/);
  assert.doesNotMatch(offline[0], /Запаси змінилися/);
  assert.match(criticalIssueMessage('cook', { reason: 'queue-busy' })[0], /попередні зміни/);
  assert.match(criticalIssueMessage('cook', { reason: 'still-saving' })[0], /Не повторюйте/);
  assert.match(criticalIssueMessage('cook', { reason: 'rejected', code: 'permission-denied' })[0], /увійти знову/);
  assert.match(criticalIssueMessage('purchase', { reason: 'rejected', code: 'pantry-migration-pending' })[0], /Покупки не перенесено.*Перенесення/);
  assert.match(criticalIssueMessage('undo-cook', { reason: 'offline' })[1], /not undone/);
  for (const reason of ['offline', 'not-synced', 'queue-busy', 'still-saving', 'signed-out', 'storage', 'unknown']) {
    for (const kind of ['cook', 'undo-cook', 'purchase']) {
      const [uk, en] = criticalIssueMessage(kind, { reason });
      assert.ok(uk && en && uk !== en, `${kind}/${reason}`);
      assert.doesNotMatch(uk, /змінилися|змінився/, `${kind}/${reason} must not blame changed stock`);
    }
  }
});
