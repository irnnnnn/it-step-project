export function assistantFirebaseProject(env: NodeJS.ProcessEnv) {
  return env.ASSISTANT_FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID;
}

export function createFirebaseVerifier(env: NodeJS.ProcessEnv) {
  const project = assistantFirebaseProject(env);
  const apiKey = env.ASSISTANT_FIREBASE_API_KEY || env.VITE_FIREBASE_API_KEY;
  const emulator = env.NODE_ENV !== 'production' && project === 'demo-smakota' && env.ASSISTANT_AUTH_EMULATOR === '1';
  if (!project || !apiKey || (project === 'demo-smakota' && !emulator)) return;
  const host = emulator ? 'http://127.0.0.1:9099/identitytoolkit.googleapis.com' : 'https://identitytoolkit.googleapis.com';
  return async (token: string) => {
    let claims: Record<string, unknown>;
    try { claims = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()); } catch { return null; }
    const uid = claims?.sub;
    if (claims?.aud !== project || claims.iss !== 'https://securetoken.google.com/' + project ||
        typeof uid !== 'string' || !uid.length || uid.length > 128) return null;
    const res = await fetch(`${host}/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: token }),
      signal: AbortSignal.timeout(5500),
    });
    if (res.status === 400 || res.status === 401 || res.status === 403) return null;
    if (!res.ok) throw new Error('auth-service');
    const data = await res.json() as { users?: { localId: string; disabled?: boolean; emailVerified?: boolean }[] };
    const account = data.users?.[0];
    return account?.localId === uid && !account.disabled && account.emailVerified ? uid : null;
  };
}
