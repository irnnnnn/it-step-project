import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { MAX_REQUEST_BYTES, readRequest, replyDrafts, type AssistantRequest } from '@/src/lib/assistant/contract';
import { inferIntent } from '@/src/lib/assistant/food';
import { answerAssistant, type AnswerEvent, type Generate } from './assistantAnswer';
export { answerAssistant } from './assistantAnswer';
import { createFirebaseVerifier } from './assistantAuth';
import { readAssistantConfig } from './assistantConfig';
import { logAssistantDiagnostic, runAssistantDiagnostics } from './assistantDiagnostics';
import { createGeminiModel } from './assistantModel';
import { assistantStageTimer, classifyAssistantFailure, upstreamFacts, type AssistantClientError, type AssistantCode,
  type AssistantStageEvent, type StageExtra } from './assistantStages';
import { productionSecurityHeaders } from './securityHeaders';
import { generationTimeout, quotaOwner, type AssistantQuota, type QuotaDecision, type QuotaLimits } from './assistantQuotaPolicy';
import { createGeminiPhotoModel, photoGenerationTimeout, type RecognizePhotos } from './pantryPhotoModel';
import { classifyRecognitionFailure, newRequestId, stageTimer, type PhotoCode, type PhotoStageEvent } from './pantryPhotoDiagnostics';
import { MAX_PHOTO_REQUEST_BYTES, readPhotoRecognition, readPhotoRequest, type PhotoRecognition } from '@/src/lib/pantryPhotos/contract';

type Verify = (token: string) => Promise<string | null>;

/** Optional separate model for photos. An invalid name disables only the photo route, never the assistant. */
export function readPhotoModel(env: NodeJS.ProcessEnv, fallback: string | undefined) {
  const value = env.GEMINI_PHOTO_MODEL?.trim();
  if (!value) return fallback;
  return /^[a-z][a-z0-9.-]{1,70}$/.test(value) ? value : undefined;
}
const quotaTimeout = 3000;

function quotaBackend(env: NodeJS.ProcessEnv, limits: QuotaLimits): Promise<AssistantQuota | undefined> {
  return import('./assistantQuotaFirestore').then(({ createQuotaFirestore, openFirestoreQuota }) => {
    const client = createQuotaFirestore(env);
    return client && openFirestoreQuota(client.db, limits);
  }).catch(() => undefined);
}

function withDeadline<T>(pending: Promise<T>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([pending, new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('quota-timeout')), ms);
  })]).finally(() => clearTimeout(timer));
}

async function acquireBeforeDeadline(quota: AssistantQuota, uid: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pending = Promise.resolve().then(() => quota.acquire(uid));
  try {
    return await Promise.race([
      pending,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('quota-timeout')), quotaTimeout); }),
    ]);
  } catch (error) {
    // The reservation may still commit after the deadline. Release it then, so a slow quota store cannot leave a
    // counted lease behind that blocks the next request with «rate» until the lease expires.
    if (error instanceof Error && error.message === 'quota-timeout') {
      void pending.then((late) => late.error ? undefined : late.release()).catch(() => {});
    }
    throw error;
  } finally { clearTimeout(timer); }
}

type RequestOutcome = { outcome: 'provider_error' | 'provider_quota' | 'provider_blocked' | 'context_limit' |
  'invalid_response' | 'timeout' | 'cancelled' |
  'request_quota' | 'cooldown' | 'quota_unavailable'; code?: AssistantCode; upstreamStatus?: number };
type PhotoOutcome = { outcome: RequestOutcome['outcome'] | 'ok' | 'replayed' | 'auth' | 'auth_service' | 'disabled' | 'input';
  code: PhotoCode; items?: number };
export type PhotoEvent = { event: 'pantry_photo_request'; provider: 'gemini' | 'fixture'; requestId: string; durationMs: number;
  photos: number } & PhotoOutcome;

/** The older summary outcome, kept for existing log queries, derived from the precise code. */
function outcomeFor(code: PhotoCode): PhotoOutcome['outcome'] {
  switch (code) {
    case 'cancelled': return 'cancelled';
    case 'gemini_timeout': return 'timeout';
    case 'gemini_quota': return 'provider_quota';
    case 'gemini_blocked': return 'provider_blocked';
    case 'response_invalid_json': case 'response_truncated': case 'response_schema': return 'invalid_response';
    default: return 'provider_error';
  }
}
type Dependencies = { verify?: Verify; generate?: Generate; quota?: AssistantQuota; recognize?: RecognizePhotos;
  log?: (event: { event: 'assistant_request'; provider: 'gemini' | 'fixture'; requestId: string; durationMs: number;
    intent: AssistantRequest['intent'] } & (AnswerEvent | RequestOutcome)) => void;
  logStage?: (event: AssistantStageEvent) => void;
  logPhoto?: (event: PhotoEvent) => void; logPhotoStage?: (event: PhotoStageEvent) => void;
  /** Tests only: a shorter model deadline. */ photoTimeoutMs?: number; assistantTimeoutMs?: number };

/** Results kept for a short time so a retried or repeated request with the same id never calls the model again. */
const replayTtl = 15 * 60_000;
const replayLimit = 200;

export function createAssistantRouter(env = process.env, overrides: Dependencies = {}) {
  const router = express.Router();
  const { key, model, enabled: requested, diagnostics, limits, invalid } = readAssistantConfig(env);
  const enabled = requested === true && diagnostics === false && invalid.length === 0;
  const verify = enabled ? overrides.verify ?? createFirebaseVerifier(env) : undefined;
  const generate = verify ? overrides.generate ?? (key && model ? createGeminiModel(key, model) : undefined) : undefined;
  const quota = generate && limits ? (overrides.quota ? Promise.resolve(overrides.quota) : quotaBackend(env, limits)) : undefined;
  router.use((_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    next();
  });
  const assistantTimeoutMs = overrides.assistantTimeoutMs ?? generationTimeout;
  const emitAssistantStage = (event: AssistantStageEvent) => {
    if (overrides.logStage) overrides.logStage(event);
    else if (!overrides.generate) console.info(JSON.stringify(event));
  };
  router.post('/assistant', (_req, res, next) => {
    // Assigned before the body is parsed, so every line of the request, even a rejected body, carries the same id.
    res.locals.assistantRequestId = newRequestId();
    res.set('X-Request-Id', res.locals.assistantRequestId);
    next();
  }, express.json({ limit: MAX_REQUEST_BYTES, strict: true, inflate: false }), async (req, res) => {
    const requestId: string = res.locals.assistantRequestId;
    const modelName = overrides.generate ? 'fixture' : model;
    const stage = assistantStageTimer(requestId, emitAssistantStage);
    const fail = (status: number, error: AssistantClientError) => res.status(status).json({ error, requestId });
    if (req.get('sec-fetch-site') === 'cross-site') {
      stage('auth', 'error', 'cross_site');
      return fail(403, 'auth');
    }
    if (!verify || !generate || !quota) {
      stage('auth', 'error', 'route_disabled');
      return fail(503, 'disabled');
    }
    const token = /^Bearer ([A-Za-z0-9._-]{20,8192})$/.exec(req.get('authorization') ?? '')?.[1];
    if (!token) {
      stage('auth', 'error', 'auth_missing');
      return fail(401, 'auth');
    }
    let input: AssistantRequest;
    try { input = readRequest(req.body); } catch {
      stage('input', 'error', 'input_invalid');
      return fail(400, 'input');
    }
    stage('input', 'ok', 'ok', { intent: input.intent, requestBytes: Number(req.get('content-length')) || undefined });

    let uid: string | null;
    try { uid = await verify(token); } catch {
      stage('auth', 'error', 'auth_service_unavailable');
      return res.destroyed ? undefined : fail(503, 'auth-service');
    }
    if (!uid) {
      stage('auth', 'error', 'auth_rejected');
      return fail(401, 'auth');
    }
    stage('auth', 'ok', 'ok');
    const redact = (text: string) => text.replaceAll(token, '[removed]').replaceAll(uid, '[removed]')
      .replace(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi, '[email]')
      .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, '[token]');
    input.message = redact(input.message);
    input.history = input.history.map((turn) => ({ ...turn, text: redact(turn.text) }));
    if (res.destroyed) return;
    const started = performance.now();
    if (input.intent === 'ideas') input.intent = inferIntent(input.message);
    const report = (outcome: AnswerEvent | RequestOutcome) => {
      const event = { event: 'assistant_request' as const, provider: overrides.generate ? 'fixture' as const : 'gemini' as const,
        requestId, durationMs: Math.round(performance.now() - started), intent: input.intent, ...outcome };
      if (overrides.log) overrides.log(event);
      else if (!overrides.generate) console.info(JSON.stringify(event));
    };
    let lease: QuotaDecision;
    try {
      // Opening the quota store (first request on a new instance) and the reservation share one deadline.
      const backend = await withDeadline(quota, quotaTimeout);
      if (!backend) {
        stage('quota', 'error', 'quota_backend_missing');
        report({ outcome: 'quota_unavailable' });
        return fail(503, 'config');
      }
      lease = await acquireBeforeDeadline(backend, uid);
    } catch (error) {
      const timedOut = error instanceof Error && error.message === 'quota-timeout';
      stage('quota', 'error', timedOut ? 'quota_timeout' : 'quota_backend_error', timedOut ? { timeout: true } : {});
      report({ outcome: 'quota_unavailable' });
      return res.destroyed ? undefined : fail(503, 'quota-service');
    }
    if (res.destroyed) return;
    if (lease.error) {
      stage('quota', 'error', lease.error === 'quota' ? 'quota_daily' : 'quota_rate');
      report({ outcome: lease.error === 'quota' ? 'request_quota' : 'cooldown' });
      return fail(429, lease.error);
    }
    if (Date.now() + assistantTimeoutMs >= lease.expiresAt) {
      stage('quota', 'error', 'quota_lease_short');
      report({ outcome: 'quota_unavailable' });
      return fail(503, 'quota-service');
    }
    stage('quota', 'ok', 'ok');
    const disconnect = new AbortController();
    res.once('close', () => { if (!res.writableFinished) disconnect.abort(); });
    const deadline = AbortSignal.timeout(assistantTimeoutMs);
    const signal = AbortSignal.any([disconnect.signal, deadline]);
    const facts: StageExtra = { model: modelName, intent: input.intent };
    try {
      const data = await answerAssistant(input, generate, signal, report, { stage, facts });
      stage('result', 'ok', 'ok', { catalog: data.recipeIds.length, drafts: replyDrafts(data).length });
      if (!res.destroyed) res.json(data);
    } catch (error) {
      const failure = classifyAssistantFailure(error, { timedOut: deadline.aborted, disconnected: disconnect.signal.aborted && !deadline.aborted });
      stage(failure.stage, 'error', failure.code, { ...facts, ...upstreamFacts(failure) });
      const outcome: RequestOutcome['outcome'] = failure.code === 'cancelled' ? 'cancelled' : failure.code === 'gemini_timeout' ? 'timeout'
        : failure.code === 'gemini_quota' ? 'provider_quota' : failure.code === 'gemini_blocked' ? 'provider_blocked'
          : failure.code === 'context_limit' ? 'context_limit' : failure.stage !== 'model' ? 'invalid_response' : 'provider_error';
      report({ outcome, code: failure.code, ...(failure.upstreamStatus && { upstreamStatus: failure.upstreamStatus }) });
      if (res.destroyed) return;
      fail(failure.httpStatus === 499 ? 503 : failure.httpStatus, failure.error);
    } finally {
      // Keep the lease through its deadline when the upstream outcome is unknown after cancellation.
      if (!signal.aborted) { try { await lease.release(); } catch { /* Deadline remains enforced. */ } }
    }
  });
  router.use('/assistant', (_req, res) => res.status(405).json({ error: 'input' }));

  // Grocery recognition on photos. It reuses the assistant's verifier, quota backend, Gemini key and model, so a
  // photo request counts against the same per-user and service limits and cannot run in parallel with a chat request.
  // Every stage writes one safe structured log line with the request id (see pantryPhotoDiagnostics.ts).
  // GEMINI_PHOTO_MODEL may name a separate multimodal model for photos; without it photos use GEMINI_MODEL.
  const photoModel = readPhotoModel(env, model);
  const recognize = verify ? overrides.recognize ?? (key && photoModel && !overrides.generate ? createGeminiPhotoModel(key, photoModel) : undefined) : undefined;
  const replays = new Map<string, { at: number; result: Promise<PhotoRecognition> }>();
  const photoTimeoutMs = overrides.photoTimeoutMs ?? photoGenerationTimeout;
  const emitStage = (event: PhotoStageEvent) => {
    if (overrides.logPhotoStage) overrides.logPhotoStage(event);
    else if (!overrides.recognize) console.info(JSON.stringify(event));
  };
  router.post('/pantry-photos', (req, res, next) => {
    // Assigned before the body is parsed, so even a rejected oversized body has an id in the logs.
    res.locals.photoRequestId = newRequestId();
    res.set('X-Request-Id', res.locals.photoRequestId);
    next();
  }, express.json({ limit: MAX_PHOTO_REQUEST_BYTES, strict: true, inflate: false }), async (req, res) => {
    const started = performance.now();
    const requestId: string = res.locals.photoRequestId;
    const photos = Array.isArray(req.body?.images) ? Math.min(req.body.images.length, 9) : 0;
    const stage = stageTimer(requestId, emitStage);
    const report = (outcome: PhotoOutcome) => {
      // Only counts and fixed codes: never photos, names, tokens or user ids.
      const event: PhotoEvent = { event: 'pantry_photo_request', provider: overrides.recognize ? 'fixture' : 'gemini',
        requestId, durationMs: Math.round(performance.now() - started), photos, ...outcome };
      if (overrides.logPhoto) overrides.logPhoto(event);
      else if (!overrides.recognize) console.info(JSON.stringify(event));
    };
    if (req.get('sec-fetch-site') === 'cross-site') {
      stage('auth', 'error', 'auth_rejected');
      report({ outcome: 'auth', code: 'auth_rejected' });
      return res.status(403).json({ error: 'auth' });
    }
    if (!verify || !recognize || !quota) {
      // ASSISTANT_ENABLED, ASSISTANT_RUN_DIAGNOSTICS, keys or the model are not configured for serving.
      stage('auth', 'error', 'route_disabled');
      report({ outcome: 'disabled', code: 'route_disabled' });
      return res.status(503).json({ error: 'disabled' });
    }
    const token = /^Bearer ([A-Za-z0-9._-]{20,8192})$/.exec(req.get('authorization') ?? '')?.[1];
    if (!token) {
      stage('auth', 'error', 'auth_missing');
      report({ outcome: 'auth', code: 'auth_missing' });
      return res.status(401).json({ error: 'auth' });
    }
    const parsed = readPhotoRequest(req.body);
    if ('error' in parsed) {
      const code = parsed.error === 'size' ? 'input_size' : parsed.error === 'format' ? 'input_format'
        : parsed.error === 'dimensions' ? 'input_dimensions' : 'input_invalid';
      stage('input', 'error', code, { photos });
      report({ outcome: 'input', code });
      return res.status(parsed.error === 'size' ? 413 : 400).json({ error: parsed.error });
    }
    const bytes = parsed.bytes.reduce((sum, item) => sum + item.length, 0);
    stage('input', 'ok', 'ok', { photos, bytes });
    let uid: string | null;
    try { uid = await verify(token); } catch {
      // Firebase Auth certificates, the API key check or Identity Toolkit did not answer.
      stage('auth', 'error', 'auth_service_unavailable');
      report({ outcome: 'auth_service', code: 'auth_service_unavailable' });
      if (!res.destroyed) res.status(503).json({ error: 'auth-service' });
      return;
    }
    if (!uid) {
      stage('auth', 'error', 'auth_rejected');
      report({ outcome: 'auth', code: 'auth_rejected' });
      return res.status(401).json({ error: 'auth' });
    }
    stage('auth', 'ok', 'ok');
    if (res.destroyed) return;

    const replayKey = quotaOwner(uid) + ':' + parsed.request.requestId;
    const now = Date.now();
    for (const [id, entry] of replays) if (now - entry.at > replayTtl) replays.delete(id);
    const previous = replays.get(replayKey);
    if (previous) {
      try {
        const result = await previous.result;
        report({ outcome: 'replayed', code: 'replayed', items: result.items.length });
        if (!res.destroyed) res.json(result);
      } catch {
        report({ outcome: 'cooldown', code: 'quota_rate' });
        if (!res.destroyed) res.status(409).json({ error: 'rate' });
      }
      return;
    }

    let lease: QuotaDecision;
    try {
      const backend = await quota;
      if (!backend) {
        // The quota store could not be opened: ADC identity or project settings (server configuration).
        stage('quota', 'error', 'quota_backend_missing');
        report({ outcome: 'quota_unavailable', code: 'quota_backend_missing' });
        return res.status(503).json({ error: 'config' });
      }
      lease = await acquireBeforeDeadline(backend, uid);
    } catch (error) {
      const timedOut = error instanceof Error && error.message === 'quota-timeout';
      const code = timedOut ? 'quota_timeout' : 'quota_backend_error';
      const upstreamStatus = (error as { status?: unknown } | null)?.status;
      stage('quota', 'error', code, { ...(timedOut && { timeout: true as const }),
        ...(typeof upstreamStatus === 'number' && Number.isInteger(upstreamStatus) && { upstreamStatus }) });
      report({ outcome: 'quota_unavailable', code });
      if (!res.destroyed) res.status(503).json({ error: 'quota-service' });
      return;
    }
    if (res.destroyed) return;
    if (lease.error) {
      const code = lease.error === 'quota' ? 'quota_daily' : 'quota_rate';
      stage('quota', 'error', code);
      report({ outcome: lease.error === 'quota' ? 'request_quota' : 'cooldown', code });
      return res.status(429).json({ error: lease.error });
    }
    if (Date.now() + photoTimeoutMs >= lease.expiresAt) {
      stage('quota', 'error', 'quota_lease_short');
      report({ outcome: 'quota_unavailable', code: 'quota_lease_short' });
      return res.status(503).json({ error: 'quota-service' });
    }
    stage('quota', 'ok', 'ok');
    const disconnect = new AbortController();
    res.once('close', () => { if (!res.writableFinished) disconnect.abort(); });
    const deadline = AbortSignal.timeout(photoTimeoutMs);
    const signal = AbortSignal.any([disconnect.signal, deadline]);
    const { language, images } = parsed.request;
    const modelName = overrides.recognize ? 'fixture' : photoModel;
    // Safe request facts for every model log line: MIME types and byte sizes, never the photos.
    const sent = { model: modelName, mimeTypes: images.map(({ type }) => type), photoBytes: parsed.bytes.map((item) => item.length) };
    let answered = false;
    let attempt: 'schema' | 'plain-json' = 'schema';
    const result = recognize({ language, images }, signal, { onFallback: (error) => {
      // The first request was rejected with INVALID_ARGUMENT. Log exactly what Gemini said, then one plain JSON request follows.
      const rejected = classifyRecognitionFailure(error, { timedOut: false, disconnected: false });
      stage('model', 'error', rejected.code, { ...sent, attempt: 'schema', fallback: true,
        ...(rejected.upstreamStatus && { upstreamStatus: rejected.upstreamStatus }),
        ...(rejected.upstreamReason && { upstreamReason: rejected.upstreamReason }),
        ...(rejected.upstreamMessage && { upstreamMessage: rejected.upstreamMessage }),
        ...(rejected.upstreamFields && { upstreamFields: rejected.upstreamFields }) });
      attempt = 'plain-json';
    } }).then((raw) => {
      answered = true;
      stage('model', 'ok', 'ok', { ...sent, attempt });
      return readPhotoRecognition(raw, images.length);
    });
    replays.set(replayKey, { at: now, result });
    while (replays.size > replayLimit) replays.delete(replays.keys().next().value!);
    try {
      const data = await result;
      stage('validation', 'ok', 'ok', { items: data.items.length, issues: data.issues.length });
      report({ outcome: 'ok', code: 'ok', items: data.items.length });
      if (!res.destroyed) res.json(data);
    } catch (error) {
      replays.delete(replayKey);
      const failure = classifyRecognitionFailure(error, {
        timedOut: !answered && deadline.aborted, disconnected: !answered && disconnect.signal.aborted && !deadline.aborted,
      });
      // A failure after the model answered is always a check of the answer, whatever the error type.
      const failedStage = answered ? 'validation' : failure.stage;
      stage(failedStage, 'error', failure.code, { ...sent, attempt,
        ...(failure.upstreamStatus && { upstreamStatus: failure.upstreamStatus }),
        ...(failure.upstreamReason && { upstreamReason: failure.upstreamReason }),
        ...(failure.upstreamMessage && { upstreamMessage: failure.upstreamMessage }),
        ...(failure.upstreamFields && { upstreamFields: failure.upstreamFields }), ...(failure.timeout && { timeout: true as const }) });
      report({ outcome: outcomeFor(failure.code), code: failure.code });
      if (res.destroyed) return;
      res.status(failure.httpStatus).json({ error: failure.error });
    } finally {
      if (!signal.aborted) { try { await lease.release(); } catch { /* Deadline remains enforced. */ } }
    }
  });
  router.use('/pantry-photos', (_req, res) => res.status(405).json({ error: 'input' }));
  router.use((error: { type?: string }, req: Request, res: Response, _next: NextFunction) => {
    const large = error.type === 'entity.too.large';
    if (req.path === '/pantry-photos' && typeof res.locals.photoRequestId === 'string') {
      const code = large ? 'input_size' : 'input_invalid';
      stageTimer(res.locals.photoRequestId, emitStage)('input', 'error', code);
      const event: PhotoEvent = { event: 'pantry_photo_request', provider: overrides.recognize ? 'fixture' : 'gemini',
        requestId: res.locals.photoRequestId, durationMs: 0, photos: 0, outcome: 'input', code };
      if (overrides.logPhoto) overrides.logPhoto(event);
      else if (!overrides.recognize) console.info(JSON.stringify(event));
    }
    if (req.path === '/assistant' && typeof res.locals.assistantRequestId === 'string') {
      assistantStageTimer(res.locals.assistantRequestId, emitAssistantStage)('input', 'error', 'input_invalid');
      return res.status(large ? 413 : 400).json({ error: 'input', requestId: res.locals.assistantRequestId });
    }
    res.status(large ? 413 : 400).json({ error: 'input' });
  });
  return { router, close: () => {
    if (!overrides.quota) void quota?.then((backend) => backend?.close()).catch(() => {});
  } };
}

export function createAssistantApp(env = process.env, overrides: Dependencies = {}) {
  const app = express();
  const config = readAssistantConfig(env);
  const diagnostics = config.diagnostics !== false || config.invalid.length ? runAssistantDiagnostics(env).catch(() => {
    logAssistantDiagnostic({ event: 'assistant_diagnostics', severity: 'WARNING', stage: 'readiness',
      status: 'error', code: 'UNKNOWN', ready: false, durationMs: 0 });
  }) : undefined;
  app.disable('x-powered-by');
  if (env.NODE_ENV === 'production') {
    app.set('env', 'production');
    app.use(productionSecurityHeaders(env));
  }
  const { router, close } = createAssistantRouter(env, overrides);
  app.use('/api', router);
  app.use('/api', (_req, res) => res.sendStatus(404));
  return { app, close, diagnostics };
}
