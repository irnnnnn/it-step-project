import { createHash } from 'node:crypto';

export { freeLimits, type QuotaLimits } from './assistantConfig';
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
