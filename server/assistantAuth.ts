import { verify } from 'node:crypto';
import { assistantAuthProject, assistantAuthProjectNumber, readAssistantConfig } from './assistantConfig';
import { DiagnosticFailure } from './assistantDiagnosticErrors';

const certificateUrl = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const authHost = 'https://identitytoolkit.googleapis.com';
const base64url = /^[A-Za-z0-9_-]+$/;

function jsonPart(part: string) {
  const value: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid-token');
  return value as Record<string, unknown>;
}

export async function verifyAuthKeyProject(apiKey: string, signal: AbortSignal, fetcher = fetch) {
  // The same endpoint is used by the Firebase Auth Web SDK. It returns the project bound to the key.
  const response = await fetcher(authHost + '/v1/projects', {
    headers: { 'x-goog-api-key': apiKey }, redirect: 'error', signal,
  });
  if (!response.ok) throw { status: response.status, error: (await response.json().catch(() => null))?.error };
  const data = await response.json() as { projectId?: string } | null;
  const projectId = data?.projectId;
  if (projectId !== assistantAuthProjectNumber && projectId !== assistantAuthProject) throw new DiagnosticFailure('CONFIG_INVALID');
}

export function createFirebaseVerifier(env: NodeJS.ProcessEnv, fetcher = fetch, clock = Date.now) {
  const { authProject, authApiKey: apiKey, emulator } = readAssistantConfig(env);
  if (!authProject || !apiKey) return;
  const host = emulator ? 'http://127.0.0.1:9099/identitytoolkit.googleapis.com' : authHost;
  let keyProject: Promise<void> | undefined;
  let cache: { keys: Map<string, string>; until: number } | undefined;
  let refresh: Promise<NonNullable<typeof cache>> | undefined;

  function keys() {
    if (cache && cache.until > clock()) return Promise.resolve(cache.keys);
    refresh ??= (async () => {
      const res = await fetcher(certificateUrl, { redirect: 'error', signal: AbortSignal.timeout(2000) });
      if (!res.ok) throw new Error('auth-certs');
      const data: Record<string, unknown> = await res.json();
      const entries = Object.entries(data).filter((entry): entry is [string, string] => typeof entry[1] === 'string');
      if (!entries.length) throw new Error('auth-certs');
      const maxAge = Number(/(?:^|,)\s*max-age=(\d+)/i.exec(res.headers.get('cache-control') ?? '')?.[1] ?? 0);
      const age = Number(res.headers.get('age') ?? 0) || 0;
      cache = { keys: new Map(entries), until: clock() + Math.max(0, Math.min(maxAge - age, 86_400)) * 1000 };
      return cache;
    })().finally(() => { refresh = undefined; });
    return refresh.then((result) => result.keys);
  }

  return async (token: string) => {
    const parts = token.split('.');
    if (parts.length !== 3 || token.length > 8192 || !base64url.test(parts[0]) || !base64url.test(parts[1])) return null;
    let header: Record<string, unknown>, claims: Record<string, unknown>;
    try { header = jsonPart(parts[0]); claims = jsonPart(parts[1]); } catch { return null; }
    const { sub: uid, exp, iat, auth_time: authTime } = claims;
    const now = Math.floor(clock() / 1000);
    if (claims.aud !== authProject || claims.iss !== 'https://securetoken.google.com/' + authProject ||
        typeof uid !== 'string' || !uid.trim() || uid.length > 128 ||
        typeof exp !== 'number' || !Number.isSafeInteger(exp) || exp <= now ||
        typeof iat !== 'number' || !Number.isSafeInteger(iat) || iat <= 0 || iat > now || exp <= iat ||
        typeof authTime !== 'number' || !Number.isSafeInteger(authTime) || authTime <= 0 || authTime > iat) return null;
    if (emulator) {
      if (header.alg !== 'none' || parts[2] !== '') return null;
    } else {
      if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !base64url.test(parts[2])) return null;
      const cert = (await keys()).get(header.kid);
      if (!cert || !verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), cert, Buffer.from(parts[2], 'base64url'))) return null;
    }

    // Verify the key's project before sending a user token. A key stays bound to its project.
    if (!emulator) {
      keyProject ??= verifyAuthKeyProject(apiKey, AbortSignal.timeout(3000), fetcher).catch((error) => {
        keyProject = undefined;
        throw error;
      });
      await keyProject;
    }
    // Identity Toolkit checks current account state using the main project's Web API key.
    const res = await fetcher(`${host}/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: token }),
      redirect: 'error', signal: AbortSignal.timeout(3000),
    });
    if (res.status === 400 || res.status === 401 || res.status === 403) return null;
    if (!res.ok) throw new Error('auth-service');
    const data = await res.json() as { users?: { localId: string; disabled?: boolean; emailVerified?: boolean }[] };
    const account = data.users?.[0];
    return account?.localId === uid && !account.disabled && account.emailVerified && exp > Math.floor(clock() / 1000) ? uid : null;
  };
}
