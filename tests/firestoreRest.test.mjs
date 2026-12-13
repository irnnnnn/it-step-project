import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { createRestFirestore } from '../server/firestoreRest.ts';
import { openFirestoreQuota, quotaCollection } from '../server/assistantQuotaFirestore.ts';
import { freeLimits, quotaOwner } from '../server/assistantQuotaPolicy.ts';
import { runAssistantDiagnostics } from '../server/assistantDiagnostics.ts';

function createMockFirestoreServer() {
  const store = new Map();
  let txCounter = 0;
  let forceAbortOnce = false;
  let forceError = null;
  const activeTransactions = new Map();

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyText = Buffer.concat(chunks).toString('utf8');
    const body = bodyText ? JSON.parse(bodyText) : undefined;

    if (forceError) {
      const { status, error } = forceError;
      forceError = null;
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error }));
      return;
    }

    const prefix = '/v1/';
    const restPath = url.pathname.slice(prefix.length);

    if (restPath.endsWith('/documents:beginTransaction') && req.method === 'POST') {
      const id = 'tx-' + ++txCounter;
      activeTransactions.set(id, { rolledBack: false, committed: false });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ transaction: id }));
      return;
    }

    if (restPath.endsWith('/documents:rollback') && req.method === 'POST') {
      const tx = activeTransactions.get(body.transaction);
      if (tx) tx.rolledBack = true;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{}');
      return;
    }

    if (restPath.endsWith('/documents:batchGet') && req.method === 'POST') {
      if (body.documents.some((d) => d.endsWith('/probe-api'))) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify([{ missing: body.documents[0] }]));
        return;
      }
      // Return in reverse order to verify caller restores ref ordering.
      const items = [...body.documents].reverse().map((name) => {
        const doc = store.get(name);
        return doc ? { found: doc } : { missing: name };
      });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(items));
      return;
    }

    if (restPath.endsWith('/documents:runQuery') && req.method === 'POST') {
      const q = body.structuredQuery;
      const collectionId = q.from[0].collectionId;
      const docPrefix = restPath.slice(0, -':runQuery'.length) + '/' + collectionId + '/';
      let matches = [...store.values()].filter((doc) => doc.name.startsWith(docPrefix));
      if (q.where?.fieldFilter) {
        const { field, op, value } = q.where.fieldFilter;
        const target = Number(value.integerValue ?? value.doubleValue);
        matches = matches.filter((doc) => {
          const val = Number(doc.fields?.[field.fieldPath]?.integerValue ?? doc.fields?.[field.fieldPath]?.doubleValue);
          return op === 'LESS_THAN' ? val < target : false;
        });
      }
      if (q.limit !== undefined) matches = matches.slice(0, q.limit);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(matches.map((document) => ({ document }))));
      return;
    }

    if (restPath.endsWith('/documents:commit') && req.method === 'POST') {
      if (forceAbortOnce) {
        forceAbortOnce = false;
        res.writeHead(409, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { status: 'ABORTED', message: 'Contention' } }));
        return;
      }
      for (const write of body.writes ?? []) {
        if (write.update) {
          const name = write.update.name;
          if (write.currentDocument?.exists === false && store.has(name)) {
            res.writeHead(409, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ error: { status: 'ALREADY_EXISTS', message: 'Exists' } }));
            return;
          }
          if (write.currentDocument?.exists === true && !store.has(name)) {
            res.writeHead(404, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ error: { status: 'NOT_FOUND', message: 'Missing' } }));
            return;
          }
          const base = write.updateMask ? { ...(store.get(name)?.fields ?? {}) } : {};
          if (write.updateMask) {
            for (const fp of write.updateMask.fieldPaths) base[fp] = write.update.fields[fp];
            store.set(name, { name, fields: base });
          } else {
            store.set(name, { name, fields: write.update.fields });
          }
        } else if (write.delete) {
          store.delete(write.delete);
        }
      }
      if (body.transaction) {
        const tx = activeTransactions.get(body.transaction);
        if (tx) tx.committed = true;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ writeResults: [] }));
      return;
    }

    if (req.method === 'GET') {
      const doc = store.get(restPath);
      if (!doc) {
        res.writeHead(404, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { status: 'NOT_FOUND', message: 'Not found' } }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(doc));
      return;
    }

    if (req.method === 'PATCH') {
      store.set(restPath, { name: restPath, fields: body.fields ?? {} });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(store.get(restPath)));
      return;
    }

    if (req.method === 'DELETE') {
      store.delete(restPath);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{}');
      return;
    }

    res.writeHead(500).end();
  });

  return {
    server,
    store,
    activeTransactions,
    abortNextCommit() { forceAbortOnce = true; },
    failNext(status, error) { forceError = { status, error }; },
  };
}

test('firestoreRest handles CRUD, ordered batchGet, transactions, quota leases, rollover pruning and diagnostics', async () => {
  const mock = createMockFirestoreServer();
  await new Promise((resolve) => mock.server.listen(0, '127.0.0.1', resolve));
  const previousHost = process.env.FIRESTORE_EMULATOR_HOST;
  process.env.FIRESTORE_EMULATOR_HOST = `127.0.0.1:${mock.server.address().port}`;

  try {
    const db = createRestFirestore({ projectId: 'demo-smakota-quota', emulator: true });
    const col = db.collection(quotaCollection);
    const a = col.doc('a');
    const b = col.doc('b');

    assert.equal((await a.get()).exists, false);
    await a.set({ count: 1, label: 'alpha', nested: { ok: true, list: [1, 'two', null] } });
    const aSnap = await a.get();
    assert.equal(aSnap.exists, true);
    assert.deepEqual(aSnap.data(), { count: 1, label: 'alpha', nested: { ok: true, list: [1, 'two', null] } });

    const [first, second] = await db.getAll(a, b);
    assert.equal(first.id, 'a');
    assert.equal(first.exists, true);
    assert.equal(second.id, 'b');
    assert.equal(second.exists, false);

    // Retry on 409 ABORTED
    mock.abortNextCommit();
    let txRuns = 0;
    await db.runTransaction(async (tx) => {
      txRuns++;
      const snap = await tx.get(a);
      assert.equal(snap.exists, true);
      tx.update(a, { count: 2 });
    }, { maxAttempts: 3 });
    assert.equal(txRuns, 2);
    assert.equal((await a.get()).data().count, 2);

    // Rollback on user exception
    await assert.rejects(() => db.runTransaction(async (tx) => {
      tx.set(b, { count: 99 });
      throw new Error('boom');
    }), /boom/);
    assert.equal((await b.get()).exists, false);
    assert.equal([...mock.activeTransactions.values()].some((tx) => tx.rolledBack), true);

    await db.recursiveDelete(col);
    assert.equal((await col.get()).size, 0);

    // Quota + rollover pruning
    let now = Date.parse('2026-12-10T10:00:00Z');
    const dayMs = 86_400_000;
    const today = Math.floor(now / dayMs);
    const stale = col.doc('user-' + quotaOwner('stale'));
    await col.doc('service').set({ day: today - 1, count: 3, leases: [] });
    await stale.set({ day: today - 31, count: 1, last: now - 31 * dayMs });

    const quota = openFirestoreQuota(db, { ...freeLimits, perUser: 2, intervalMs: 5000, parallel: 1 }, () => now);
    const lease = await quota.acquire('alice');
    assert.equal(lease.error, undefined);
    assert.equal((await quota.acquire('bob')).error, 'rate');
    await lease.release();
    assert.equal((await quota.acquire('alice')).error, 'rate');
    now += 6000;
    const secondLease = await quota.acquire('alice');
    assert.equal(secondLease.error, undefined);
    await secondLease.release();
    now += 6000;
    assert.equal((await quota.acquire('alice')).error, 'quota');

    // Wait for background prune from UTC rollover
    await quota.close();
    const verifierDb = createRestFirestore({ projectId: 'demo-smakota-quota', emulator: true });
    assert.equal((await verifierDb.collection(quotaCollection).doc('user-' + quotaOwner('stale')).get()).exists, false);
  } finally {
    if (previousHost === undefined) delete process.env.FIRESTORE_EMULATOR_HOST;
    else process.env.FIRESTORE_EMULATOR_HOST = previousHost;
    await new Promise((resolve) => mock.server.close(resolve));
  }
});

test('runAssistantDiagnostics passes with REST client against emulator endpoint without leaving probe documents', async () => {
  const mock = createMockFirestoreServer();
  await new Promise((resolve) => mock.server.listen(0, '127.0.0.1', resolve));
  const port = mock.server.address().port;
  const previousHost = process.env.FIRESTORE_EMULATOR_HOST;
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';

  // Forward 8088 probe call to our mock by checking probeQuotaApi directly isn't fixed-port if port differs:
  // Restore real 8088 check via loadBackend wrapper pointing at mock port.
  try {
    const events = [];
    const result = await runAssistantDiagnostics({
      NODE_ENV: 'test',
      ASSISTANT_AUTH_EMULATOR: '1',
      GEMINI_API_KEY: 'fixture-gemini-key',
      VITE_FIREBASE_API_KEY: 'AIza' + 'x'.repeat(35),
      VITE_FIREBASE_PROJECT_ID: 'demo-smakota',
    }, {
      emit: (e) => events.push(e),
      loadBackend: async () => {
        const mod = await import('../server/assistantQuotaFirestore.ts');
        return {
          ...mod,
          createQuotaDb: (identity) => {
            process.env.FIRESTORE_EMULATOR_HOST = `127.0.0.1:${port}`;
            return mod.createQuotaDb(identity);
          },
          probeQuotaApi: async () => {
            const res = await fetch(`http://127.0.0.1:${port}/v1/projects/demo-smakota-quota/databases/(default)/documents:batchGet`, {
              method: 'POST',
              headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
              body: JSON.stringify({ documents: ['projects/demo-smakota-quota/databases/(default)/documents/_assistantQuota/probe-api'] }),
            });
            if (!res.ok) throw { status: res.status };
          },
        };
      },
    });
    assert.equal(result.ready, true, JSON.stringify(events));
    assert.equal(mock.store.size, 0);
  } finally {
    if (previousHost === undefined) delete process.env.FIRESTORE_EMULATOR_HOST;
    else process.env.FIRESTORE_EMULATOR_HOST = previousHost;
    await new Promise((resolve) => mock.server.close(resolve));
  }
});
