import type { Auth } from 'firebase/auth';
import {
  Timestamp, collection, doc, documentId, getDocFromCache, getDocFromServer, getDocsFromServer, limit, onSnapshot, orderBy, query,
  runTransaction, serverTimestamp, startAfter, where, type DocumentSnapshot, type Firestore, type Transaction,
} from 'firebase/firestore';
import { asRecord } from '@/src/lib/localStorage';
import { isBoundedInteger } from '@/src/lib/domainValidation';
import { PERSONAL_COLLECTIONS } from '@/src/lib/accountOptions';
import { isMenuWeek } from '@/src/lib/menuWeeks';
import { isInventoryCommand, prepareInventoryCommand, stableDigest, type InventoryCommand } from './operations';
import type { MenuUndo } from '@/src/lib/mealPlan';
import { isMenuUndo, liveRecord, rebaseRecord, recordKey, sameRecord, sameStoredRecord, type RecordChange, type RecordResolution, type SyncRecord, type SyncRecordConflict } from './syncRecords';
import { ATOMIC_STOCK_LIMIT, PAGE_LIMIT, STOCK_BATCH_LIMIT, SYNC_COLLECTIONS, SIGNAL_COLLECTIONS, isSingletonCollection, signalCollection, type SignalCollection, type SyncCollection, USER_SCHEMA_VERSION, isDocumentKey, isOwnUid, isUserCollection, matchesUserDocument,
  type EditableCollection, type PagedCollection, type UserCollection, type UserPayload, type UserRecord } from './userSchema';

export type UserDataFailure = 'signed-out' | 'invalid-data' | 'incompatible-data' | 'conflict' | 'operation-collision' | 'review-required' | 'retryable' | 'pantry-queue-pending' | 'pantry-migration-pending' | 'pantry-migration-review' | 'unavailable' | 'resource-exhausted' | 'permission-denied' | 'storage' | 'unknown';

export class UserDataError extends Error {
  constructor(readonly code: UserDataFailure) {
    super(`User data operation: ${code}`);
    this.name = 'UserDataError';
  }
}

export class SyncConflictError extends UserDataError {
  constructor(readonly records: SyncRecordConflict[]) { super('conflict'); }
}

interface UserDocument<C extends UserCollection> {
  id: string;
  schemaVersion: typeof USER_SCHEMA_VERSION;
  revision: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  deleted: boolean;
  data: UserPayload<C>;
}

function decode<C extends UserCollection>(collection: C, snapshot: DocumentSnapshot): UserDocument<C> | null {
  if (!snapshot.exists()) return null;
  const value = asRecord(snapshot.data());
  if (Object.keys(value).length !== 6 || value.schemaVersion !== USER_SCHEMA_VERSION ||
      !isBoundedInteger(value.revision, 1, 2147483647) || !(value.createdAt instanceof Timestamp) ||
      !(value.updatedAt instanceof Timestamp) || typeof value.deleted !== 'boolean' ||
      !matchesUserDocument({ collection, id: snapshot.id, data: value.data } as UserRecord)) {
    throw new UserDataError('incompatible-data');
  }
  return { id: snapshot.id, ...value } as unknown as UserDocument<C>;
}

function requireRevision(current: { revision: number } | null, expected: number | null) {
  if ((current?.revision ?? null) !== expected) throw new UserDataError('conflict');
}

function envelope<C extends UserCollection>(data: UserPayload<C>, current: UserDocument<C> | null, deleted = false) {
  return {
    schemaVersion: USER_SCHEMA_VERSION, revision: (current?.revision ?? 0) + 1,
    createdAt: current?.createdAt ?? serverTimestamp(), updatedAt: serverTimestamp(), deleted, data,
  };
}

async function perform<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof UserDataError) throw error;
    throw new UserDataError(firebaseFailure(error));
  }
}

function firebaseFailure(error: unknown): UserDataFailure {
  const code = asRecord(error).code;
  if (code === 'permission-denied' || code === 'unauthenticated') return 'permission-denied';
  if (code === 'aborted') return 'retryable';
  if (code === 'resource-exhausted') return code;
  if (code === 'unavailable' || code === 'deadline-exceeded' || code === 'cancelled') return 'unavailable';
  return 'unknown';
}

function sameData(a: object, b: object) {
  const ordered = (value: object) => JSON.stringify(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)));
  return ordered(a) === ordered(b);
}

export function createUserRepository(db: Firestore, auth: Pick<Auth, 'currentUser'>) {
  const uid = auth.currentUser?.uid;
  if (!isOwnUid(uid)) throw new UserDataError('signed-out');
  const records = (name: UserCollection) => {
    if (!isUserCollection(name)) throw new UserDataError('invalid-data');
    return collection(db, 'users', uid, name);
  };
  const reference = (name: UserCollection, id: string) => {
    if (!isDocumentKey(name, id)) throw new UserDataError('invalid-data');
    return doc(records(name), id);
  };
  const guard = () => {
    if (auth.currentUser?.uid !== uid) throw new UserDataError('signed-out');
  };
  async function transact<T>(apply: (transaction: Transaction) => Promise<T>): Promise<T> {
    try {
      return await runTransaction(db, apply);
    } catch (error) {
      if (asRecord(error).code !== 'permission-denied') throw error;
      // Rules may reject a stale revision before Firestore reports a transaction conflict.
      // Re-read once to distinguish the conflict from a policy denial.
      guard();
      return runTransaction(db, apply);
    }
  }

  const syncRef = reference('syncSignals', 'main');

  return {
    uid,
    observeSync(onChange: (signal: SyncSignal | null) => void, failed: (code: UserDataFailure) => void) {
      guard();
      return onSnapshot(syncRef, { includeMetadataChanges: true }, (snapshot) => {
        if (auth.currentUser?.uid !== uid) return;
        if (snapshot.metadata.fromCache) { failed('unavailable'); return; }
        if (snapshot.metadata.hasPendingWrites) return;
        try {
          const doc = decode('syncSignals', snapshot);
          onChange(doc ? { revision: doc.revision, versions: doc.data.versions, time: cursor(doc.updatedAt) } : null);
        } catch { failed('incompatible-data'); }
      }, (error) => {
        if (auth.currentUser?.uid === uid) failed(firebaseFailure(error));
      });
    },
    readSignal() {
      return perform(async () => {
        guard();
        const doc = decode('syncSignals', await getDocFromServer(syncRef));
        guard();
        return doc ? { revision: doc.revision, versions: doc.data.versions, time: cursor(doc.updatedAt) } : null;
      });
    },
    readSyncChanges(name: SyncCollection, since?: SyncCursor, after?: { time: SyncCursor; id: string }) {
      return perform(async () => {
        guard();
        const singleton = isSingletonCollection(name);
        const snapshots = singleton ? [await getDocFromServer(reference(name, 'main'))] :
          (await getDocsFromServer(query(records(name), ...(since ? [where('updatedAt', '>=', stamp(since))] : []),
            orderBy('updatedAt'), orderBy(documentId()), ...(after ? [startAfter(stamp(after.time), after.id)] : []), limit(PAGE_LIMIT)))).docs;
        guard();
        const docs = snapshots.flatMap((snapshot) => { const doc = decode(name, snapshot); return doc ? [doc] : []; });
        const last = docs.at(-1);
        return {
          documents: PERSONAL_COLLECTIONS.some((collection) => collection === name) && !docs.length ? [{ key: recordKey({ collection: name, id: 'main' }), record: null, revision: null }]
            : docs.map((d) => ({ key: recordKey({ collection: name, id: d.id }), revision: d.revision,
            record: d.deleted ? null : liveRecord({ collection: name, id: d.id, data: d.data } as SyncRecord) })),
          next: !singleton && last && docs.length === PAGE_LIMIT ? { id: last.id, time: cursor(last.updatedAt) } : undefined,
        };
      });
    },
    applySync(changes: readonly RecordChange[], options: {
      operationId: string; kind: InventoryCommand['kind']; strictRevision?: number; strictVersions?: Partial<SyncSignal['versions']>;
      importing?: boolean; menuUndo?: MenuUndo; resolutions?: Record<string, RecordResolution>;
      stockRestores?: Record<string, number>; keepLocal?: boolean;
      claimedBeforeReceiptUpgrade?: boolean; pantryMigration?: true;
    }) {
      return perform(async () => {
        guard();
        if (!changes.length) return;
        if (changes.length > 400) throw new UserDataError('invalid-data');
        const ids = new Set<string>();
        for (const { before, after } of changes) {
          const record = after ?? before;
          if (!record || !SYNC_COLLECTIONS.includes(record.collection) || ids.has(recordKey(record)) ||
              [before, after].some((side) => side && (recordKey(side) !== recordKey(record) || !matchesUserDocument(side)))) {
            throw new UserDataError('invalid-data');
          }
          ids.add(recordKey(record));
        }

        // Receipt IDs follow the original command, including when part of it is already visible.
        const stockChanges = changes.filter(({ before, after }) => (after ?? before)?.collection === 'pantry');
        if (stockChanges.length > ATOMIC_STOCK_LIMIT) throw new UserDataError('invalid-data');
        const receipts = await Promise.all(Array.from({ length: Math.ceil(stockChanges.length / STOCK_BATCH_LIMIT) }, async (_, batch) => {
          const group = stockChanges.slice(batch * STOCK_BATCH_LIMIT, (batch + 1) * STOCK_BATCH_LIMIT);
          const sourceId = `${options.operationId}:${batch}`;
          const id = await stableDigest(JSON.stringify([options.kind, sourceId]));
          const fingerprint = await stableDigest(JSON.stringify(group.map(({ before, after }) => {
            const row = after ?? before!;
            const quantity = (record: SyncRecord | null) => record?.collection === 'pantry'
              ? [record.data.quantity, record.data.unit] : null;
            return [row.id, quantity(before), quantity(after)];
          }).sort(([a], [b]) => String(a).localeCompare(String(b)))));
          return { id, fingerprint, group, ref: reference('inventoryOperations', id) };
        }));

        const hasLotWrites = changes.some(({ before, after }) => ['pantryLots', 'cookingLotDeductions'].includes((after ?? before)!.collection));
        const lotReceipt = hasLotWrites && !options.pantryMigration ? {
          ref: reference('lotOperations', await stableDigest(JSON.stringify([options.kind, options.operationId]))),
          fingerprint: await stableDigest(JSON.stringify(changes)),
        } : null;
        return transact(async (tx) => {
          guard();
          const signal = decode('syncSignals', await tx.get(syncRef));
          if (lotReceipt) {
            const confirmed = decode('lotOperations', await tx.get(lotReceipt.ref));
            if (confirmed) {
              if (confirmed.data.kind !== options.kind || confirmed.data.fingerprint !== lotReceipt.fingerprint) {
                throw new UserDataError('operation-collision');
              }
              return signal?.revision ?? 0;
            }
          }
          const verified = await Promise.all(receipts.map(async (receipt) => ({
            ...receipt, existing: decode('inventoryOperations', await tx.get(receipt.ref)),
          })));
          if (verified.some(({ existing }) => existing)) {
            const keysMatch = (group: readonly RecordChange[], recorded: readonly string[]) =>
              group.length === recorded.length && group.every(({ before, after }) => recorded.includes((after ?? before)!.id));
            // Before PR 39, the same immutable receipt ID used a fingerprint containing previous revisions.
            // Those revisions aren't stored in old local drafts. A previously claimed draft can only acknowledge
            // a complete receipt set for the original operation ID, kind and ingredient groups.
            const confirmed = verified.every(({ existing, fingerprint, group }) =>
              existing?.data.kind === options.kind && (existing.data.fingerprint === fingerprint ||
                (options.claimedBeforeReceiptUpgrade && keysMatch(group, existing.data.stockIds))));
            if (confirmed) return signal?.revision ?? 0;
            throw new UserDataError('operation-collision');
          }
          // The checked purchase has the same lot identity on both devices, even if the
          // client operation IDs and draft timestamps differ. The lot and basket changes
          // were committed together. An archived lot still acknowledges that purchase.
          const purchaseIds = options.kind === 'purchase' ? changes.flatMap(({ before, after }) =>
            !before && after?.collection === 'pantryLots' && /^purchase-[a-f0-9]{64}$/.test(after.id) ? [after.id] : []) : [];
          const committedPurchases = new Map(await Promise.all(purchaseIds.map(async (id) =>
            [id, decode('pantryLots', await tx.get(reference('pantryLots', id)))] as const)));
          if (purchaseIds.length && purchaseIds.every((id) => committedPurchases.get(id))) return signal?.revision ?? 0;

          const candidates = await Promise.all(changes.map(async (change) => {
            const descriptor = (change.after ?? change.before)!;
            const key = recordKey(descriptor);
            const ref = reference(descriptor.collection, descriptor.id);
            const document = descriptor.collection === 'pantryLots' && committedPurchases.has(descriptor.id)
              ? committedPurchases.get(descriptor.id) ?? null : decode(descriptor.collection, await tx.get(ref));
            const cloud = document && !document.deleted
              ? liveRecord({ collection: descriptor.collection, id: descriptor.id, data: document.data } as SyncRecord) : null;
            const blockedRestore = Boolean(document && !cloud && change.after && (
              descriptor.collection === 'pantryLots' ||
              (descriptor.collection === 'menuEntries' && !isMenuUndo(descriptor, options.menuUndo)) ||
              (descriptor.collection === 'pantry' && (change.before || options.stockRestores?.[descriptor.id] !== document.revision))
            ));
            const resolution = options.resolutions?.[key];
            const optedCloud = resolution?.choice === 'cloud' && !resolution.cloud && resolution.fields.includes('$record');
            const conflict = (fields: string[]): SyncRecordConflict => ({ ...change, key, cloud, fields,
              ...(document && { updatedAt: document.updatedAt.toDate().toISOString() }), canKeepLocal: !blockedRestore });
            const write = (next: SyncRecord | null) => ({ ref, document, descriptor, cloud, next });
            if (options.importing && document && !sameRecord(change.after, cloud)) return { conflict: conflict(['$record']) };
            if (blockedRestore) {
              if (optedCloud || (descriptor.collection === 'menuEntries' && change.before && 'next' in rebaseRecord(change, cloud))) {
                return { write: write(null) };
              }
              return { conflict: conflict(['$record']) };
            }
            const result = rebaseRecord(change, cloud, options.keepLocal, resolution);
            return 'conflict' in result ? { conflict: conflict(result.fields) } : { write: write(result.next) };
          }));
          const conflicts = candidates.flatMap(({ conflict }) => conflict ? [conflict] : []);
          if (conflicts.length) throw new SyncConflictError(conflicts);
          const pending = candidates.flatMap(({ write }) => write && !sameStoredRecord(write.next, write.cloud) ? [write] : []);
          if (!pending.length) return signal?.revision ?? 0;

          if (options.strictRevision !== undefined && (signal?.revision ?? 0) !== options.strictRevision) throw new UserDataError('conflict');
          if (Object.entries(options.strictVersions ?? {}).some(([name, expected]) =>
            (signal?.data.versions[name as SignalCollection] ?? 0) !== expected)) throw new UserDataError('review-required');

          const stockReceipts = new Map<string, string>();
          for (const { id, group, fingerprint, ref } of verified) {
            const affected = group.map(({ before, after }) => (after ?? before)!.id);
            const stockIds = pending.filter(({ descriptor }) => descriptor.collection === 'pantry' && affected.includes(descriptor.id))
              .map(({ descriptor }) => descriptor.id);
            if (!stockIds.length) continue;
            stockIds.forEach((ingredient) => stockReceipts.set(ingredient, id));
            tx.set(ref, envelope<'inventoryOperations'>({ kind: options.kind, fingerprint, stockIds }, null));
          }
          guard();
          const versions = { ...(signal?.data.versions ?? emptyVersions()) };
          for (const { ref, document, descriptor, next } of pending) {
            if (descriptor.collection === 'pantry') {
              const data = next?.collection === 'pantry' ? next.data : { present: false, quantity: null, unit: null };
              tx.set(ref, envelope({ ...data, lastOperationId: stockReceipts.get(descriptor.id)! }, document));
            } else {
              tx.set(ref, envelope(next?.data ?? document!.data, document, next === null));
            }
          }
          if (lotReceipt) tx.set(lotReceipt.ref, envelope<'lotOperations'>({ kind: options.kind, fingerprint: lotReceipt.fingerprint }, null));
          for (const name of new Set(pending.map(({ descriptor }) => signalCollection(descriptor.collection)))) versions[name]++;
          const nextSignal = envelope<'syncSignals'>({ versions }, signal);
          tx.set(syncRef, nextSignal);
          return nextSignal.revision;
        });
      });
    },
    get<C extends UserCollection>(name: C, id: string) {
      return perform(async () => {
        guard();
        const snapshot = await getDocFromServer(reference(name, id));
        guard();
        return decode(name, snapshot);
      });
    },
    getCached<C extends UserCollection>(name: C, id: string) {
      return perform(async () => {
        guard();
        const snapshot = await getDocFromCache(reference(name, id));
        guard();
        return { source: 'cache' as const, record: decode(name, snapshot) };
      });
    },
    list<C extends PagedCollection>(name: C, options: { pageSize?: number; afterId?: string; week?: string } = {}) {
      return perform(async () => {
        guard();
        const { pageSize = PAGE_LIMIT, afterId, week } = options;
        if (!isBoundedInteger(pageSize, 1, PAGE_LIMIT) || (afterId !== undefined && !isDocumentKey(name, afterId)) ||
            (week !== undefined && ((!['menuEntries', 'shoppingItems'].includes(name)) || !isMenuWeek(week)))) {
          throw new UserDataError('invalid-data');
        }
        const visible = name === 'pantry' ? where('data.present', '==', true) : where('deleted', '==', false);
        const request = query(records(name), visible,
          ...(week ? [where('data.week', '==', week)] : []), orderBy(documentId()),
          ...(afterId ? [startAfter(afterId)] : []), limit(pageSize));
        const snapshots = (await getDocsFromServer(request)).docs;
        guard();
        return { records: snapshots.map((snapshot) => decode(name, snapshot)!),
          nextId: snapshots.length === pageSize ? snapshots.at(-1)!.id : null };
      });
    },
    save<C extends EditableCollection>(name: C, id: string, data: UserPayload<C>, expectedRevision: number | null) {
      return perform(async () => {
        guard();
        if ((name as UserCollection) === 'pantry' || (name as UserCollection) === 'inventoryOperations' ||
            !matchesUserDocument({ collection: name, id, data } as UserRecord)) throw new UserDataError('invalid-data');
        const payload = structuredClone(data);
        const ref = reference(name, id);
        return transact(async (tx) => {
          guard();
          const current = decode(name, await tx.get(ref));
          requireRevision(current, expectedRevision);
          guard();
          if (current && !current.deleted && sameData(current.data, payload)) return current.revision;
          const next = envelope(payload, current);
          tx.set(ref, next);
          return next.revision;
        });
      });
    },
    archive<C extends EditableCollection>(name: C, id: string, expectedRevision: number) {
      return perform(async () => {
        guard();
        if ((name as UserCollection) === 'pantry' || (name as UserCollection) === 'inventoryOperations') throw new UserDataError('invalid-data');
        const ref = reference(name, id);
        return transact(async (tx) => {
          guard();
          const current = decode(name, await tx.get(ref));
          if (!current) throw new UserDataError('conflict');
          requireRevision(current, expectedRevision);
          guard();
          if (current.deleted) return current.revision;
          const next = envelope(current.data, current, true);
          tx.set(ref, next);
          return next.revision;
        });
      });
    },
    commitInventory(command: InventoryCommand) {
      return perform(async () => {
        guard();
        if (!isInventoryCommand(command)) throw new UserDataError('invalid-data');
        const { id, fingerprint, kind, changes } = await prepareInventoryCommand(command);
        const receiptRef = reference('inventoryOperations', id);
        return transact(async (tx) => {
          guard();
          const receipt = decode('inventoryOperations', await tx.get(receiptRef));
          if (receipt) {
            guard();
            if (receipt.data.fingerprint !== fingerprint || receipt.data.kind !== kind) throw new UserDataError('operation-collision');
            return { id, status: 'already-applied' as const };
          }
          const stocks = await Promise.all(changes.map(async (change) => {
            const ref = reference('pantry', change.ingredientId);
            const current = decode('pantry', await tx.get(ref));
            requireRevision(current, change.expectedRevision);
            return { ref, current, stock: change.stock };
          }));
          guard();
          for (const { ref, current, stock } of stocks) {
            const data = { present: stock !== null, quantity: stock?.quantity ?? null, unit: stock?.unit ?? null, lastOperationId: id };
            tx.set(ref, envelope<'pantry'>(data, current));
          }
          tx.set(receiptRef, envelope<'inventoryOperations'>({ kind, fingerprint, stockIds: changes.map(({ ingredientId }) => ingredientId) }, null));
          return { id, status: 'applied' as const };
        });
      });
    },
  };
}

export type SyncCursor = { seconds: number; nanoseconds: number };
export interface SyncSignal { revision: number; versions: Record<SignalCollection, number>; time: SyncCursor }
const cursor = ({ seconds, nanoseconds }: Timestamp): SyncCursor => ({ seconds, nanoseconds });
const stamp = ({ seconds, nanoseconds }: SyncCursor) => new Timestamp(seconds, nanoseconds);
function emptyVersions() {
  return Object.fromEntries(SIGNAL_COLLECTIONS.map((name) => [name, 0])) as Record<SignalCollection, number>;
}
