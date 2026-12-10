export const assistantAuthProject = 'smakota2026-9ab79';
export const assistantQuotaProject = 'smakota-ai-quota';
export const assistantAuthDemoProject = 'demo-smakota';
export const assistantQuotaDemoProject = 'demo-smakota-quota';
const defaultModel = 'gemini-3.1-flash-lite';

export function readAssistantConfig(env: NodeJS.ProcessEnv) {
  const emulator = env.NODE_ENV !== 'production' && env.ASSISTANT_AUTH_EMULATOR === '1';
  // An emulator flag in production is a configuration error, even when both IDs are valid.
  const allowed = env.NODE_ENV !== 'production' || env.ASSISTANT_AUTH_EMULATOR !== '1';
  const authProject = emulator ? assistantAuthDemoProject : assistantAuthProject;
  const quotaProject = emulator ? assistantQuotaDemoProject : assistantQuotaProject;
  const model = env.GEMINI_MODEL?.trim() || defaultModel;
  const requestedTransport = env.ASSISTANT_FIRESTORE_TRANSPORT ?? 'grpc';
  const transport: 'grpc' | 'rest' | undefined = requestedTransport === 'grpc' || requestedTransport === 'rest' ? requestedTransport : undefined;
  return {
    emulator,
    model,
    validModel: /^[a-z][a-z0-9.-]{1,70}$/.test(model),
    key: env.GEMINI_API_KEY?.trim(),
    authApiKey: env.ASSISTANT_AUTH_API_KEY?.trim(),
    authProject: allowed && env.ASSISTANT_AUTH_PROJECT_ID === authProject ? authProject : undefined,
    quotaProject: allowed && env.ASSISTANT_QUOTA_PROJECT_ID === quotaProject ? quotaProject : undefined,
    firestore: env.ASSISTANT_QUOTA_BACKEND === 'firestore',
    transport,
  };
}
