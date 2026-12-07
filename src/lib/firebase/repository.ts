import type { Auth } from 'firebase/auth';
import {
  Timestamp, collection, doc, documentId, getDocFromCache, getDocFromServer, getDocsFromServer, limit, orderBy, query,
  runTransaction, serverTimestamp, startAfter, where, type DocumentSnapshot, type Firestore, type Transaction,
} from 'firebase/firestore';
import { asRecord } from '@/src/lib/localStorage';
import { isBoundedInteger } from '@/src/lib/domainValidation';
import { isMenuWeek } from '@/src/lib/menuWeeks';
import { isInventoryCommand, prepareInventoryCommand, type InventoryCommand } from './operations';
import { PAGE_LIMIT, USER_SCHEMA_VERSION, isDocumentKey, isOwnUid, isUserCollection, matchesUserDocument,
  type EditableCollection, type PagedCollection, type UserCollection, type UserPayload, type UserRecord } from './userSchema';

type Failure = 'signed-out' | 'invalid-data' | 'incompatible-data' | 'conflict' | 'operation-collision' | 'unavailable' | 'denied' | 'unknown';

export class UserDataError extends Error {
  constructor(readonly code: Failure) {
    super(`User data operation: ${code}`);
    this.name = 'UserDataError';
  }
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
    const code = asRecord(error).code;
    if (code === 'permission-denied' || code === 'unauthenticated') throw new UserDataError('denied');
    if (code === 'aborted') throw new UserDataError('conflict');
    if (code === 'unavailable' || code === 'deadline-exceeded' || code === 'resource-exhausted' ||
        code === 'cancelled') throw new UserDataError('unavailable');
    throw new UserDataError('unknown');
  }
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

  return {
    uid,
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
