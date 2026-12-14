import { readPhotoRecognition, type PhotoMode, type PhotoRecognition, type PhotoType } from './contract';

export type RecognitionError =
  | 'offline' | 'auth' | 'auth-service' | 'disabled' | 'config' | 'quota' | 'rate' | 'quota-service' | 'provider-quota'
  | 'provider-unavailable' | 'model' | 'response' | 'unavailable' | 'timeout' | 'blocked'
  | 'size' | 'format' | 'dimensions' | 'input' | 'cancelled' | 'server' | 'connection';

/** Error words the server sends in its JSON body (see server/pantryPhotoDiagnostics.ts). */
const known: readonly RecognitionError[] = ['auth', 'auth-service', 'disabled', 'config', 'quota', 'rate', 'quota-service',
  'provider-quota', 'provider-unavailable', 'model', 'response', 'unavailable', 'timeout', 'blocked', 'size', 'format',
  'dimensions', 'input'];

/** Browser deadline. Longer than the server's 45 s model deadline, so the server's own timeout answer arrives first. */
export const RECOGNITION_CLIENT_TIMEOUT_MS = 60_000;

/** When the body is not the server's JSON (a proxy or platform error page), the HTTP status still tells a lot. */
export function errorForStatus(status: number): RecognitionError {
  if (status === 401 || status === 403) return 'auth';
  if (status === 404 || status === 405) return 'disabled';
  if (status === 413) return 'size';
  if (status === 429) return 'provider-quota';
  if (status === 408 || status === 504) return 'timeout';
  if (status >= 500) return 'server';
  return 'unavailable';
}

/** AbortSignal.any and AbortSignal.timeout are missing in Safari before 17.4 and 16.0; this works everywhere. */
function deadlineSignal(signal: AbortSignal, ms: number) {
  const controller = new AbortController();
  let expired = false;
  const timer = setTimeout(() => { expired = true; controller.abort(); }, ms);
  const stop = () => controller.abort();
  if (signal.aborted) controller.abort(); else signal.addEventListener('abort', stop, { once: true });
  return { signal: controller.signal, expired: () => expired,
    dispose: () => { clearTimeout(timer); signal.removeEventListener('abort', stop); } };
}

export type RecognitionOutcome =
  | { ok: true; data: PhotoRecognition; requestId?: string }
  | { ok: false; error: RecognitionError; requestId?: string };

/**
 * Sends prepared photos to the server. The request id is reused when the same photos are retried, so a lost
 * response is answered from the server's short replay memory instead of a second model call. The server's own
 * X-Request-Id comes back with every answer so the user can quote it and the owner can find it in the logs.
 */
export async function requestRecognition({ token, requestId, language, mode, images, signal }: {
  token: string; requestId: string; language: 'uk' | 'en'; mode: PhotoMode;
  images: { type: PhotoType; data: string }[]; signal: AbortSignal;
}): Promise<RecognitionOutcome> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return { ok: false, error: 'offline' };
  const deadline = deadlineSignal(signal, RECOGNITION_CLIENT_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch('/api/pantry-photos', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify({ requestId, language, mode, images }),
      signal: deadline.signal,
    });
  } catch {
    deadline.dispose();
    if (signal.aborted) return { ok: false, error: 'cancelled' };
    if (typeof navigator !== 'undefined' && !navigator.onLine) return { ok: false, error: 'offline' };
    // No answer at all: the browser's deadline, or the connection broke before the server answered.
    return { ok: false, error: deadline.expired() ? 'timeout' : 'connection' };
  }
  const serverId = response.headers.get('x-request-id') ?? undefined;
  const id = serverId && /^[a-f0-9]{12}$/.test(serverId) ? serverId : undefined;
  const body = await response.json().catch(() => null) as { error?: string } | null;
  deadline.dispose();
  if (!response.ok) {
    if (response.status === 413) return { ok: false, error: 'size', requestId: id };
    const error = body?.error as RecognitionError | undefined;
    return { ok: false, error: error && known.includes(error) ? error : errorForStatus(response.status), requestId: id };
  }
  try {
    return { ok: true, data: readPhotoRecognition(body, images.length), requestId: id };
  } catch {
    return { ok: false, error: 'response', requestId: id };
  }
}
