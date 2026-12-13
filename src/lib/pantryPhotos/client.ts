import { readPhotoRecognition, type PhotoMode, type PhotoRecognition, type PhotoType } from './contract';

export type RecognitionError =
  | 'offline' | 'auth' | 'disabled' | 'quota' | 'rate' | 'provider-quota' | 'response' | 'unavailable' | 'timeout' | 'blocked'
  | 'size' | 'format' | 'dimensions' | 'input' | 'cancelled';

const known: readonly RecognitionError[] = ['auth', 'disabled', 'quota', 'rate', 'provider-quota', 'response', 'unavailable', 'blocked',
  'size', 'format', 'dimensions', 'input'];

/**
 * Sends prepared photos to the server. The request id is reused when the same photos are retried, so a lost
 * response is answered from the server's short replay memory instead of a second model call.
 */
export async function requestRecognition({ token, requestId, language, mode, images, signal }: {
  token: string; requestId: string; language: 'uk' | 'en'; mode: PhotoMode;
  images: { type: PhotoType; data: string }[]; signal: AbortSignal;
}): Promise<{ ok: true; data: PhotoRecognition } | { ok: false; error: RecognitionError }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return { ok: false, error: 'offline' };
  let response: Response;
  try {
    response = await fetch('/api/pantry-photos', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify({ requestId, language, mode, images }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
    });
  } catch {
    if (signal.aborted) return { ok: false, error: 'cancelled' };
    return { ok: false, error: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'timeout' };
  }
  const body = await response.json().catch(() => null) as { error?: string } | null;
  if (!response.ok) {
    if (response.status === 413) return { ok: false, error: 'size' };
    if (response.status === 504) return { ok: false, error: 'timeout' };
    const error = body?.error as RecognitionError | undefined;
    return { ok: false, error: error && known.includes(error) ? error : response.status === 404 ? 'disabled' : 'unavailable' };
  }
  try {
    return { ok: true, data: readPhotoRecognition(body, images.length) };
  } catch {
    return { ok: false, error: 'response' };
  }
}
