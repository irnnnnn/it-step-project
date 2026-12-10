import { createQuotaFirestore, openFirestoreQuota } from './assistantQuotaFirestore';

const db = createQuotaFirestore({ ...process.env, NODE_ENV: 'production' });
if (!db) {
  console.error('Firestore quota check: set the Firebase project ID and use the Google Cloud runtime.');
  process.exitCode = 1;
} else {
  const quota = openFirestoreQuota(db);
  const timer = setTimeout(() => {
    console.error('Firestore quota check: read timed out.');
    process.exit(1);
  }, 10_000);
  try {
    await quota.check();
    console.log('Firestore quota check: runtime can read the quota document. Write access was not tested.');
  } catch (error) {
    const failure = error as { code?: number | string; message?: string };
    const access = failure.code === 7 || failure.code === 'PERMISSION_DENIED' || failure.code === 403;
    const credentials = failure.code === 16 || failure.code === 'UNAUTHENTICATED' || failure.code === 401 ||
      /default credentials|could not load.*credentials/i.test(failure.message ?? '');
    console.error(access ? 'Firestore quota check: runtime IAM denied access.'
      : credentials ? 'Firestore quota check: runtime ADC were unavailable or rejected.'
      : 'Firestore quota check: database read failed.');
    process.exitCode = 1;
  } finally {
    await quota.close().catch(() => {});
    clearTimeout(timer);
  }
}
