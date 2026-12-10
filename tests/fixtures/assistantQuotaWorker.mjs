import assert from 'node:assert/strict';
import { createQuotaFirestore, openFirestoreQuota } from '../../server/assistantQuotaFirestore.ts';

assert.equal(process.env.GCLOUD_PROJECT, 'demo-smakota');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8088');
const [uid, now, limits] = process.argv.slice(2);
const client = createQuotaFirestore({
  NODE_ENV: 'test', ASSISTANT_AUTH_EMULATOR: '1', ASSISTANT_AUTH_PROJECT_ID: 'demo-smakota',
  ASSISTANT_QUOTA_PROJECT_ID: 'demo-smakota-quota', ASSISTANT_QUOTA_BACKEND: 'firestore',
});
assert.ok(client);
const quota = openFirestoreQuota(client.db, JSON.parse(limits), () => Number(now));
try {
  const result = await quota.acquire(uid);
  process.stdout.write(JSON.stringify(result.error ? { error: result.error } : { admitted: true }));
  // Simulate a process exiting without releasing its reservation.
} finally { await quota.close(); }
