import type { GoogleAuth } from 'google-auth-library';

type FirestoreValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

type RestDocument = { name: string; fields?: Record<string, FirestoreValue>; updateTime?: string };
type RestWrite = {
  update?: { name: string; fields: Record<string, FirestoreValue> };
  delete?: string;
  updateMask?: { fieldPaths: string[] };
  currentDocument?: { exists?: boolean };
};

export interface RestDocSnapshot {
  id: string;
  ref: RestDocRef;
  exists: boolean;
  data(): Record<string, unknown> | undefined;
}

export interface RestDocRef {
  id: string;
  path: string;
  get(): Promise<RestDocSnapshot>;
  set(data: Record<string, unknown>): Promise<void>;
  delete(): Promise<void>;
}

export interface RestQuerySnapshot {
  docs: RestDocSnapshot[];
  size: number;
}

export interface RestQuery {
  where(field: string, op: '<' | '<=' | '==' | '>=' | '>', value: unknown): RestQuery;
  limit(count: number): RestQuery;
  get(): Promise<RestQuerySnapshot>;
}

export interface RestCollectionRef extends RestQuery {
  id: string;
  path: string;
  doc(id: string): RestDocRef;
}

export interface RestTransaction {
  get(ref: RestDocRef): Promise<RestDocSnapshot>;
  getAll(...refs: RestDocRef[]): Promise<RestDocSnapshot[]>;
  set(ref: RestDocRef, data: Record<string, unknown>): RestTransaction;
  update(ref: RestDocRef, data: Record<string, unknown>): RestTransaction;
  create(ref: RestDocRef, data: Record<string, unknown>): RestTransaction;
  delete(ref: RestDocRef): RestTransaction;
}

export interface RestFirestore {
  collection(collectionPath: string): RestCollectionRef;
  doc(documentPath: string): RestDocRef;
  getAll(...refs: RestDocRef[]): Promise<RestDocSnapshot[]>;
  runTransaction<T>(fn: (tx: RestTransaction) => Promise<T>, options?: { maxAttempts?: number }): Promise<T>;
  recursiveDelete(collectionRef: RestCollectionRef): Promise<void>;
  terminate(): Promise<void>;
}

const apiStatusToGrpcCode: Record<string, number> = {
  DEADLINE_EXCEEDED: 4,
  NOT_FOUND: 5,
  ALREADY_EXISTS: 6,
  PERMISSION_DENIED: 7,
  FAILED_PRECONDITION: 9,
  ABORTED: 10,
  UNAVAILABLE: 14,
  UNAUTHENTICATED: 16,
};

const queryOpMap: Record<'<' | '<=' | '==' | '>=' | '>', string> = {
  '<': 'LESS_THAN',
  '<=': 'LESS_THAN_OR_EQUAL',
  '==': 'EQUAL',
  '>=': 'GREATER_THAN_OR_EQUAL',
  '>': 'GREATER_THAN',
};

function encodeValue(value: unknown): FirestoreValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === 'object') {
    return { mapValue: { fields: encodeFields(value as Record<string, unknown>) } };
  }
  throw new TypeError(`Unsupported Firestore value type: ${typeof value}`);
}

function encodeFields(data: Record<string, unknown>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) fields[key] = encodeValue(value);
  }
  return fields;
}

function decodeValue(value: FirestoreValue): unknown {
  if ('nullValue' in value) return null;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('stringValue' in value) return value.stringValue;
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(decodeValue);
  if ('mapValue' in value) return decodeFields(value.mapValue.fields);
  return undefined;
}

function decodeFields(fields?: Record<string, FirestoreValue>): Record<string, unknown> {
  if (!fields) return {};
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    result[key] = decodeValue(value);
  }
  return result;
}

function makeSnapshot(ref: RestDocRef, doc?: RestDocument): RestDocSnapshot {
  if (!doc) return { id: ref.id, ref, exists: false, data: () => undefined };
  const decoded = decodeFields(doc.fields);
  return { id: ref.id, ref, exists: true, data: () => structuredClone(decoded) };
}

class FirestoreRestError extends Error {
  readonly status: number;
  readonly error?: { status?: string; message?: string; details?: unknown[] };
  readonly code?: number;
  readonly details?: string;
  constructor(status: number, error?: { status?: string; message?: string; details?: unknown[] }) {
    super(error?.message ?? `Firestore REST error (${status})`);
    this.status = status;
    this.error = error;
    this.code = error?.status ? apiStatusToGrpcCode[error.status] : undefined;
    this.details = error?.message;
  }
}

export function createRestFirestore(options: {
  projectId: string;
  emulator: boolean;
  auth?: GoogleAuth;
  /** Upper bound for one HTTP call. The old SDK had per-call deadlines; without one a stalled call would hang. */
  requestTimeoutMs?: number;
}): RestFirestore {
  const requestTimeoutMs = options.requestTimeoutMs ?? 10_000;
  const host = options.emulator ? `http://${process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8088'}` : 'https://firestore.googleapis.com';
  const dbPath = `projects/${options.projectId}/databases/(default)`;
  const documentsBase = `${dbPath}/documents`;
  const inflight = new Set<AbortController>();
  let terminated = false;

  async function authHeader(): Promise<string> {
    if (options.emulator) return 'Bearer owner';
    const token = await options.auth?.getAccessToken();
    if (!token) throw new FirestoreRestError(401, { status: 'UNAUTHENTICATED', message: 'Missing ADC access token' });
    return `Bearer ${token}`;
  }

  async function request<T>(urlPath: string, init: RequestInit = {}): Promise<T> {
    if (terminated) throw new FirestoreRestError(14, { status: 'UNAVAILABLE', message: 'Firestore client terminated' });
    const controller = new AbortController();
    inflight.add(controller);
    try {
      const headers = new Headers(init.headers);
      headers.set('authorization', await authHeader());
      if (init.body !== undefined && !headers.has('content-type')) {
        headers.set('content-type', 'application/json');
      }
      const response = await fetch(`${host}/v1/${urlPath}`, {
        ...init,
        headers,
        redirect: 'error',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(requestTimeoutMs)]),
      });
      if (response.ok) {
        return (await response.json()) as T;
      }
      const payload = (await response.json().catch(() => null)) as { error?: { status?: string; message?: string; details?: unknown[] } } | null;
      throw new FirestoreRestError(response.status, payload?.error);
    } finally {
      inflight.delete(controller);
    }
  }

  function docRef(relativePath: string): RestDocRef {
    const clean = relativePath.replace(/^\/+|\/+$/g, '');
    const id = clean.split('/').pop() ?? '';
    const fullName = `${documentsBase}/${clean}`;
    return {
      id,
      path: clean,
      async get(): Promise<RestDocSnapshot> {
        try {
          const doc = await request<RestDocument>(fullName);
          return makeSnapshot(this, doc);
        } catch (error) {
          if (error instanceof FirestoreRestError && error.status === 404) {
            return makeSnapshot(this);
          }
          throw error;
        }
      },
      async set(data: Record<string, unknown>): Promise<void> {
        await request<RestDocument>(fullName, {
          method: 'PATCH',
          body: JSON.stringify({ fields: encodeFields(data) }),
        });
      },
      async delete(): Promise<void> {
        await request<Record<string, never>>(fullName, { method: 'DELETE' });
      },
    };
  }

  async function batchGet(refs: RestDocRef[], transaction?: string): Promise<RestDocSnapshot[]> {
    if (!refs.length) return [];
    const results = await request<Array<{ found?: RestDocument; missing?: string }>>(`${documentsBase}:batchGet`, {
      method: 'POST',
      body: JSON.stringify({
        documents: refs.map((ref) => `${documentsBase}/${ref.path}`),
        ...(transaction ? { transaction } : {}),
      }),
    });
    const byName = new Map<string, RestDocument | undefined>();
    for (const entry of results) {
      if (entry.found) byName.set(entry.found.name, entry.found);
      else if (entry.missing) byName.set(entry.missing, undefined);
    }
    return refs.map((ref) => makeSnapshot(ref, byName.get(`${documentsBase}/${ref.path}`)));
  }

  function makeQuery(
    collectionPath: string,
    filters: Array<{ field: string; op: '<' | '<=' | '==' | '>=' | '>'; value: unknown }> = [],
    maxResults?: number,
  ): RestQuery {
    const clean = collectionPath.replace(/^\/+|\/+$/g, '');
    const parts = clean.split('/');
    const collectionId = parts.pop()!;
    const parent = parts.length ? `${documentsBase}/${parts.join('/')}` : documentsBase;
    return {
      where(field, op, value) {
        return makeQuery(clean, [...filters, { field, op, value }], maxResults);
      },
      limit(count) {
        return makeQuery(clean, filters, count);
      },
      async get() {
        const structuredQuery: Record<string, unknown> = {
          from: [{ collectionId }],
        };
        if (filters.length === 1) {
          const [{ field, op, value }] = filters;
          structuredQuery.where = {
            fieldFilter: { field: { fieldPath: field }, op: queryOpMap[op], value: encodeValue(value) },
          };
        } else if (filters.length > 1) {
          structuredQuery.where = {
            compositeFilter: {
              op: 'AND',
              filters: filters.map(({ field, op, value }) => ({
                fieldFilter: { field: { fieldPath: field }, op: queryOpMap[op], value: encodeValue(value) },
              })),
            },
          };
        }
        if (maxResults !== undefined) structuredQuery.limit = maxResults;
        const rows = await request<Array<{ document?: RestDocument }>>(`${parent}:runQuery`, {
          method: 'POST',
          body: JSON.stringify({ structuredQuery }),
        });
        const docs = rows
          .filter((row): row is { document: RestDocument } => Boolean(row.document))
          .map((row) => {
            const rel = row.document.name.slice(documentsBase.length + 1);
            return makeSnapshot(docRef(rel), row.document);
          });
        return { docs, size: docs.length };
      },
    };
  }

  return {
    collection(collectionPath: string): RestCollectionRef {
      const clean = collectionPath.replace(/^\/+|\/+$/g, '');
      const base = makeQuery(clean);
      return {
        id: clean.split('/').pop() ?? '',
        path: clean,
        ...base,
        doc(id: string) {
          return docRef(`${clean}/${id}`);
        },
      };
    },
    doc(documentPath: string): RestDocRef {
      return docRef(documentPath);
    },
    getAll(...refs: RestDocRef[]): Promise<RestDocSnapshot[]> {
      return batchGet(refs);
    },
    async runTransaction<T>(fn: (tx: RestTransaction) => Promise<T>, options: { maxAttempts?: number } = {}): Promise<T> {
      const maxAttempts = Math.max(1, options.maxAttempts ?? 5);
      for (let attempt = 1; ; attempt++) {
        const { transaction } = await request<{ transaction: string }>(`${documentsBase}:beginTransaction`, {
          method: 'POST',
          body: JSON.stringify({ options: { readWrite: {} } }),
        });
        const writes: RestWrite[] = [];
        const tx: RestTransaction = {
          async get(ref) {
            const [snap] = await batchGet([ref], transaction);
            return snap;
          },
          getAll(...refs) {
            return batchGet(refs, transaction);
          },
          set(ref, data) {
            writes.push({ update: { name: `${documentsBase}/${ref.path}`, fields: encodeFields(data) } });
            return tx;
          },
          update(ref, data) {
            writes.push({
              update: { name: `${documentsBase}/${ref.path}`, fields: encodeFields(data) },
              updateMask: { fieldPaths: Object.keys(data) },
              currentDocument: { exists: true },
            });
            return tx;
          },
          create(ref, data) {
            writes.push({
              update: { name: `${documentsBase}/${ref.path}`, fields: encodeFields(data) },
              currentDocument: { exists: false },
            });
            return tx;
          },
          delete(ref) {
            writes.push({ delete: `${documentsBase}/${ref.path}` });
            return tx;
          },
        };
        let outcome: T;
        try {
          outcome = await fn(tx);
        } catch (error) {
          await request(`${documentsBase}:rollback`, {
            method: 'POST',
            body: JSON.stringify({ transaction }),
          }).catch(() => {});
          throw error;
        }
        if (!writes.length) {
          await request(`${documentsBase}:rollback`, {
            method: 'POST',
            body: JSON.stringify({ transaction }),
          }).catch(() => {});
          return outcome;
        }
        try {
          await request(`${documentsBase}:commit`, {
            method: 'POST',
            body: JSON.stringify({ transaction, writes }),
          });
          return outcome;
        } catch (error) {
          const aborted = error instanceof FirestoreRestError && (error.code === 10 || (error.status === 409 && error.code !== 6));
          if (!aborted || attempt >= maxAttempts) throw error;
          await new Promise((resolve) => setTimeout(resolve, Math.min(1000, 30 * 2 ** (attempt - 1) + Math.random() * 40)));
        }
      }
    },
    async recursiveDelete(collectionRef: RestCollectionRef): Promise<void> {
      const { docs } = await collectionRef.get();
      for (let i = 0; i < docs.length; i += 400) {
        const chunk = docs.slice(i, i + 400);
        await request(`${documentsBase}:commit`, {
          method: 'POST',
          body: JSON.stringify({ writes: chunk.map((snap) => ({ delete: `${documentsBase}/${snap.ref.path}` })) }),
        });
      }
    },
    async terminate(): Promise<void> {
      terminated = true;
      for (const controller of inflight) controller.abort();
      inflight.clear();
    },
  };
}
