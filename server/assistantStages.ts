// Safe per-stage diagnostics for the cooking assistant. One request id ties every line of a request together, is sent
// back in X-Request-Id and in error bodies, and is shown to the user, so the owner can find the exact request in
// Cloud Run Logs. Lines carry only fixed codes, counts, sizes, durations, the model name and Gemini's HTTP status,
// status word and sanitized message. Never API keys, tokens, user ids, the user's text, history or Gemini's answer.
import { classifyRecognitionFailure, type ClassifiedFailure } from './pantryPhotoDiagnostics';

export type AssistantStage = 'input' | 'auth' | 'quota' | 'context' | 'catalog' | 'model' | 'response' | 'validation' | 'result';

/** The error word the browser receives. Each has its own message in Ukrainian and English. */
export type AssistantClientError =
  | 'auth' | 'auth-service' | 'disabled' | 'config' | 'input' | 'quota' | 'rate' | 'quota-service' | 'provider-quota'
  | 'provider-unavailable' | 'model' | 'timeout' | 'response' | 'blocked' | 'unavailable';

export type AssistantCode =
  | 'ok' | 'route_disabled' | 'cross_site' | 'input_invalid' | 'auth_missing' | 'auth_rejected' | 'auth_service_unavailable'
  | 'quota_backend_missing' | 'quota_backend_error' | 'quota_timeout' | 'quota_lease_short' | 'quota_daily' | 'quota_rate'
  | 'context_limit' | 'gemini_timeout' | 'gemini_quota' | 'gemini_rejected_request' | 'gemini_model_not_found' | 'gemini_access_denied'
  | 'gemini_unavailable' | 'gemini_network' | 'gemini_blocked' | 'gemini_error'
  | 'response_invalid_json' | 'response_truncated' | 'response_schema' | 'optional_field_rejected'
  | 'local_plan_fallback' | 'cancelled';

export interface AssistantStageEvent {
  event: 'assistant_stage';
  severity: 'INFO' | 'WARNING' | 'ERROR';
  requestId: string;
  stage: AssistantStage;
  status: 'ok' | 'error';
  code: AssistantCode;
  durationMs: number;
  intent?: string;
  model?: string;
  attempt?: 'schema' | 'plain-json';
  schema?: 'full' | 'plan' | 'none';
  fallback?: true;
  requestBytes?: number;
  responseBytes?: number;
  maxOutputTokens?: number;
  finishReason?: string;
  outputTokens?: number;
  promptTokens?: number;
  thoughtTokens?: number;
  upstreamStatus?: number;
  upstreamReason?: string;
  upstreamMessage?: string;
  upstreamFields?: string[];
  timeout?: true;
  /** Counts only. */
  historyTurns?: number;
  pantryItems?: number;
  personalized?: boolean;
  candidates?: number;
  recipes?: number;
  substitutions?: number;
  draftIngredients?: number;
  catalog?: number;
  drafts?: number;
  fields?: string[];
}

export type StageExtra = Omit<AssistantStageEvent, 'event' | 'severity' | 'requestId' | 'stage' | 'status' | 'code' | 'durationMs'>;

const expected = new Set<AssistantCode>(['input_invalid', 'auth_missing', 'auth_rejected', 'cross_site', 'quota_daily', 'quota_rate',
  'cancelled', 'optional_field_rejected', 'local_plan_fallback']);

/** Times the stages of one request and writes one structured line per stage. */
export function assistantStageTimer(requestId: string, emit: (event: AssistantStageEvent) => void, base: StageExtra = {}) {
  let since = performance.now();
  return function stage(stage: AssistantStage, status: 'ok' | 'error', code: AssistantCode, extra: StageExtra = {}) {
    const now = performance.now();
    const severity = status === 'ok' ? 'INFO' : expected.has(code) ? 'WARNING' : 'ERROR';
    emit({ event: 'assistant_stage', severity, requestId, stage, status, code, durationMs: Math.round(now - since), ...base, ...extra });
    since = now;
  };
}

export interface AssistantFailure extends Omit<ClassifiedFailure, 'code' | 'error' | 'stage'> {
  stage: 'model' | 'response' | 'validation';
  code: AssistantCode;
  error: AssistantClientError;
}

/** Classifies a failed model call or answer check into a stage, a safe code, an HTTP status and the browser's error word. */
export function classifyAssistantFailure(error: unknown, state: { timedOut: boolean; disconnected: boolean }): AssistantFailure {
  if (error instanceof Error && error.message === 'context-limit') {
    return { stage: 'model', code: 'context_limit', httpStatus: 413, error: 'input' };
  }
  const failure = classifyRecognitionFailure(error, state);
  // JSON that could not be read or was cut off is a problem of the response; a well-formed reply that fails checks is validation.
  const stage = failure.code === 'response_invalid_json' || failure.code === 'response_truncated' ? 'response' : failure.stage;
  // Model failures share the photo route's codes; input codes never come out of a model call.
  return { ...failure, stage, code: failure.code as AssistantCode, error: failure.error as AssistantClientError };
}

/** Only the upstream facts of a failure, for a stage line. */
export function upstreamFacts(failure: Pick<ClassifiedFailure, 'upstreamStatus' | 'upstreamReason' | 'upstreamMessage' | 'upstreamFields' | 'timeout'>): StageExtra {
  return { ...(failure.upstreamStatus && { upstreamStatus: failure.upstreamStatus }),
    ...(failure.upstreamReason && { upstreamReason: failure.upstreamReason }),
    ...(failure.upstreamMessage && { upstreamMessage: failure.upstreamMessage }),
    ...(failure.upstreamFields && { upstreamFields: failure.upstreamFields }),
    ...(failure.timeout && { timeout: true as const }) };
}
