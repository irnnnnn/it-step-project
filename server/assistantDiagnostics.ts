import { readAssistantConfig } from './assistantConfig';
import { checkQuotaTransaction, createQuotaFirestore, openFirestoreQuota } from './assistantQuotaFirestore';

export const diagnosticsTimeoutMs = 12_000;

function status(error: unknown) {
  const code = (error as { code?: string | number } | undefined)?.code;
  return code === 7 || code === 403 || code === 'PERMISSION_DENIED' || code === 'permission-denied' ? 'iam-denied' : 'unavailable';
}

export async function runAssistantDiagnostics(env: NodeJS.ProcessEnv, connect = createQuotaFirestore) {
  const config = readAssistantConfig(env);
  const result = {
    geminiKey: config.key ? 'present' : 'missing',
    model: config.validModel ? 'valid' : 'invalid',
    authProject: config.authProject ? 'valid' : 'invalid',
    authApiKey: config.authApiKey ? 'present' : 'missing',
    quotaProject: config.quotaProject ? 'valid' : 'invalid',
    quotaBackend: config.firestore ? 'valid' : 'invalid',
    adc: 'not-checked', quotaRead: 'not-checked', quotaTransaction: 'not-checked', ready: false,
  };
  const client = connect(env);
  if (!client) {
    result.adc = 'configuration-required';
    return result;
  }
  const { db, checkAdc } = client;
  const quota = openFirestoreQuota(db);
  try {
    try {
      if (checkAdc) await checkAdc();
      result.adc = checkAdc ? 'available' : 'emulated';
    } catch {
      result.adc = 'unavailable';
      return result;
    }
    try {
      await quota.check();
      result.quotaRead = 'ok';
    } catch (error) {
      result.quotaRead = status(error);
      return result;
    }
    try {
      await checkQuotaTransaction(db);
      result.quotaTransaction = 'ok';
    } catch (error) {
      result.quotaTransaction = status(error);
      return result;
    }
    result.ready = Boolean(config.key && config.validModel && config.authProject && config.authApiKey && config.quotaProject && config.firestore);
    return result;
  } finally { await quota.close().catch(() => {}); }
}
