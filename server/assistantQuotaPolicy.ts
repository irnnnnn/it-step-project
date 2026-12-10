import { createHash } from 'node:crypto';

export interface QuotaLimits { perUser: number; service: number; intervalMs: number; parallel: number }
export const freeLimits: QuotaLimits = { perUser: 5, service: 50, intervalMs: 5000, parallel: 4 };
export const leaseDuration = 65_000;
export const generationTimeout = 30_000;

type MaybePromise<T> = T | Promise<T>;
export type QuotaDecision =
  | { error: 'quota' | 'rate' }
  | { error?: undefined; expiresAt: number; release(): MaybePromise<void> };

export interface AssistantQuota {
  acquire(uid: string): MaybePromise<QuotaDecision>;
  close(): MaybePromise<void>;
}

export const quotaOwner = (uid: string) => createHash('sha256').update(uid).digest('hex');

const count = (raw: string | undefined, fallback: number, max: number) =>
  /^\d{1,7}$/.test(raw ?? '') ? Math.min(Number(raw), max) : fallback;

export function readQuotaLimits(env: NodeJS.ProcessEnv): QuotaLimits {
  return {
    perUser: count(env.ASSISTANT_USER_DAILY, freeLimits.perUser, 500),
    service: count(env.ASSISTANT_SERVICE_DAILY, freeLimits.service, 100_000),
    intervalMs: Math.max(1000, count(env.ASSISTANT_INTERVAL_MS, freeLimits.intervalMs, 60_000)),
    parallel: Math.max(1, count(env.ASSISTANT_PARALLEL, freeLimits.parallel, 20)),
  };
}
