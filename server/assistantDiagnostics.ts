import { randomUUID } from 'node:crypto';
import type { Firestore } from '@google-cloud/firestore';
import { verifyAuthKeyProject } from './assistantAuth';
import { readAssistantConfig, type AuthKeySource, type SettingSource } from './assistantConfig';
import { DiagnosticFailure, safeDiagnosticError, type DiagnosticCode } from './assistantDiagnosticErrors';

const stages = {
  environment: 1000, runtime_controls: 1000, gemini_config: 1000, auth_project: 1000, quota_project: 1000,
  auth_api: 5000,
  adc_init: 10_000, adc_access_token: 14_000, firestore_sdk: 3000, firestore_api: 8000,
  document_read: 10_000, transaction: 16_000, document_delete: 8000, firestore_close: 2000,
};
type Stage = keyof typeof stages;
type Backend = typeof import('./assistantQuotaFirestore');

export const diagnosticsTimeoutMs = 60_000;
export interface DiagnosticEvent {
  event: 'assistant_diagnostics';
  severity: 'INFO' | 'WARNING';
  stage: Stage | 'readiness';
  status: 'ok' | 'error' | 'skipped';
  code: DiagnosticCode | 'OK' | 'DEPENDENCY_FAILED' | 'EMULATOR';
  durationMs: number;
  transport?: 'grpc' | 'rest';
  deadline?: 'stage' | 'overall';
  missing?: string[];
  invalid?: string[];
  sources?: Record<string, SettingSource>;
  authKeySource?: AuthKeySource;
  ready?: boolean;
  failedStage?: Stage;
}

export function logAssistantDiagnostic(event: DiagnosticEvent) {
  console.info(JSON.stringify(event));
}

interface DiagnosticOptions {
  emit?: (event: DiagnosticEvent) => void;
  loadBackend?: () => Promise<Backend>;
  checkAuthKey?: typeof verifyAuthKeyProject;
  timeoutMs?: number;
  stageTimeouts?: Partial<Record<Stage, number>>;
}

function configured(valid: unknown) {
  if (!valid) throw new DiagnosticFailure('CONFIG_INVALID');
}

export async function runAssistantDiagnostics(env: NodeJS.ProcessEnv, options: DiagnosticOptions = {}) {
  const { emit = logAssistantDiagnostic, loadBackend = () => import('./assistantQuotaFirestore'), checkAuthKey = verifyAuthKeyProject,
    timeoutMs = diagnosticsTimeoutMs, stageTimeouts } = options;
  const config = readAssistantConfig(env);
  const start = performance.now();
  const end = start + timeoutMs;
  const reported = new Set<Stage>();
  let failed: { stage: Stage; code: DiagnosticCode } | undefined;
  const duration = (since: number) => Math.round(performance.now() - since);

  function report(stage: Stage, item: Pick<DiagnosticEvent, 'status' | 'code' | 'durationMs' | 'deadline' | 'missing'>) {
    reported.add(stage);
    emit({ event: 'assistant_diagnostics', severity: item.status === 'error' ? 'WARNING' : 'INFO',
      stage, transport: stage === 'firestore_api' ? 'rest' : config.transport, ...item,
      ...(stage === 'environment' && { sources: config.sources, authKeySource: config.authKeySource }) });
  }

  async function step<T>(stage: Stage, operation: (signal: AbortSignal) => T | Promise<T>, missing?: string[]): Promise<T> {
    const since = performance.now();
    const limit = stageTimeouts?.[stage] ?? stages[stage];
    const remaining = end - since;
    const deadline = remaining <= limit ? 'overall' : 'stage';
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (remaining <= 0) throw new DiagnosticFailure('DEADLINE_EXCEEDED', 'overall');
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const error = new DiagnosticFailure('DEADLINE_EXCEEDED', deadline);
          reject(error);
          controller.abort(error);
        }, Math.min(limit, remaining));
      });
      const result = await Promise.race([Promise.resolve().then(() => operation(controller.signal)), timeout]);
      report(stage, { status: 'ok', code: 'OK', durationMs: duration(since) });
      return result;
    } catch (error) {
      const code = safeDiagnosticError(error, stage === 'adc_access_token');
      failed ??= { stage, code };
      report(stage, { status: 'error', code, durationMs: duration(since),
        deadline: error instanceof DiagnosticFailure ? error.deadline : undefined, missing: missing?.length ? missing : undefined });
      throw new DiagnosticFailure(code);
    } finally { clearTimeout(timer); }
  }

  const { missing, invalid } = config;
  await step('environment', () => configured(missing.length === 0), missing).catch(() => {});
  await step('runtime_controls', () => configured(config.enabled !== undefined && config.diagnostics !== undefined)).catch(() => {});
  await step('gemini_config', () => configured(config.key && config.model && !invalid.includes('GEMINI_API_KEY'))).catch(() => {});
  await step('auth_project', () => configured(config.authProject && config.authApiKey)).catch(() => {});
  await step('quota_project', () => configured(config.quotaProject && config.firestore && config.transport && config.limits)).catch(() => {});

  let db: Firestore | undefined;
  const authApiKey = config.authApiKey;
  if (!failed && authApiKey) {
    if (config.emulator) {
      report('auth_api', { status: 'skipped', code: 'EMULATOR', durationMs: 0 });
    } else {
      // A failed Auth API check must not hide an independent result for the quota project.
      await step('auth_api', (signal) => checkAuthKey(authApiKey, signal)).catch(() => {});
    }
    try {
      const { backend, identity } = await step('adc_init', async () => {
        const backend = await loadBackend();
        const identity = backend.initializeQuotaIdentity(env);
        if (!identity) throw new DiagnosticFailure('CONFIG_INVALID');
        return { backend, identity };
      });
      let accessToken: string | undefined;
      if (identity.emulator) {
        report('adc_access_token', { status: 'skipped', code: 'EMULATOR', durationMs: 0 });
      } else {
        accessToken = await step('adc_access_token', async () => {
          const token = await identity.auth.getAccessToken();
          if (!token) throw new DiagnosticFailure('ADC_UNAVAILABLE');
          return token;
        });
      }
      const firestore = await step('firestore_sdk', () => backend.createQuotaDb(identity));
      db = firestore;
      await step('firestore_api', (signal) => backend.probeQuotaApi(identity, accessToken, signal));
      const probe = await step('document_read', async () => {
        const ref = firestore.collection(backend.quotaCollection).doc('probe-' + randomUUID());
        if ((await ref.get()).exists) throw new DiagnosticFailure('UNKNOWN');
        return ref;
      });
      await step('transaction', (signal) => firestore.runTransaction(async (tx) => {
        const existing = await tx.get(probe);
        signal.throwIfAborted();
        if (existing.exists) throw new DiagnosticFailure('UNKNOWN');
        // Firestore commits both mutations atomically. A cancellation cannot leave a probe behind.
        tx.create(probe, { check: true });
        tx.delete(probe);
      }, { maxAttempts: 1 }));
      await step('document_delete', async () => {
        if ((await probe.get()).exists) throw new DiagnosticFailure('UNKNOWN');
      });
    } catch {
      // The failed stage has already emitted its safe result.
    } finally {
      const firestore = db;
      if (firestore) {
        if (performance.now() < end) {
          await step('firestore_close', () => firestore.terminate()).catch(() => {});
        } else {
          // Start release without delaying readiness after the overall deadline.
          void firestore.terminate().catch(() => {});
        }
      }
    }
  }

  for (const stage of Object.keys(stages) as Stage[]) {
    if (!reported.has(stage)) report(stage, { status: 'skipped', code: 'DEPENDENCY_FAILED', durationMs: 0 });
  }
  const ready = !failed;
  emit({ event: 'assistant_diagnostics', severity: ready ? 'INFO' : 'WARNING', stage: 'readiness',
    transport: config.transport, ready, status: ready ? 'ok' : 'error',
    code: failed?.code ?? 'OK', failedStage: failed?.stage, durationMs: duration(start),
    invalid: invalid.length ? invalid : undefined });
  return { ready, failedStage: failed?.stage, code: failed?.code ?? 'OK' };
}
