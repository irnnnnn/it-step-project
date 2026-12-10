import { randomUUID } from 'node:crypto';
import { Firestore } from '@google-cloud/firestore';
import { Compute, GoogleAuth, OAuth2Client } from 'google-auth-library';
import { readAssistantConfig } from './assistantConfig';
import { freeLimits, leaseDuration, quotaOwner, type QuotaDecision, type QuotaLimits } from './assistantQuotaPolicy';

export const quotaCollection = '_assistantQuota';
const dayMs = 86_400_000;
const retentionDays = 30;
const cleanupLimit = 100;

interface Daily { day: number; count: number }
interface Lease { owner: string; id: string; until: number }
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
    typeof lease.id !== 'string' || !/^[a-f0-9-]{36}$/.test(lease.id) || !numeric(lease.until))) throw new Error('invalid-quota-record');
  return { ...readDay(data), leases: data.leases };
}

function readUser(data?: Record<string, unknown>): User {
  if (!data) return { day: 0, count: 0, last: 0 };
  if (!numeric(data.last)) throw new Error('invalid-quota-record');
  return { ...readDay(data), last: data.last };
}

/** This identity is attached to the runtime. The target project is configured separately. */
export function initializeQuotaIdentity(env: NodeJS.ProcessEnv) {
  const { authProject, quotaProject, emulator, firestore, transport } = readAssistantConfig(env);
  if (!authProject || !quotaProject || !firestore || !transport) return;
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (env.FIRESTORE_EMULATOR_HOST && env.FIRESTORE_EMULATOR_HOST !== emulatorHost) return;
  if (emulator) {
    if (emulatorHost !== '127.0.0.1:8088') return;
    return { projectId: quotaProject, transport, emulator: true } as const;
  }
  if (emulatorHost || process.env.GOOGLE_APPLICATION_CREDENTIALS || env.GOOGLE_APPLICATION_CREDENTIALS) return;
  const auth = new GoogleAuth({
    projectId: quotaProject,
    authClient: new Compute({ scopes: ['https://www.googleapis.com/auth/datastore'] }),
  });
  return { projectId: quotaProject, transport, emulator: false, auth } as const;
}

export type QuotaIdentity = NonNullable<ReturnType<typeof initializeQuotaIdentity>>;

export function createQuotaDb(identity: QuotaIdentity) {
  const { projectId, transport } = identity;
  const preferRest = transport === 'rest';
  if (!identity.emulator) return new Firestore({ projectId, databaseId: '(default)', preferRest, auth: identity.auth });
  if (!preferRest) return new Firestore({ projectId, preferRest });
  // The SDK's REST fallback needs a credential even for the loopback emulator.
  // The emulator accepts this sentinel. Production never uses it.
  const local = new OAuth2Client();
  local.setCredentials({ access_token: 'owner' });
  return new Firestore({ projectId, preferRest, auth: new GoogleAuth({ projectId, authClient: local }) });
}

export function createQuotaFirestore(env: NodeJS.ProcessEnv) {
  const identity = initializeQuotaIdentity(env);
  return identity && { db: createQuotaDb(identity) };
}

export async function probeQuotaApi(identity: QuotaIdentity, token: string | undefined, signal: AbortSignal) {
  const database = `projects/${identity.projectId}/databases/(default)`;
  // The emulator implements the document API but does not expose GetDatabase metadata.
  const url = identity.emulator
    ? `http://127.0.0.1:8088/v1/${database}/documents:batchGet`
    : `https://firestore.googleapis.com/v1/${database}`;
  const headers = new Headers({ authorization: 'Bearer ' + (identity.emulator ? 'owner' : token) });
  if (identity.emulator) headers.set('content-type', 'application/json');
  const response = await fetch(url, {
    headers,
    ...(identity.emulator && { method: 'POST',
      body: JSON.stringify({ documents: [`${database}/documents/${quotaCollection}/probe-api`] }) }),
    redirect: 'error',
    signal,
  });
  if (response.ok) {
    // Discard database metadata after verifying that the API answered.
    await response.body?.cancel();
    return;
  }
  // Only the diagnostics classifier sees this payload. The logger emits fixed codes.
  throw { status: response.status, error: (await response.json().catch(() => null))?.error };
}

async function pruneInactiveUsers(db: Firestore, now: number) {
  const cutoff = now - retentionDays * dayMs;
  const docs = await db.collection(quotaCollection).where('last', '<', cutoff).limit(cleanupLimit).get();
  const refs = docs.docs.filter(({ id }) => /^user-[a-f0-9]{64}$/.test(id)).map(({ ref }) => ref);
  if (!refs.length) return;
  await db.runTransaction(async (tx) => {
    for (const doc of await tx.getAll(...refs)) {
      const data = doc.data();
      if (data && numeric(data.last) && data.last < cutoff && numeric(data.day) && data.day < Math.floor(now / dayMs)) {
        tx.delete(doc.ref);
      }
    }
  }, { maxAttempts: 3 });
}

export function openFirestoreQuota(db: Firestore, limits: QuotaLimits = freeLimits, clock = Date.now) {
  const serviceRef = db.collection(quotaCollection).doc('service');
  let cleanup: Promise<void> | undefined;

  async function acquire(uid: string): Promise<QuotaDecision> {
    const owner = quotaOwner(uid);
    const id = randomUUID();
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
      tx.set(serviceRef, { day, count: serviceCount + 1, leases: [...leases, { owner, id, until: expiresAt }] });
      tx.set(userRef, { day, count: userCount + 1, last: now });
      return { expiresAt, cleanupAt: service.day < day ? now : null };
    }, { maxAttempts: 4 });
    if (decision.error) return { error: decision.error };
    if (decision.cleanupAt !== null) {
      // Once per UTC day at the first reservation. Maintenance never changes admission.
      cleanup = pruneInactiveUsers(db, decision.cleanupAt).catch(() => {});
    }
    return {
      expiresAt: decision.expiresAt,
      async release() {
        await db.runTransaction(async (tx) => {
          const service = readService((await tx.get(serviceRef)).data());
          const active = service.leases.filter((lease) => lease.id !== id || lease.owner !== owner);
          if (active.length !== service.leases.length) tx.update(serviceRef, { leases: active });
        }, { maxAttempts: 3 });
      },
    };
  }

  return {
    acquire,
    async close() { await cleanup; await db.terminate(); },
  };
}
