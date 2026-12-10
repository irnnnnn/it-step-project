import { randomUUID } from 'node:crypto';
import { Firestore } from '@google-cloud/firestore';
import { assistantFirebaseProject } from './assistantAuth';
import { freeLimits, leaseDuration, quotaOwner, type QuotaDecision, type QuotaLimits } from './assistantQuotaPolicy';

export const quotaCollection = '_assistantQuota';
const dayMs = 86_400_000;

interface Daily { day: number; count: number }
interface Lease { owner: string; token: string; until: number }
type Service = Daily & { leases: Lease[] };
type User = Daily & { last: number };

function numeric(field: unknown): field is number {
  return Number.isSafeInteger(field) && (field as number) >= 0;
}

function readDay(data: Record<string, unknown>): Daily {
  if (!numeric(data.day) || !numeric(data.count)) throw new Error('invalid-quota-record');
  return { day: data.day, count: data.count };
}

function readService(data?: Record<string, unknown>): Service {
  if (!data) return { day: 0, count: 0, leases: [] };
  if (!Array.isArray(data.leases) || data.leases.length > 20 || data.leases.some((lease) =>
    !lease || typeof lease.owner !== 'string' || !/^[a-f0-9]{64}$/.test(lease.owner) ||
    typeof lease.token !== 'string' || !/^[a-f0-9-]{36}$/.test(lease.token) || !numeric(lease.until))) throw new Error('invalid-quota-record');
  return { ...readDay(data), leases: data.leases };
}

function readUser(data?: Record<string, unknown>): User {
  if (!data) return { day: 0, count: 0, last: 0 };
  if (!numeric(data.last)) throw new Error('invalid-quota-record');
  return { ...readDay(data), last: data.last };
}

/** The Node SDK uses ADC. Deliberately target the same project as ID-token verification. */
export function createQuotaFirestore(env: NodeJS.ProcessEnv): Firestore | undefined {
  const projectId = assistantFirebaseProject(env);
  if (!projectId || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) return;
  // The SDK recognizes FIRESTORE_EMULATOR_HOST from the process, independently of the passed config.
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (env.FIRESTORE_EMULATOR_HOST && env.FIRESTORE_EMULATOR_HOST !== emulatorHost) return;
  if (emulatorHost || env.ASSISTANT_AUTH_EMULATOR === '1' || projectId === 'demo-smakota') {
    if (env.NODE_ENV === 'production' || projectId !== 'demo-smakota' ||
        emulatorHost !== '127.0.0.1:8088' || env.ASSISTANT_AUTH_EMULATOR !== '1') return;
  }
  return new Firestore({ projectId });
}

export function openFirestoreQuota(db: Firestore, limits: QuotaLimits = freeLimits, clock = Date.now) {
  const serviceRef = db.collection(quotaCollection).doc('service');

  async function acquire(uid: string): Promise<QuotaDecision> {
    const owner = quotaOwner(uid);
    const token = randomUUID();
    const userRef = db.collection(quotaCollection).doc('user-' + owner);
    const decision = await db.runTransaction(async (tx) => {
      const [serviceSnapshot, userSnapshot] = await tx.getAll(serviceRef, userRef);
      const service = readService(serviceSnapshot.data());
      const user = readUser(userSnapshot.data());
      const now = clock();
      // A server whose clock rolls backward cannot reset an already observed UTC day.
      const day = Math.max(Math.floor(now / dayMs), service.day, user.day);
      const serviceCount = service.day === day ? service.count : 0;
      const userCount = user.day === day ? user.count : 0;
      if (serviceCount >= limits.service || userCount >= limits.perUser) return { error: 'quota' } as const;
      const leases = service.leases.filter(({ until }) => until > now);
      if (leases.length >= limits.parallel || leases.some((lease) => lease.owner === owner) ||
          now - user.last < limits.intervalMs) return { error: 'rate' } as const;

      const expiresAt = now + leaseDuration;
      tx.set(serviceRef, { day, count: serviceCount + 1, leases: [...leases, { owner, token, until: expiresAt }] });
      tx.set(userRef, { day, count: userCount + 1, last: now });
      return { expiresAt };
    }, { maxAttempts: 4 });
    if (decision.error) return { error: decision.error };
    return {
      expiresAt: decision.expiresAt,
      async release() {
        await db.runTransaction(async (tx) => {
          const service = readService((await tx.get(serviceRef)).data());
          const active = service.leases.filter((lease) => lease.token !== token || lease.owner !== owner);
          if (active.length !== service.leases.length) tx.update(serviceRef, { leases: active });
        }, { maxAttempts: 3 });
      },
    };
  }

  return {
    acquire,
    async check() { await serviceRef.get(); },
    close: () => db.terminate(),
  };
}
