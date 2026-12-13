import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { MAX_REQUEST_BYTES, readRequest, type AssistantRequest } from '@/src/lib/assistant/contract';
import { inferIntent } from '@/src/lib/assistant/food';
import { answerAssistant, type AnswerEvent, type Generate } from './assistantAnswer';
export { answerAssistant } from './assistantAnswer';
import { createFirebaseVerifier } from './assistantAuth';
import { readAssistantConfig } from './assistantConfig';
import { logAssistantDiagnostic, runAssistantDiagnostics } from './assistantDiagnostics';
import { createGeminiModel } from './assistantModel';
import { productionSecurityHeaders } from './securityHeaders';
import { generationTimeout, quotaOwner, type AssistantQuota, type QuotaDecision, type QuotaLimits } from './assistantQuotaPolicy';
import { createGeminiPhotoModel, type RecognizePhotos } from './pantryPhotoModel';
import { MAX_PHOTO_REQUEST_BYTES, readPhotoRecognition, readPhotoRequest, type PhotoRecognition } from '@/src/lib/pantryPhotos/contract';

type Verify = (token: string) => Promise<string | null>;
const quotaTimeout = 3000;

function quotaBackend(env: NodeJS.ProcessEnv, limits: QuotaLimits): Promise<AssistantQuota | undefined> {
  return import('./assistantQuotaFirestore').then(({ createQuotaFirestore, openFirestoreQuota }) => {
    const client = createQuotaFirestore(env);
    return client && openFirestoreQuota(client.db, limits);
  }).catch(() => undefined);
}

async function acquireBeforeDeadline(quota: AssistantQuota, uid: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      quota.acquire(uid),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('quota-timeout')), quotaTimeout); }),
    ]);
  } finally { clearTimeout(timer); }
}

type RequestOutcome = { outcome: 'provider_error' | 'provider_quota' | 'provider_blocked' | 'context_limit' |
  'invalid_response' | 'timeout' | 'cancelled' |
  'request_quota' | 'cooldown' | 'quota_unavailable' };
type PhotoOutcome = { outcome: RequestOutcome['outcome'] | 'ok' | 'replayed' | 'auth' | 'input'; items?: number };
export type PhotoEvent = { event: 'pantry_photo_request'; provider: 'gemini' | 'fixture'; durationMs: number; photos: number } & PhotoOutcome;
type Dependencies = { verify?: Verify; generate?: Generate; quota?: AssistantQuota; recognize?: RecognizePhotos;
  log?: (event: { event: 'assistant_request'; provider: 'gemini' | 'fixture'; durationMs: number;
    intent: AssistantRequest['intent'] } & (AnswerEvent | RequestOutcome)) => void;
  logPhoto?: (event: PhotoEvent) => void };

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
  router.post('/assistant', express.json({ limit: MAX_REQUEST_BYTES, strict: true, inflate: false }), async (req, res) => {
    if (req.get('sec-fetch-site') === 'cross-site') return res.status(403).json({ error: 'auth' });
    if (!verify || !generate || !quota) return res.status(503).json({ error: 'disabled' });
    const token = /^Bearer ([A-Za-z0-9._-]{20,8192})$/.exec(req.get('authorization') ?? '')?.[1];
    if (!token) return res.status(401).json({ error: 'auth' });
    let input: AssistantRequest;
    try { input = readRequest(req.body); } catch { return res.status(400).json({ error: 'input' }); }

    let uid: string | null;
    try { uid = await verify(token); } catch { return res.status(503).json({ error: 'unavailable' }); }
    if (!uid) return res.status(401).json({ error: 'auth' });
    const redact = (text: string) => text.replaceAll(token, '[removed]').replaceAll(uid, '[removed]')
      .replace(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi, '[email]')
      .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, '[token]');
    input.message = redact(input.message);
    input.history = input.history.map((turn) => ({ ...turn, text: redact(turn.text) }));
    if (res.destroyed) return;
    const started = performance.now();
    if (input.intent === 'ideas') input.intent = inferIntent(input.message);
    const report = (stage: AnswerEvent | RequestOutcome) => {
      const event = { event: 'assistant_request' as const, provider: overrides.generate ? 'fixture' as const : 'gemini' as const,
        durationMs: Math.round(performance.now() - started), intent: input.intent, ...stage };
      if (overrides.log) overrides.log(event);
      else if (!overrides.generate) console.info(JSON.stringify(event));
    };
    let lease: QuotaDecision;
    try {
      const backend = await quota;
      if (!backend) {
        report({ outcome: 'quota_unavailable' });
        return res.status(503).json({ error: 'disabled' });
      }
      lease = await acquireBeforeDeadline(backend, uid);
    } catch {
      report({ outcome: 'quota_unavailable' });
      if (!res.destroyed) return res.status(503).json({ error: 'unavailable' });
      return;
    }
    if (res.destroyed) return;
    if (lease.error) {
      report({ outcome: lease.error === 'quota' ? 'request_quota' : 'cooldown' });
      return res.status(429).json({ error: lease.error });
    }
    if (Date.now() + generationTimeout >= lease.expiresAt) {
      report({ outcome: 'quota_unavailable' });
      return res.status(503).json({ error: 'unavailable' });
    }
    const disconnect = new AbortController();
    res.once('close', () => disconnect.abort());
    const signal = AbortSignal.any([disconnect.signal, AbortSignal.timeout(generationTimeout)]);
    try {
      const data = await answerAssistant(input, generate, signal, report);
      if (!res.destroyed) res.json(data);
    } catch (error) {
      const status = (error as { status?: number } | undefined)?.status;
      const reason = error instanceof Error ? error.message : undefined;
      const invalid = error instanceof SyntaxError || reason === 'invalid';
      report({ outcome: res.destroyed ? 'cancelled' : signal.aborted ? 'timeout' : status === 429 ? 'provider_quota'
        : invalid ? 'invalid_response' : reason === 'provider-blocked' ? 'provider_blocked'
          : reason === 'context-limit' ? 'context_limit' : 'provider_error' });
      if (res.destroyed) return;
      res.status(status === 429 ? 429 : invalid ? 502 : 503).json({
        error: status === 429 ? 'provider-quota' : invalid ? 'response' : 'unavailable',
      });
    } finally {
      // Keep the lease through its deadline when the upstream outcome is unknown after cancellation.
      if (!signal.aborted) { try { await lease.release(); } catch { /* Deadline remains enforced. */ } }
    }
  });
  router.use('/assistant', (_req, res) => res.status(405).json({ error: 'input' }));

  // Grocery recognition on photos. It reuses the assistant's verifier, quota backend, Gemini key and model, so a
  // photo request counts against the same per-user and service limits and cannot run in parallel with a chat request.
  const recognize = verify ? overrides.recognize ?? (key && model && !overrides.generate ? createGeminiPhotoModel(key, model) : undefined) : undefined;
  const replays = new Map<string, { at: number; result: Promise<PhotoRecognition> }>();
  router.post('/pantry-photos', express.json({ limit: MAX_PHOTO_REQUEST_BYTES, strict: true, inflate: false }), async (req, res) => {
    const started = performance.now();
    const photos = Array.isArray(req.body?.images) ? Math.min(req.body.images.length, 9) : 0;
    const report = (stage: PhotoOutcome) => {
      // Only counts and fixed codes: never photos, names, tokens or user ids.
      const event: PhotoEvent = { event: 'pantry_photo_request', provider: overrides.recognize ? 'fixture' : 'gemini',
        durationMs: Math.round(performance.now() - started), photos, ...stage };
      if (overrides.logPhoto) overrides.logPhoto(event);
      else if (!overrides.recognize) console.info(JSON.stringify(event));
    };
    if (req.get('sec-fetch-site') === 'cross-site') return res.status(403).json({ error: 'auth' });
    if (!verify || !recognize || !quota) return res.status(503).json({ error: 'disabled' });
    const token = /^Bearer ([A-Za-z0-9._-]{20,8192})$/.exec(req.get('authorization') ?? '')?.[1];
    if (!token) return res.status(401).json({ error: 'auth' });
    const parsed = readPhotoRequest(req.body);
    if ('error' in parsed) { report({ outcome: 'input' }); return res.status(parsed.error === 'size' ? 413 : 400).json({ error: parsed.error }); }
    let uid: string | null;
    try { uid = await verify(token); } catch { return res.status(503).json({ error: 'unavailable' }); }
    if (!uid) { report({ outcome: 'auth' }); return res.status(401).json({ error: 'auth' }); }
    if (res.destroyed) return;

    const replayKey = quotaOwner(uid) + ':' + parsed.request.requestId;
    const now = Date.now();
    for (const [id, entry] of replays) if (now - entry.at > replayTtl) replays.delete(id);
    const previous = replays.get(replayKey);
    if (previous) {
      try {
        const result = await previous.result;
        report({ outcome: 'replayed', items: result.items.length });
        if (!res.destroyed) res.json(result);
      } catch {
        if (!res.destroyed) res.status(409).json({ error: 'rate' });
      }
      return;
    }

    let lease: QuotaDecision;
    try {
      const backend = await quota;
      if (!backend) { report({ outcome: 'quota_unavailable' }); return res.status(503).json({ error: 'disabled' }); }
      lease = await acquireBeforeDeadline(backend, uid);
    } catch {
      report({ outcome: 'quota_unavailable' });
      if (!res.destroyed) res.status(503).json({ error: 'unavailable' });
      return;
    }
    if (res.destroyed) return;
    if (lease.error) {
      report({ outcome: lease.error === 'quota' ? 'request_quota' : 'cooldown' });
      return res.status(429).json({ error: lease.error });
    }
    if (Date.now() + generationTimeout >= lease.expiresAt) {
      report({ outcome: 'quota_unavailable' });
      return res.status(503).json({ error: 'unavailable' });
    }
    const disconnect = new AbortController();
    res.once('close', () => disconnect.abort());
    const signal = AbortSignal.any([disconnect.signal, AbortSignal.timeout(generationTimeout)]);
    const { language, images } = parsed.request;
    const result = recognize({ language, images }, signal).then((raw) => readPhotoRecognition(raw, images.length));
    replays.set(replayKey, { at: now, result });
    while (replays.size > replayLimit) replays.delete(replays.keys().next().value!);
    try {
      const data = await result;
      report({ outcome: 'ok', items: data.items.length });
      if (!res.destroyed) res.json(data);
    } catch (error) {
      replays.delete(replayKey);
      const status = (error as { status?: number } | undefined)?.status;
      const reason = error instanceof Error ? error.message : undefined;
      const invalid = error instanceof SyntaxError || reason === 'invalid';
      report({ outcome: res.destroyed ? 'cancelled' : signal.aborted ? 'timeout' : status === 429 ? 'provider_quota'
        : invalid ? 'invalid_response' : reason === 'provider-blocked' ? 'provider_blocked' : 'provider_error' });
      if (res.destroyed) return;
      res.status(status === 429 ? 429 : invalid ? 502 : signal.aborted ? 504 : 503).json({
        error: status === 429 ? 'provider-quota' : invalid ? 'response' : reason === 'provider-blocked' ? 'blocked' : 'unavailable',
      });
    } finally {
      if (!signal.aborted) { try { await lease.release(); } catch { /* Deadline remains enforced. */ } }
    }
  });
  router.use('/pantry-photos', (_req, res) => res.status(405).json({ error: 'input' }));
  router.use((error: { type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    const large = error.type === 'entity.too.large';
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
