// Safe diagnostics for multimodal Gemini requests (photo recognition now, AI receipts later).
// Every failure is reduced to a fixed code that says which stage failed and why, so the owner can find the cause in
// Cloud Run Logs. Logs carry only fixed codes, counts, sizes, durations and HTTP statuses: never photos, base64,
// tokens, API keys, user ids, product names or provider messages.
import { randomBytes } from 'node:crypto';

export type PhotoStage = 'input' | 'auth' | 'quota' | 'model' | 'validation';

/** The error word the browser receives. Each maps to its own message in Ukrainian and English. */
export type PhotoClientError =
  | 'auth' | 'auth-service' | 'disabled' | 'config' | 'quota' | 'rate' | 'quota-service' | 'provider-quota'
  | 'provider-unavailable' | 'model' | 'timeout' | 'response' | 'blocked' | 'unavailable';

export type PhotoCode =
  | 'ok' | 'replayed' | 'route_disabled' | 'input_invalid' | 'input_size' | 'input_format' | 'input_dimensions'
  | 'auth_missing' | 'auth_rejected' | 'auth_service_unavailable'
  | 'quota_backend_missing' | 'quota_backend_error' | 'quota_timeout' | 'quota_lease_short' | 'quota_daily' | 'quota_rate'
  | 'gemini_timeout' | 'gemini_quota' | 'gemini_rejected_request' | 'gemini_model_not_found' | 'gemini_access_denied'
  | 'gemini_unavailable' | 'gemini_network' | 'gemini_blocked' | 'gemini_error'
  | 'response_invalid_json' | 'response_truncated' | 'response_schema' | 'cancelled';

/** Google API status words that are safe to log (they never contain request data). */
const providerReasons = new Set(['INVALID_ARGUMENT', 'FAILED_PRECONDITION', 'OUT_OF_RANGE', 'UNAUTHENTICATED', 'PERMISSION_DENIED',
  'NOT_FOUND', 'RESOURCE_EXHAUSTED', 'CANCELLED', 'INTERNAL', 'UNKNOWN', 'UNAVAILABLE', 'DEADLINE_EXCEEDED']);

export interface ClassifiedFailure {
  stage: 'model' | 'validation';
  code: PhotoCode;
  httpStatus: number;
  error: PhotoClientError;
  upstreamStatus?: number;
  upstreamReason?: string;
  timeout?: true;
}

/** Reads the HTTP status and the Google status word of an SDK error without keeping its message. */
export function providerDetails(error: unknown): { status?: number; reason?: string } {
  const status = (error as { status?: unknown } | null)?.status;
  const numeric = typeof status === 'number' && Number.isInteger(status) && status >= 100 && status < 600 ? status : undefined;
  let reason: string | undefined;
  const message = error instanceof Error ? error.message : undefined;
  if (numeric && message && message.length < 20_000) {
    try {
      const word = (JSON.parse(message) as { error?: { status?: unknown } } | null)?.error?.status;
      if (typeof word === 'string' && providerReasons.has(word)) reason = word;
    } catch { /* Not the SDK's JSON message: keep only the number. */ }
  }
  return { status: numeric, reason };
}

/**
 * Classifies a failed model call or answer check. `timedOut` is true when the server's own deadline fired,
 * `disconnected` when the browser went away first.
 */
export function classifyRecognitionFailure(error: unknown, { timedOut, disconnected }: { timedOut: boolean; disconnected: boolean }): ClassifiedFailure {
  const reason = error instanceof Error ? error.message : undefined;
  if (disconnected) return { stage: 'model', code: 'cancelled', httpStatus: 499, error: 'unavailable' };
  if (timedOut) return { stage: 'model', code: 'gemini_timeout', httpStatus: 504, error: 'timeout', timeout: true };
  if (error instanceof SyntaxError) return { stage: 'validation', code: 'response_invalid_json', httpStatus: 502, error: 'response' };
  if (reason === 'max-tokens') return { stage: 'validation', code: 'response_truncated', httpStatus: 502, error: 'response' };
  if (reason === 'invalid') return { stage: 'validation', code: 'response_schema', httpStatus: 502, error: 'response' };
  if (reason === 'provider-blocked') return { stage: 'model', code: 'gemini_blocked', httpStatus: 422, error: 'blocked' };
  const { status, reason: word } = providerDetails(error);
  const upstream = { ...(status && { upstreamStatus: status }), ...(word && { upstreamReason: word }) };
  if (status === 429 || word === 'RESOURCE_EXHAUSTED') {
    return { stage: 'model', code: 'gemini_quota', httpStatus: 429, error: 'provider-quota', ...upstream };
  }
  if (status === 404 || word === 'NOT_FOUND') {
    return { stage: 'model', code: 'gemini_model_not_found', httpStatus: 502, error: 'model', ...upstream };
  }
  if (status === 401 || status === 403 || word === 'PERMISSION_DENIED' || word === 'UNAUTHENTICATED' || word === 'FAILED_PRECONDITION') {
    return { stage: 'model', code: 'gemini_access_denied', httpStatus: 503, error: 'config', ...upstream };
  }
  if (status === 400 || word === 'INVALID_ARGUMENT' || word === 'OUT_OF_RANGE') {
    return { stage: 'model', code: 'gemini_rejected_request', httpStatus: 502, error: 'model', ...upstream };
  }
  if (status === 408 || status === 504 || word === 'DEADLINE_EXCEEDED') {
    return { stage: 'model', code: 'gemini_timeout', httpStatus: 504, error: 'timeout', timeout: true, ...upstream };
  }
  if (status && status >= 500) return { stage: 'model', code: 'gemini_unavailable', httpStatus: 503, error: 'provider-unavailable', ...upstream };
  // No HTTP status: the connection to Gemini failed (DNS, TLS, reset) before an answer arrived.
  if (!status && error instanceof TypeError) return { stage: 'model', code: 'gemini_network', httpStatus: 503, error: 'provider-unavailable' };
  return { stage: 'model', code: 'gemini_error', httpStatus: 503, error: 'unavailable', ...upstream };
}

export interface PhotoStageEvent {
  event: 'pantry_photo_stage';
  severity: 'INFO' | 'WARNING' | 'ERROR';
  requestId: string;
  stage: PhotoStage;
  status: 'ok' | 'error';
  code: PhotoCode;
  durationMs: number;
  upstreamStatus?: number;
  upstreamReason?: string;
  timeout?: true;
  photos?: number;
  bytes?: number;
  items?: number;
  issues?: number;
  model?: string;
}

/** A short random id for one HTTP request. It is sent back in X-Request-Id and shown in the error message. */
export const newRequestId = () => randomBytes(6).toString('hex');

/** Times the stages of one request and writes one structured line per stage. */
export function stageTimer(requestId: string, emit: (event: PhotoStageEvent) => void) {
  let since = performance.now();
  return function stage(stage: PhotoStage, status: 'ok' | 'error', code: PhotoCode,
    extra: Omit<PhotoStageEvent, 'event' | 'severity' | 'requestId' | 'stage' | 'status' | 'code' | 'durationMs'> = {}) {
    const now = performance.now();
    const severity = status === 'ok' ? 'INFO' : code.startsWith('input') || code.startsWith('auth_') && code !== 'auth_service_unavailable'
      || code === 'quota_daily' || code === 'quota_rate' || code === 'cancelled' ? 'WARNING' : 'ERROR';
    emit({ event: 'pantry_photo_stage', severity, requestId, stage, status, code, durationMs: Math.round(now - since), ...extra });
    since = now;
  };
}
