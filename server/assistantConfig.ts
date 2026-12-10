export const assistantAuthProject = 'smakota2026-9ab79';
export const assistantAuthProjectNumber = '457979148570';
export const assistantQuotaProject = 'smakota-ai-quota';
export const assistantAuthDemoProject = 'demo-smakota';
export const assistantQuotaDemoProject = 'demo-smakota-quota';

export interface QuotaLimits { perUser: number; service: number; intervalMs: number; parallel: number }
export const freeLimits: Readonly<QuotaLimits> = { perUser: 5, service: 50, intervalMs: 5000, parallel: 4 };

const defaults = {
  GEMINI_MODEL: 'gemini-3.1-flash-lite',
  ASSISTANT_ENABLED: '0',
  ASSISTANT_RUN_DIAGNOSTICS: '1',
  ASSISTANT_QUOTA_BACKEND: 'firestore',
  ASSISTANT_AUTH_PROJECT_ID: assistantAuthProject,
  ASSISTANT_QUOTA_PROJECT_ID: assistantQuotaProject,
  ASSISTANT_USER_DAILY: String(freeLimits.perUser),
  ASSISTANT_SERVICE_DAILY: String(freeLimits.service),
  ASSISTANT_INTERVAL_MS: String(freeLimits.intervalMs),
  ASSISTANT_PARALLEL: String(freeLimits.parallel),
  ASSISTANT_FIRESTORE_TRANSPORT: 'grpc',
  ASSISTANT_AUTH_EMULATOR: '0',
};

type Setting = keyof typeof defaults;
export type SettingSource = 'environment' | 'default';
export type AuthKeySource = 'ASSISTANT_AUTH_API_KEY' | 'VITE_FIREBASE_API_KEY';
type Transport = 'grpc' | 'rest';

const toggle = (value: string) => value === '1' ? true : value === '0' ? false : undefined;
const webApiKey = /^AIza[\w-]{35}$/;

export function readAssistantConfig(env: NodeJS.ProcessEnv) {
  const sources: Partial<Record<Setting, SettingSource>> = {};
  const invalid: string[] = [];

  function setting<T>(name: Setting, parse: (value: string) => T | undefined, fallback = defaults[name]) {
    const value = env[name];
    sources[name] = value === undefined ? 'default' : 'environment';
    const parsed = parse(value ?? fallback);
    if (parsed === undefined) invalid.push(name);
    return parsed;
  }

  function count(name: Setting, min: number, max: number) {
    return setting(name, (value) => {
      if (!/^\d{1,7}$/.test(value)) return;
      const quantity = Number(value);
      if (quantity >= min && quantity <= max) return quantity;
    });
  }

  const enabled = setting('ASSISTANT_ENABLED', toggle);
  const diagnostics = setting('ASSISTANT_RUN_DIAGNOSTICS', toggle);
  const emulator = setting('ASSISTANT_AUTH_EMULATOR', (value) =>
    env.NODE_ENV === 'production' && value === '1' ? undefined : toggle(value));
  const expectedAuthProject = emulator ? assistantAuthDemoProject : assistantAuthProject;
  const expectedQuotaProject = emulator ? assistantQuotaDemoProject : assistantQuotaProject;
  const authProject = setting('ASSISTANT_AUTH_PROJECT_ID', (value) =>
    emulator !== undefined && value === expectedAuthProject ? value : undefined, expectedAuthProject);
  const quotaProject = setting('ASSISTANT_QUOTA_PROJECT_ID', (value) =>
    emulator !== undefined && value === expectedQuotaProject ? value : undefined, expectedQuotaProject);
  const firestore = setting('ASSISTANT_QUOTA_BACKEND', (value) => value === 'firestore' ? true : undefined);
  const transport = setting<Transport>('ASSISTANT_FIRESTORE_TRANSPORT', (value) =>
    value === 'grpc' || value === 'rest' ? value : undefined);
  const model = setting('GEMINI_MODEL', (value) => /^[a-z][a-z0-9.-]{1,70}$/.test(value) ? value : undefined);
  const perUser = count('ASSISTANT_USER_DAILY', 1, 500);
  const service = count('ASSISTANT_SERVICE_DAILY', 1, 100_000);
  const intervalMs = count('ASSISTANT_INTERVAL_MS', 1000, 60_000);
  const parallel = count('ASSISTANT_PARALLEL', 1, 20);
  const limits = perUser && service && intervalMs && parallel ? { perUser, service, intervalMs, parallel } : undefined;

  const authKeySource: AuthKeySource | undefined = env.ASSISTANT_AUTH_API_KEY !== undefined ? 'ASSISTANT_AUTH_API_KEY'
    : env.VITE_FIREBASE_API_KEY !== undefined ? 'VITE_FIREBASE_API_KEY' : undefined;
  const authKeyCandidate = authKeySource && env[authKeySource]?.trim();
  const wrongWebProject = authKeySource === 'VITE_FIREBASE_API_KEY' &&
    env.VITE_FIREBASE_PROJECT_ID !== undefined && env.VITE_FIREBASE_PROJECT_ID !== authProject;
  if (wrongWebProject) invalid.push('VITE_FIREBASE_PROJECT_ID');
  if (authKeySource && !webApiKey.test(authKeyCandidate ?? '')) invalid.push(authKeySource);
  const authApiKey = !wrongWebProject && webApiKey.test(authKeyCandidate ?? '') ? authKeyCandidate : undefined;
  const key = env.GEMINI_API_KEY?.trim() || undefined;
  if (key && (key === authKeyCandidate || key === env.VITE_FIREBASE_API_KEY?.trim())) invalid.push('GEMINI_API_KEY');

  const missing = [];
  if (!key) missing.push('GEMINI_API_KEY');
  if (!authKeySource) missing.push('ASSISTANT_AUTH_API_KEY or VITE_FIREBASE_API_KEY');

  return { enabled, diagnostics, emulator, model, key, authApiKey, authKeySource,
    authProject, quotaProject, firestore, transport, limits, sources, invalid, missing };
}
