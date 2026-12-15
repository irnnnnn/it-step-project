import { accountStorageKey, accountStorageLocalKey, createAccountStorage } from './accountStorage';
import { createUserRepository, SyncConflictError, UserDataError, type SyncSignal, type UserDataFailure } from './repository';
import type { FirebaseServices } from './client';
import { ATOMIC_STOCK_LIMIT, SYNC_COLLECTIONS, STOCK_BATCH_LIMIT, matchesUserDocument, isSingletonCollection, isLotCollection, isLateCollection, signalCollection, type SyncCollection } from './userSchema';
import { userStorage, type UserStorage } from '@/src/lib/localStorage';
import { newInventoryId } from '@/src/lib/inventoryTransactions';
import { CART_STORAGE_KEY, readCart } from '@/src/lib/cartStorage';
import { PLANNER_STORAGE_KEY } from '@/src/lib/plannerStorage';
import type { MenuUndo } from '@/src/lib/mealPlan';
import { currentMenuWeek } from '@/src/lib/menuWeeks';
import { withStorageTransaction } from '@/src/lib/storageTransaction';
import { PERSONAL_COLLECTIONS, PERSONAL_KEYS } from '@/src/lib/accountOptions';
import { legacyLotRecords, pantryLotFingerprint } from './pantryRecords';
import { stableDigest } from './operations';
import { classifySyncFailure, OPERATION_AUTO_RETRIES, retryDelay } from './syncIssues';
import { buildSyncDiagnostics, syncArea } from './syncDiagnostics';
import { CART_STORAGE_VERSION } from '@/src/lib/cartStorage';
import { PLANNER_STORAGE_VERSION } from '@/src/lib/plannerStorage';
import { PERSONAL_RECIPES_KEY } from '@/src/lib/personalRecipes';
import { assistantRecipesSchema } from '@/src/lib/assistant/storage';
import { previewGuestImport } from './guestImport';
import { encodeRecords, isCookingKey, isMenuUndo, isSyncedKey, projectSnapshots, rebaseRecord, recordKey, repairCachedMenuLinks, sameRecord, sameValue,
  snapshotChanges, storedReader, SETTINGS_KEYS, SYNC_KEYS, COOKBOOK_KEY, type RecordChange, type RecordResolution, type SnapshotMap, type SyncRecord, type SyncRecordConflict } from './syncRecords';

export type SyncStatus = 'saved' | 'syncing' | 'offline' | 'pending' | 'error' | 'conflict' | 'review';
export type CriticalKind = 'cook' | 'undo-cook' | 'purchase';
const criticalDependencies = {
  cook: ['menuEntries', 'substitutions', 'cookingHistory', 'pantry', 'pantryDetails'],
  'undo-cook': [],
  purchase: ['shoppingItems', 'plannerPreferences', 'menuEntries', 'substitutions', 'pantry', 'pantryDetails'],
} as const;
type Revisions = Partial<SyncSignal['versions']>;
type Failure = { operationId: string; status: 'error' | 'conflict' | 'review'; code: UserDataFailure; records?: SyncRecordConflict[];
  stagedAt?: string; attempts?: number; retryAt?: number };
export type SyncFailure = Failure & { key: string; critical: boolean; discard: DiscardCheck };
/** Whether one problem operation can be discarded without breaking server consistency. */
export type DiscardCheck = 'allowed' | 'server-result-unknown' | 'dependent-changes' | 'critical-action';
/** Why a pantry, cooking or purchase action was not confirmed by the server. */
export type CriticalIssue =
  | { reason: 'offline' | 'not-synced' | 'queue-busy' | 'still-saving' | 'stock-changed' | 'signed-out' | 'storage' | 'unknown' }
  | { reason: 'rejected'; code: UserDataFailure };
export type QueueSummary = {
  connection?: UserDataFailure;
  failures: SyncFailure[];
  /** Local changes not yet confirmed by the server. */
  pending: number;
  /** Device time of the last full confirmation from the server, if known. */
  lastSyncedAt?: string;
  /** Next automatic attempt for a temporary connection problem. */
  retryAt?: number;
  attempts: number;
};
type Operation = {
  id: string;
  key: string;
  before: SnapshotMap;
  after: SnapshotMap;
  week: string;
  critical?: { kind: CriticalKind; revision: number; versions?: Revisions };
  stagedAt?: string;
  resolutions?: Record<string, RecordResolution>;
  stockRestores?: Record<string, number>;
  sentParts?: number;
  sentRevision?: number;
  preparedParts?: RecordChange[][];
  claimedBeforeReceiptUpgrade?: boolean;
  menuUndo?: MenuUndo;
  claimed?: boolean;
  /** Automatic retries already spent on a temporary failure of this operation. */
  autoRetries?: number;
};
type Cache = {
  version: 1;
  synced: boolean;
  signal: SyncSignal | null;
  cloud: Record<string, SyncRecord | null>;
  stockRevisions?: Record<string, number>;
  loadedCookbookCollections?: SyncCollection[];
  snapshots: SnapshotMap;
  operations: Operation[];
  acknowledged?: string[];
  failures: Record<string, Failure>;
  failure?: Omit<Failure, 'code'> & { reviewRequired?: boolean };
  lastSyncedAt?: string;
};
export type ImportReview = Awaited<ReturnType<CloudSync['reviewImport']>>;
type EditableImport = {
  records: SyncRecord[];
  conflicts: Array<{ local: SyncRecord; cloud: SyncRecord | null }>;
  unchanged: number;
  issues: number;
  skippedRelated: number;
  guestFingerprints?: string[];
};
export type ImportSource = 'guest' | 'previous';

export function cloudCacheKey(uid: string) {
  return accountStorageKey(uid, 'cloud-sync:v1');
}

function enumerateStorageKeys() {
  try { return Object.keys(window.localStorage); } catch { return []; }
}

function initialCache(storage: UserStorage): Cache {
  const snapshots: SnapshotMap = {};
  for (const key of SYNC_KEYS) {
    const saved = storage.read(key);
    if (saved.ok && saved.value !== null) snapshots[key] = saved.value;
  }
  return { version: 1, synced: false, signal: null, cloud: {}, snapshots, operations: [], failures: {} };
}

function decodeCache(raw: string | null, storage: UserStorage): Cache {
  if (raw === null) return initialCache(storage);
  try {
    const cache: Cache = JSON.parse(raw);
    if (cache.version !== 1 || typeof cache.synced !== 'boolean' || !cache.snapshots || !cache.cloud ||
        !Array.isArray(cache.operations) || cache.operations.some((item) => !item.id || !item.before || !item.after)) throw new Error();
    const { failure, ...saved } = cache;
    const failures = saved.failures ?? {};
    // Recheck unresolved errors from the previous version without deleting their drafts.
    if (failure && (failure.records?.length || failure.reviewRequired)) {
      failures[failure.operationId] ??= { ...failure, code: failure.reviewRequired ? 'review-required' : 'conflict' };
    }
    return { ...saved, failures };
  } catch { throw new UserDataError('storage'); }
}

async function operationChanges(operation: Operation, cloud: Cache['cloud']) {
  if (operation.preparedParts) return operation.preparedParts.flat();
  const before = repairCachedMenuLinks(operation.before, cloud);
  const after = repairCachedMenuLinks(operation.after, cloud);
  return snapshotChanges(before, after, operation.week, operation.key);
}

async function hasUnfinishedPantryWork(cache: Cache) {
  for (const operation of cache.operations) {
    if (operation.critical) return true;
    if (operation.key !== CART_STORAGE_KEY) continue;
    const changes = await operationChanges(operation, cache.cloud).catch(() => null);
    if (!changes || changes.some(({ before, after }) => {
      const collection = (after ?? before)?.collection;
      return collection === 'pantry' || collection === 'pantryDetails';
    })) return true;
  }
  return false;
}

function grouped<T>(items: readonly T[], size: number) {
  const result: T[][] = [];
  for (let start = 0; start < items.length; start += size) result.push(items.slice(start, start + size));
  return result;
}

function operationScope(key: string) {
  // Menu, pantry and shopping snapshots share quantities and linked records.
  if (key === CART_STORAGE_KEY || key === PLANNER_STORAGE_KEY) return PLANNER_STORAGE_KEY;
  if (key === PERSONAL_KEYS.appPreferences || SETTINGS_KEYS.some((setting) => setting === key)) return PERSONAL_KEYS.appPreferences;
  return key;
}

function nextOperation(cache: Cache, delayed: ReadonlySet<string>) {
  const blocked = new Set(delayed);
  for (const operation of cache.operations) {
    const scope = operationScope(operation.key);
    if (cache.failures[operation.id]) blocked.add(scope);
    if (!blocked.has(scope)) return operation;
  }
  return undefined;
}

/** Failures whose automatic retry is due: they are cleared, the operation is kept as is. */
function dueRetries(cache: Cache, now: number) {
  return Object.values(cache.failures).filter(({ retryAt }) => retryAt !== undefined && retryAt <= now).map(({ operationId }) => operationId);
}

function changedKeys(changes: RecordChange[]) {
  return new Set(changes.map((change) => recordKey((change.after ?? change.before)!)));
}

function errorCode(error: unknown): UserDataFailure {
  return error instanceof UserDataError ? error.code : 'unknown';
}

const syncEvent = 'smakota-cloud-sync';
const markerKey = 'pantryMigration/main';
const isPantrySnapshotRecord = (key: string) => /^(pantry|pantryDetails|pantryMigration|pantryLots)\//.test(key);
const pantrySnapshot = (cloud: Cache['cloud']) =>
  Object.fromEntries(Object.entries(cloud).filter(([key]) => isPantrySnapshotRecord(key)));

export class CloudSync {
  readonly cacheKey: string;
  readonly storage: UserStorage;
  private readonly legacy: ReturnType<typeof createAccountStorage>;
  private readonly repo: ReturnType<typeof createUserRepository>;
  private status: SyncStatus = 'syncing';
  private listeners = new Set<() => void>();
  private closed = false;
  private busy?: Promise<void>;
  private wakeDuringRun = false;
  private timer?: ReturnType<typeof setTimeout>;
  private observedSignal?: SyncSignal | null;
  private connectionIssue?: UserDataFailure;
  private restartObserver?: () => void;
  private guestNotice = false;
  private lotRulesUnavailable = false;
  private pantryMigrationRequested = false;
  private guestRequest = 0;
  private decoded?: { raw: string; cache: Cache };
  private criticalIssues: Partial<Record<CriticalKind | 'lots', CriticalIssue>> = {};
  /** Consecutive failed worker runs caused by a temporary connection problem. */
  private connectionAttempts = 0;
  private connectionRetryAt?: number;
  private contentionAttempts = 0;

  constructor(readonly uid: string, services: FirebaseServices) {
    if (services.auth.currentUser?.uid !== uid) throw new UserDataError('signed-out');
    this.cacheKey = cloudCacheKey(uid);
    this.legacy = createAccountStorage(uid);
    this.repo = createUserRepository(services.db, services.auth);
    this.storage = {
      read: (key) => {
        if (!isSyncedKey(key)) return this.legacy.read(key);
        try {
          const { cache } = this.read();
          const local = (key === PLANNER_STORAGE_KEY ? repairCachedMenuLinks(cache.snapshots, cache.cloud) : cache.snapshots)[key];
          if (local !== undefined) return { ok: true, value: local };
          return cache.synced ? { ok: true, value: null } : this.legacy.read(key);
        } catch { return { ok: false }; }
      },
      write: (key, value) => {
        if (!isSyncedKey(key)) return this.legacy.write(key, value);
        try { return Boolean(this.stage(key, value)); } catch { return false; }
      },
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getStatus = () => this.status;

  private setStatus(status: SyncStatus) {
    this.status = status;
    this.listeners.forEach((listener) => listener());
  }

  private read() {
    const result = userStorage.read(this.cacheKey);
    if (!result.ok) throw new UserDataError('storage');
    const raw = result.value;
    if (raw !== null && this.decoded?.raw === raw) return this.decoded;
    const cache = decodeCache(raw, this.legacy);
    // Before the first write, the legacy keys can still change independently of the cache.
    this.decoded = raw === null ? undefined : { raw, cache };
    return { raw, cache };
  }

  private save(cache: Cache) {
    if (this.closed || !userStorage.write(this.cacheKey, JSON.stringify(cache))) return false;
    window.dispatchEvent(new CustomEvent(syncEvent, { detail: this.cacheKey }));
    return true;
  }

  private async lock<T>(apply: () => T): Promise<T> {
    try { return await withStorageTransaction(this.cacheKey, apply); }
    catch { throw new UserDataError('storage'); }
  }

  private persist(cache: Cache) {
    if (!this.save(cache)) throw new UserDataError('storage');
  }

  subscribeStorage = (listener: () => void) => {
    const external = (event: StorageEvent) => { if (event.key === this.cacheKey) listener(); };
    const internal = (event: Event) => { if ((event as CustomEvent).detail === this.cacheKey) listener(); };
    window.addEventListener('storage', external);
    window.addEventListener(syncEvent, internal);
    return () => {
      window.removeEventListener('storage', external);
      window.removeEventListener(syncEvent, internal);
    };
  };

  private stage(key: string, value: string, kind?: CriticalKind, menuUndo?: MenuUndo) {
    const { cache } = this.read();
    if (kind) {
      const reason = this.closed ? 'signed-out' : !navigator.onLine || this.status === 'offline' ? 'offline' : !cache.synced ? 'not-synced'
        : cache.operations.some((item) => operationScope(item.key) === operationScope(key)) ? 'queue-busy' : undefined;
      if (reason) {
        this.criticalIssues[kind] = { reason };
        return null;
      }
    }
    if (this.closed) return null;
    const relevantKeys = isCookingKey(key) ? [key] : key === CART_STORAGE_KEY || key === PLANNER_STORAGE_KEY
      ? [CART_STORAGE_KEY, PLANNER_STORAGE_KEY] : SETTINGS_KEYS.some((setting) => setting === key) ? SETTINGS_KEYS : [key];
    const before = Object.fromEntries(relevantKeys.flatMap((name) => {
      const saved = !cache.synced ? this.legacy.read(name) : null;
      const value = Object.hasOwn(cache.snapshots, name) ? cache.snapshots[name] : saved?.ok ? saved.value : null;
      return value === null ? [] : [[name, value]];
    }));
    if (before[key] === value) return 'unchanged';
    const last = cache.operations.at(-1);
    const combine = !kind && !menuUndo && !last?.critical && !last?.menuUndo && !last?.claimed && !cache.failures[last?.id ?? ''] && last?.key === key &&
      (key !== PLANNER_STORAGE_KEY || relevantKeys.every((name) => last.after[name] === before[name]));
    const stockRestores = key === CART_STORAGE_KEY ? { ...((combine && last?.stockRestores) || {}),
      ...Object.fromEntries(Object.entries(cache.stockRevisions ?? {}).filter(([id]) => cache.cloud[`pantry/${id}`] === null)) } : undefined;
    const operation: Operation = { id: combine ? last.id : newInventoryId(), key,
      before: combine ? last.before : before, after: { ...before, [key]: value }, week: combine ? last.week : currentMenuWeek(),
      stagedAt: new Date().toISOString(), ...(stockRestores && { stockRestores }), ...(menuUndo && { menuUndo }),
      ...(kind && { critical: { kind, revision: cache.signal?.revision ?? 0, versions: Object.fromEntries(
        criticalDependencies[kind].map((name) => [name, cache.signal?.versions[name] ?? 0]),
      ) } }) };
    const snapshots = kind ? cache.snapshots : { ...cache.snapshots, [key]: value };
    const operations = combine ? [...cache.operations.slice(0, -1), operation] : [...cache.operations, operation];
    if (!this.save({ ...cache, snapshots, operations })) {
      if (!this.closed) {
        this.connectionIssue = 'storage';
        this.setStatus('error');
      }
      if (kind) this.criticalIssues[kind] = { reason: 'storage' };
      return null;
    }
    if (!Object.keys(cache.failures).length) this.setStatus(navigator.onLine ? 'pending' : 'offline');
    this.schedule();
    return operation.id;
  }

  // Call from the same storage transaction that validated the local inventory action.
  stageCritical(key: string, value: string, kind: CriticalKind) {
    return this.stage(key, value, kind);
  }

  stageMenuUndo(value: string, menuUndo: MenuUndo) {
    return this.stage(PLANNER_STORAGE_KEY, value, undefined, menuUndo);
  }

  async setValue(key: string, value: string | ((current: string | null) => string)) {
    return this.lock(() => {
      const stored = this.storage.read(key);
      return stored.ok && this.storage.write(key, typeof value === 'string' ? value : value(stored.value));
    });
  }

  exportAccountData() {
    if (this.closed) throw new Error('Account is closed');
    const { cache } = this.read();
    return { offlineCopy: !cache.synced || this.getStatus() !== 'saved', stored: cache.snapshots,
      pendingChanges: cache.operations.map(({ key, after }) => ({ key, value: after[key] })) };
  }

  async flushBeforeCritical() {
    if (this.closed || !navigator.onLine) return;
    const { cache } = this.read();
    if (cache.synced && !cache.operations.length) return;
    await this.runWithTimeout();
  }

  private async runWithTimeout() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.run(),
        new Promise<void>((resolve) => { timer = setTimeout(resolve, 8000); }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  async waitForOperation(id: string) {
    if (id === 'unchanged') return true;
    await this.runWithTimeout();
    const operation = this.read().cache.operations.find((item) => item.id === id);
    const kind = operation?.critical?.kind;
    if (this.closed) {
      if (kind) this.criticalIssues[kind] = { reason: 'signed-out' };
      return false;
    }
    const { cache } = this.read();
    if (cache.acknowledged?.includes(id)) return true;
    if (!operation || !kind) return false;
    const failure = cache.failures[id];
    if (!failure) {
      // The server has not answered yet. The operation stays queued under the same ID,
      // so the server applies it at most once; the user must not repeat the action.
      this.criticalIssues[kind] = { reason: 'still-saving' };
      return false;
    }
    if (failure.status === 'review') {
      // Strict versions did not match, so the server applied nothing. Release the queue
      // so the user can confirm again with the refreshed quantities.
      await this.resolve('discard-critical', id).catch(() => undefined);
      this.criticalIssues[kind] = { reason: 'stock-changed' };
      return false;
    }
    this.criticalIssues[kind] = { reason: 'rejected', code: failure.code };
    return false;
  }

  /** Clear the stored outcome before a new pantry, cooking or purchase action. */
  beginCritical(kind: CriticalKind) {
    delete this.criticalIssues[kind];
    delete this.criticalIssues.lots;
  }

  /** Why the last action of this kind was not saved; undefined if the app has no sync-specific reason. */
  getCriticalIssue(kind: CriticalKind): CriticalIssue | undefined {
    return this.criticalIssues[kind] ?? this.criticalIssues.lots;
  }

  start() {
    const wake = () => this.schedule();
    const online = () => {
      // The network is back: temporary connection failures may retry at once.
      this.connectionAttempts = 0;
      this.connectionRetryAt = undefined;
      wake();
    };
    const otherTab = (event: StorageEvent) => {
      if (event.key === this.cacheKey) wake();
      if (event.key === null || (event.key && (guestKeys.includes(event.key) || isCookingKey(event.key) ||
          event.key === accountStorageKey(this.uid, guestReviewKey)))) void this.refreshGuestNotice();
    };
    window.addEventListener('storage', otherTab);
    window.addEventListener('online', online);
    window.addEventListener('offline', wake);
    let stopListening: (() => void) | undefined;
    this.restartObserver = () => {
      stopListening?.();
      stopListening = this.repo.observeSync((signal) => {
        const previous = this.observedSignal;
        const duplicates = previous !== undefined && previous?.revision === signal?.revision &&
          previous?.time.seconds === signal?.time.seconds && previous?.time.nanoseconds === signal?.time.nanoseconds;
        if (!this.connectionIssue && duplicates) return;
        this.connectionIssue = undefined;
        this.observedSignal = signal;
        wake();
      }, (code) => {
        this.connectionIssue = code;
        this.observedSignal = undefined;
        this.setStatus(code === 'unavailable' ? 'offline' : 'error');
        if (code === 'unavailable') this.schedule();
        // A listener stopped by an expired session or changed Rules does not restart on its own.
        else if (classifySyncFailure(code).reauth) stopListening?.();
      });
    };
    this.restartObserver();
    this.schedule(0);
    void this.refreshGuestNotice();
    const fallback = window.setInterval(() => {
      if (this.connectionRetryAt !== undefined && Date.now() < this.connectionRetryAt) return;
      if (!['saved', 'conflict', 'review'].includes(this.status)) this.schedule(0);
    }, 15000);
    return () => {
      this.closed = true;
      clearTimeout(this.timer);
      window.clearInterval(fallback);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', wake);
      window.removeEventListener('storage', otherTab);
      this.restartObserver = undefined;
      stopListening?.();
      this.listeners.clear();
    };
  }

  private schedule(delay = 180) {
    if (this.closed || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.busy) this.wakeDuringRun = true;
      else void this.run();
    }, delay);
  }

  private run() {
    const process = () => this.process();
    this.busy ??= (navigator.locks ? navigator.locks.request(`${this.cacheKey}:sync-worker`, { ifAvailable: true },
      (lock) => lock ? process() : undefined).catch(process) : process()).finally(() => {
      this.busy = undefined;
      if (this.wakeDuringRun) {
        this.wakeDuringRun = false;
        this.schedule();
      }
    });
    return this.busy;
  }

  private async reconcile(nextSignal: SyncSignal | null, completed?: string, confirmed = false, refreshPantry = false) {
    while (!this.closed) {
      const { raw, cache } = this.read();
      const olderSignal = cache.signal && (!nextSignal || cache.signal.revision > nextSignal.revision);
      const signal = olderSignal ? cache.signal : nextSignal;
      const changed = SYNC_COLLECTIONS.filter((name) => !isLotCollection(name) && (!cache.synced ||
        (refreshPantry && (name === 'pantry' || name === 'pantryDetails')) ||
        (name === 'pantry' && !cache.stockRevisions) ||
        (isLateCollection(name) && !cache.loadedCookbookCollections?.includes(name)) ||
        (isSingletonCollection(name) && PERSONAL_COLLECTIONS.some((collection) => collection === name) &&
          !Object.hasOwn(cache.cloud, `${name}/main`)) ||
        (signal?.versions[signalCollection(name)] ?? 0) !== (cache.signal?.versions[signalCollection(name)] ?? 0)));
      const pantryChanged = refreshPantry || (!this.lotRulesUnavailable && (!Object.hasOwn(cache.cloud, markerKey) ||
        signal?.versions.pantryDetails !== cache.signal?.versions.pantryDetails));
      const receiptsChanged = signal?.versions.cookingDeductions !== cache.signal?.versions.cookingDeductions;
      const operations = completed ? cache.operations.filter(({ id }) => id !== completed) : cache.operations;
      if (!changed.length && !pantryChanged && operations.length === cache.operations.length) return;

      const cloud = { ...cache.cloud };
      const stockRevisions = refreshPantry ? {} : { ...cache.stockRevisions };
      if (refreshPantry) {
        for (const key of Object.keys(cloud).filter(isPantrySnapshotRecord)) delete cloud[key];
      }
      // Paginate each collection; older cooking history is already in the UID cache on subsequent opens.
      const readCollection = async (name: SyncCollection, full = false) => {
        let after: { time: NonNullable<SyncSignal>['time']; id: string } | undefined;
        do {
          const since = full || (name === 'pantry' && !cache.stockRevisions) ? undefined : cache.signal?.time;
          const page = await this.repo.readSyncChanges(name, since, after);
          for (const { key, record, revision } of page.documents) {
            cloud[key] = record;
            if (name === 'pantry' && revision !== null) stockRevisions[key.slice('pantry/'.length)] = revision;
          }
          after = page.next;
        } while (after && !this.closed);
      };
      // The cache field keeps its original name so caches written by earlier clients stay readable; it now lists every late collection.
      const loadedCookbookCollections = new Set(cache.loadedCookbookCollections);
      await Promise.all([...changed.map(async (name) => {
        const firstCookbookRead = isLateCollection(name) && !loadedCookbookCollections.has(name);
        try {
          await readCollection(name, firstCookbookRead || (refreshPantry && (name === 'pantry' || name === 'pantryDetails')));
          if (isLateCollection(name)) loadedCookbookCollections.add(name);
        } catch (error) {
          // Deployments with older rules can still synchronize existing collections.
          if (!firstCookbookRead || errorCode(error) !== 'permission-denied') throw error;
        }
      }), (async () => {
        if (pantryChanged) {
          try {
            const marker = await this.repo.get('pantryMigration', 'main');
            cloud[markerKey] = marker ? { collection: 'pantryMigration', id: 'main', data: marker.data } : null;
            this.lotRulesUnavailable = false;
          } catch (error) {
            if (errorCode(error) !== 'permission-denied' || cache.cloud[markerKey]) throw error;
            this.lotRulesUnavailable = true;
            return;
          }
          if (cloud[markerKey]) await readCollection('pantryLots', refreshPantry || !cache.cloud[markerKey]);
        }
        const marker = cloud[markerKey];
        const previous = cache.cloud[markerKey];
        if (marker?.collection === 'pantryMigration' && marker.data.complete &&
            (receiptsChanged || previous?.collection !== 'pantryMigration' || !previous.data.complete)) {
          await readCollection('cookingLotDeductions', previous?.collection !== 'pantryMigration' || !previous.data.complete);
        }
      })()]);
      const overlay = { ...cloud };
      const unprojectable = new Set<string>();
      for (const operation of operations) {
        if (operation.critical) continue;
        try {
          for (const change of await operationChanges(operation, cloud)) {
            const record = (change.after ?? change.before)!;
            const id = recordKey(record);
            // Keep unsent edits visible with the pending/conflict indicator.
            const current = overlay[id] ?? null;
            const archived = cloud[id] === null && current === null;
            if (archived && (record.collection === 'pantryLots' || (record.collection === 'menuEntries' && !isMenuUndo(record, operation.menuUndo)) ||
              (record.collection === 'pantry' && (change.before || operation.stockRestores?.[record.id] !== stockRevisions[record.id])))) continue;
            const expected = withoutDefaultExpectation(change, current);
            const rebased = rebaseRecord(expected, current, false, operation.resolutions?.[id]);
            // While a conflict is awaiting review, display the locally edited fields
            // without reverting unrelated fields. Server conflict checks still run in send().
            const draft = 'next' in rebased ? rebased : rebaseRecord(expected, current, true);
            if ('next' in draft) overlay[id] = draft.next;
          }
        } catch {
          // An unrepresentable local change stays in its original durable operation.
          if (cache.failures[operation.id]?.status === 'error') unprojectable.add(operation.key);
        }
      }
      const rows = Object.values(overlay).filter((record): record is SyncRecord => record !== null);
      const snapshots = projectSnapshots(rows, cache.snapshots);
      for (const key of unprojectable) {
        // Preserve the latest local draft when it cannot be encoded. Never let it
        // hide a cloud archive or switch a migrated pantry back to legacy stock.
        if (key === PLANNER_STORAGE_KEY &&
            Object.entries(cloud).some(([id, record]) => record === null && id.startsWith('menuEntries/'))) continue;
        const marker = cloud[markerKey];
        if (key === CART_STORAGE_KEY && marker?.collection === 'pantryMigration' && marker.data.complete &&
            !readCart(cache.snapshots[CART_STORAGE_KEY] ?? null).pantryLots) continue;
        const raw = repairCachedMenuLinks(cache.snapshots, cloud)[key];
        if (raw !== undefined) snapshots[key] = raw;
      }
      const saved = await this.lock(() => {
        if (this.closed) return true;
        if (this.read().raw !== raw) return false;
        const failures = { ...cache.failures };
        if (completed) delete failures[completed];
        this.persist({ ...cache, synced: true, signal, cloud, stockRevisions, loadedCookbookCollections: [...loadedCookbookCollections], snapshots, operations, failures,
          ...(confirmed && completed && { acknowledged: [...(cache.acknowledged ?? []).slice(-23), completed] }) });
        return true;
      });
      if (saved) return;
    }
  }

  private async process() {
    if (this.closed) return;
    if (!navigator.onLine) {
      this.connectionIssue = 'unavailable';
      this.setStatus('offline');
      return;
    }
    const delayed = new Set<string>();
    try {
      const { cache } = this.read();
      if (cache.operations.length || !cache.synced) this.setStatus('syncing');
      const marker = cache.cloud[markerKey];
      const refreshPantry = marker?.collection === 'pantryMigration' && !marker.data.complete;
      await this.reconcile(refreshPantry || this.observedSignal === undefined ? await this.repo.readSignal() : this.observedSignal,
        undefined, false, refreshPantry);
      this.connectionIssue = undefined;

      while (!this.closed) {
        const { active, failure } = await this.lock(() => {
          let { cache } = this.read();
          const due = dueRetries(cache, Date.now());
          if (due.length) {
            const failures = { ...cache.failures };
            for (const id of due) delete failures[id];
            cache = { ...cache, failures };
            this.persist(cache);
          }
          const active = nextOperation(cache, delayed);
          if (!active || this.closed) {
            return { failure: cache.operations.map(({ id }) => cache.failures[id]).find(Boolean) };
          }
          if (active.claimed && active.claimedBeforeReceiptUpgrade !== undefined) return { active };
          const claimed = { ...active, claimed: true,
            claimedBeforeReceiptUpgrade: active.claimed === true && active.stagedAt === undefined };
          this.persist({ ...cache, operations: cache.operations.map((item) => item.id === active.id ? claimed : item) });
          return { active: claimed };
        });
        if (!active) {
          const { cache: latest } = this.read();
          const marker = latest.cloud[markerKey];
          const resumingMigration = marker?.collection === 'pantryMigration' && !marker.data.complete;
          const canBegin = this.pantryMigrationRequested && !marker && !(await hasUnfinishedPantryWork(latest));
          // Old writes can change inventory without moving the sync cursor. Also
          // re-probe for the marker if Rules were unavailable on a previous run.
          if (canBegin) {
            await this.reconcile(await this.repo.readSignal(), undefined, false, true);
            if (this.lotRulesUnavailable) throw new UserDataError('permission-denied');
          }
          const refreshed = this.read().cache;
          const migrationReady = resumingMigration || (canBegin &&
            (Boolean(refreshed.cloud[markerKey]) || !(await hasUnfinishedPantryWork(refreshed))));
          if (migrationReady && await this.advancePantryMigration(refreshed)) continue;
          if (marker?.collection === 'pantryMigration' && marker.data.complete) this.pantryMigrationRequested = false;
          this.connectionAttempts = 0;
          this.connectionRetryAt = undefined;
          if (!delayed.size) this.contentionAttempts = 0;
          const settled = this.read().cache;
          // Throttled: every write wakes the worker in other tabs through a storage event.
          const recorded = settled.lastSyncedAt ? Date.parse(settled.lastSyncedAt) : 0;
          if (!failure && !delayed.size && !settled.operations.length && !(Date.now() - recorded < 60_000)) {
            await this.lock(() => {
              if (this.closed) return;
              const { cache } = this.read();
              if (!cache.operations.length) this.persist({ ...cache, lastSyncedAt: new Date().toISOString() });
            });
          }
          this.setStatus(failure?.status ?? (delayed.size ? 'pending' : 'saved'));
          if (delayed.size) this.schedule(retryDelay(this.contentionAttempts++) / 2);
          const nextRetry = Math.min(...Object.values(settled.failures).map(({ retryAt }) => retryAt ?? Infinity));
          if (Number.isFinite(nextRetry)) this.schedule(Math.max(0, nextRetry - Date.now()));
          return;
        }
        this.setStatus('syncing');
        let sentRevision: number | undefined;
        try {
          sentRevision = await this.send(active);
        } catch (error) {
          const code = errorCode(error);
          if (!navigator.onLine || ['unavailable', 'timeout', 'resource-exhausted', 'storage', 'signed-out', 'unauthenticated'].includes(code)) throw error;
          if (code === 'retryable') {
            delayed.add(operationScope(active.key));
            continue;
          }
          const records = error instanceof SyncConflictError ? error.records : undefined;
          const review = active.critical && (code === 'conflict' || code === 'review-required');
          await this.lock(() => {
            if (this.closed) return;
            const { cache } = this.read();
            if (!cache.operations.some(({ id }) => id === active.id)) return;
            const status = review ? 'review' : records?.length ? 'conflict' : 'error';
            const attempts = cache.operations.find(({ id }) => id === active.id)?.autoRetries ?? 0;
            // A temporary failure retries on its own a few times; the operation ID makes it idempotent on the server.
            const retry = status === 'error' && classifySyncFailure(code).autoRetry && attempts < OPERATION_AUTO_RETRIES;
            const failure: Failure = { operationId: active.id, code, records, stagedAt: active.stagedAt, status,
              attempts, ...(retry && { retryAt: Date.now() + retryDelay(attempts + 1) }) };
            const operations = retry ? cache.operations.map((item) => item.id === active.id ? { ...item, autoRetries: attempts + 1 } : item)
              : cache.operations;
            this.persist({ ...cache, operations, failures: { ...cache.failures, [active.id]: failure } });
          });
          continue;
        }
        // A server-backed listener may already have observed this transaction.
        const observed = this.observedSignal;
        const signal = sentRevision !== undefined && observed !== undefined && (observed?.revision ?? 0) >= sentRevision
          ? observed : await this.repo.readSignal();
        await this.reconcile(signal, active.id, Boolean(active.critical));
      }
    } catch (error) {
      if (this.closed) return;
      this.connectionIssue = navigator.onLine ? errorCode(error) : 'unavailable';
      this.observedSignal = undefined;
      const issue = classifySyncFailure(this.connectionIssue, navigator.onLine);
      let delay: number | undefined;
      if (issue.autoRetry && navigator.onLine) {
        // Back off instead of hammering an unavailable or overloaded server.
        delay = retryDelay(this.connectionAttempts++, issue.code);
        this.connectionRetryAt = Date.now() + delay;
      } else this.connectionRetryAt = undefined;
      this.setStatus(this.connectionIssue === 'unavailable' ? 'offline' : 'error');
      if (delay !== undefined) this.schedule(delay);
    }
  }

  async ensurePantryLots() {
    try {
      return await this.prepareLots();
    } catch (error) {
      this.criticalIssues.lots = { reason: 'rejected', code: errorCode(error) };
      throw error;
    }
  }

  private async prepareLots() {
    if (this.closed) throw new UserDataError('signed-out');
    const ready = () => {
      const marker = this.read().cache.cloud[markerKey];
      return marker?.collection === 'pantryMigration' && marker.data.complete;
    };
    if (ready()) return true;
    if (!navigator.onLine) throw new UserDataError('unavailable');
    this.pantryMigrationRequested = true;
    await this.runWithTimeout();
    // A worker might have been running when the request arrived.
    if (!ready() && !this.busy && !this.lotRulesUnavailable && !this.connectionIssue) await this.runWithTimeout();
    if (ready()) return true;
    if (this.connectionIssue) throw new UserDataError(this.connectionIssue);
    if (this.lotRulesUnavailable) throw new UserDataError('permission-denied');
    if (await hasUnfinishedPantryWork(this.read().cache)) {
      throw new UserDataError('pantry-queue-pending');
    }
    throw new UserDataError('pantry-migration-pending');
  }

  private async advancePantryMigration(cache: Cache) {
    if (!cache.synced) return false;
    const existing = cache.cloud[markerKey];
    const marker = existing?.collection === 'pantryMigration' ? existing : null;
    if (marker?.data.complete) {
      this.pantryMigrationRequested = false;
      return false;
    }
    const expected = legacyLotRecords(cache.cloud);
    const fingerprint = await pantryLotFingerprint(expected);
    const oldStock = cache.signal?.versions.pantry ?? 0;
    const oldDetails = cache.signal?.versions.pantryDetails ?? 0;
    if (marker && (marker.data.fingerprint !== fingerprint || marker.data.count !== expected.length ||
        marker.data.stockVersion !== oldStock)) return this.recheckPantryMigration(cache);

    const existingLots = Object.values(cache.cloud).filter((item): item is (typeof expected)[number] => item?.collection === 'pantryLots');
    const existingById = new Map(existingLots.map((item) => [item.id, item]));
    const expectedById = new Map(expected.map((item) => [item.id, item]));
    if (existingLots.some((item) => !sameRecord(item, expectedById.get(item.id) ?? null))) return this.recheckPantryMigration(cache);
    const missing = expected.filter(({ id }) => !existingById.has(id));
    const changes: RecordChange[] = !marker ? [{ before: null, after: { collection: 'pantryMigration', id: 'main',
      data: { count: expected.length, fingerprint, complete: false, stockVersion: oldStock, detailsVersion: oldDetails },
    } }] : missing.length ? missing.slice(0, 100).map((after) => ({ before: null, after }))
      : [{ before: marker, after: { ...marker, data: { ...marker.data, complete: true } } }];
    try {
      await this.repo.applySync(changes, { operationId: newInventoryId(), kind: 'import', pantryMigration: true,
        strictVersions: { pantry: oldStock, pantryDetails: oldDetails } });
    } catch (error) {
      if (errorCode(error) !== 'conflict' && errorCode(error) !== 'review-required') throw error;
      return this.recheckPantryMigration(cache);
    }
    const latest = await this.repo.readSignal();
    if (latest?.revision === cache.signal?.revision) return this.recheckPantryMigration(cache, latest);
    // Validate the frozen source before uploading the first batch.
    await this.reconcile(latest, undefined, false, !marker);
    return true;
  }

  private async recheckPantryMigration(cache: Cache, latest?: SyncSignal | null) {
    // Collection reads can straddle a concurrent migration commit. A stale
    // revision or a no-op must re-read the actual records before giving up.
    await this.reconcile(latest === undefined ? await this.repo.readSignal() : latest, undefined, false, true);
    const refreshed = this.read().cache;
    if (!sameValue(pantrySnapshot(refreshed.cloud), pantrySnapshot(cache.cloud)) ||
        refreshed.signal?.versions.pantry !== cache.signal?.versions.pantry ||
        refreshed.signal?.versions.pantryDetails !== cache.signal?.versions.pantryDetails) return true;
    throw new UserDataError('pantry-migration-review');
  }

  private async send(operation: Operation) {
    let parts = operation.preparedParts;
    if (!parts) {
      const { cache } = this.read();
      const changes = (await operationChanges(operation, cache.cloud)).map((change) =>
        withoutDefaultExpectation(change, cache.cloud[recordKey((change.after ?? change.before)!)] ?? null));
      const stock = changes.filter(({ before, after }) => (after ?? before)?.collection === 'pantry');
      if (operation.critical && (stock.length > ATOMIC_STOCK_LIMIT || changes.length > 400)) throw new UserDataError('invalid-data');
      parts = operation.critical ? [changes] : [...grouped(stock, STOCK_BATCH_LIMIT),
        ...grouped(changes.filter((change) => !stock.includes(change)), 150)];
      const preparedParts = parts;
      await this.updateOperation(operation.id, (item) => ({ ...item, preparedParts }));
    }
    const { critical } = operation;
    let sentRevision = operation.sentRevision;
    for (let index = operation.sentParts ?? 0; index < parts.length; index++) {
      if (this.closed) throw new UserDataError('signed-out');
      const revision = await this.repo.applySync(parts[index], {
        operationId: critical ? operation.id : `${operation.id}:${index}`,
        kind: critical?.kind ?? 'adjust',
        strictVersions: critical?.versions,
        strictRevision: critical?.versions ? undefined : critical?.revision,
        stockRestores: operation.stockRestores,
        menuUndo: operation.menuUndo,
        resolutions: operation.resolutions,
        claimedBeforeReceiptUpgrade: operation.claimedBeforeReceiptUpgrade,
      });
      if (revision !== undefined) sentRevision = Math.max(sentRevision ?? 0, revision);
      const confirmed = sentRevision;
      const sentParts = index + 1;
      await this.updateOperation(operation.id, (item) => ({
        ...item, sentParts: Math.max(item.sentParts ?? 0, sentParts),
        ...(confirmed !== undefined && { sentRevision: Math.max(item.sentRevision ?? 0, confirmed) }),
      }));
    }
    return sentRevision;
  }

  private async updateOperation(id: string, update: (item: Operation) => Operation) {
    await this.lock(() => {
      if (this.closed) return;
      const { cache } = this.read();
      const operations = cache.operations.map((item) => item.id === id ? update(item) : item);
      this.persist({ ...cache, operations });
    });
  }

  getFailures = () => {
    try {
      const { cache } = this.read();
      const failures: SyncFailure[] = cache.operations.flatMap(({ id, key, critical }) => {
        const failure = cache.failures[id];
        return failure ? [{ ...failure, key, critical: Boolean(critical), discard: this.discardCheck(cache, id) }] : [];
      });
      const summary: QueueSummary = { connection: this.connectionIssue, failures, pending: cache.operations.length,
        lastSyncedAt: cache.lastSyncedAt, retryAt: this.connectionRetryAt, attempts: this.connectionAttempts };
      return JSON.stringify(summary);
    } catch { return JSON.stringify({ connection: 'storage', failures: [], pending: 0, attempts: 0 } satisfies QueueSummary); }
  };

  /** A support report without personal or food data. */
  getDiagnostics() {
    const { cache } = this.read();
    const marker = cache.cloud[markerKey];
    const now = Date.now();
    return buildSyncDiagnostics({
      status: this.status, online: navigator.onLine, connection: this.connectionIssue, connectionAttempts: this.connectionAttempts,
      synced: cache.synced, lastSyncedAt: cache.lastSyncedAt,
      migration: marker === undefined ? 'unknown' : marker?.collection !== 'pantryMigration' ? 'none' : marker.data.complete ? 'complete' : 'in-progress',
      operations: cache.operations.map((operation) => {
        const failure = cache.failures[operation.id];
        const staged = operation.stagedAt ? Date.parse(operation.stagedAt) : NaN;
        return { area: syncArea(operation.key),
          kind: operation.critical?.kind ?? (operation.menuUndo ? 'menu-undo' : 'edit'),
          sentParts: operation.sentParts ?? 0, totalParts: operation.preparedParts?.length,
          ageMinutes: Number.isFinite(staged) ? Math.max(0, Math.round((now - staged) / 60_000)) : undefined,
          failure: failure && { code: failure.code, status: failure.status, attempts: failure.attempts,
            autoRetryPending: failure.retryAt !== undefined } };
      }),
      schema: { syncCache: cache.version, cart: CART_STORAGE_VERSION, planner: PLANNER_STORAGE_VERSION },
      appVersion: import.meta.env?.VITE_APP_VERSION ?? 'dev',
    });
  }

  /** Pantry lot ids the cloud already knows, including deleted (archived) ones that can't be created again. */
  knownPantryLotIds(ids: readonly string[]) {
    const { cache } = this.read();
    return ids.filter((id) => Object.hasOwn(cache.cloud, `pantryLots/${id}`));
  }

  /** Pending work that would stay on this device after sign-out. */
  getUnsavedSummary() {
    const summary: QueueSummary = JSON.parse(this.getFailures());
    const conflicts = summary.failures.filter(({ status }) => status !== 'error').length;
    return { pending: summary.pending, failed: summary.failures.length - conflicts, conflicts,
      syncing: this.status === 'syncing' || Boolean(this.busy), connection: summary.connection, lastSyncedAt: summary.lastSyncedAt };
  }

  /** Try to send everything that is queued now, waiting a bounded time. */
  async syncNow() {
    this.connectionAttempts = 0;
    this.connectionRetryAt = undefined;
    if (this.closed || !navigator.onLine) return this.getUnsavedSummary();
    await this.runWithTimeout();
    return this.getUnsavedSummary();
  }

  private discardCheck(cache: Cache, operationId: string): DiscardCheck {
    const operation = cache.operations.find(({ id }) => id === operationId);
    const failure = cache.failures[operationId];
    if (!operation || !failure) return 'server-result-unknown';
    if (operation.critical) return failure.status === 'review' ? 'allowed' : 'critical-action';
    // The receipt could not be matched, so the server may already hold part of this change.
    if (failure.code === 'operation-collision') return 'server-result-unknown';
    return 'allowed';
  }

  /** Later queued edits of the same records were built on top of this operation. */
  private async hasDependents(cache: Cache, operationId: string) {
    const index = cache.operations.findIndex(({ id }) => id === operationId);
    const operation = cache.operations[index];
    const scope = operationScope(operation.key);
    const later = cache.operations.slice(index + 1).filter((item) => operationScope(item.key) === scope);
    if (!later.length) return false;
    try {
      const touched = changedKeys(await operationChanges(operation, cache.cloud));
      for (const item of later) {
        if ([...changedKeys(await operationChanges(item, cache.cloud))].some((key) => touched.has(key))) return true;
      }
      return false;
    } catch { return true; }
  }

  /**
   * Discard one problem operation after the user confirmed it. The rest of the
   * queue is kept, and local data is rebuilt from a fresh server state.
   */
  async discardOperation(operationId: string) {
    if (this.closed) throw new UserDataError('signed-out');
    if (!navigator.onLine) throw new UserDataError('unavailable');
    const { cache } = this.read();
    const check = this.discardCheck(cache, operationId);
    if (check !== 'allowed') return check;
    if (await this.hasDependents(cache, operationId)) return 'dependent-changes';
    if (cache.operations.find(({ id }) => id === operationId)?.critical) {
      await this.resolve('discard-critical', operationId);
      return 'allowed';
    }
    // Read the server state first: the local copy must match the cloud after the discard.
    await this.reconcile(await this.repo.readSignal(), operationId);
    this.schedule(0);
    return 'allowed';
  }

  subscribeFailures = (listener: () => void) => {
    const stopStatus = this.subscribe(listener);
    const stopStorage = this.subscribeStorage(listener);
    return () => { stopStatus(); stopStorage(); };
  };

  async resolveRecord(operationId: string, key: string, choice: RecordResolution['choice']) {
    await this.lock(() => {
      const { cache } = this.read();
      const operation = cache.operations.find(({ id }) => id === operationId);
      const conflict = cache.failures[operationId]?.records?.find((record) => record.key === key);
      if (!operation || operation.critical || !conflict || (choice === 'local' && !conflict.canKeepLocal)) return;
      const resolutions = { ...operation.resolutions, [key]: { choice, cloud: conflict.cloud, fields: conflict.fields } };
      const failures = { ...cache.failures };
      delete failures[operationId];
      const operations = cache.operations.map((item) => item.id === operationId ? { ...item, resolutions } : item);
      this.persist({ ...cache, failures, operations });
    });
    this.schedule(0);
  }

  async resolve(action: 'retry' | 'discard-critical', operationId?: string) {
    if (!operationId) {
      if (this.connectionIssue && classifySyncFailure(this.connectionIssue).reauth) this.restartObserver?.();
      this.connectionAttempts = 0;
      this.connectionRetryAt = undefined;
      this.observedSignal = undefined;
      this.schedule(0);
      return;
    }
    let discard = false;
    await this.lock(() => {
      const { cache } = this.read();
      const failure = cache.failures[operationId];
      if (!failure) return;
      if (action === 'discard-critical') {
        discard = failure.status === 'review' && cache.operations.some(({ id, critical }) => id === operationId && critical);
        return;
      }
      const failures = { ...cache.failures };
      delete failures[operationId];
      // A manual retry starts a fresh series of automatic attempts.
      const operations = cache.operations.map((item) => item.id === operationId ? { ...item, autoRetries: 0 } : item);
      this.persist({ ...cache, operations, failures });
    });
    if (discard) await this.reconcile(await this.repo.readSignal(), operationId);
    this.schedule(0);
  }

  getGuestNotice = () => this.guestNotice;

  private async refreshGuestNotice() {
    const request = ++this.guestRequest;
    try {
      const fingerprints = await guestFingerprints();
      if (request !== this.guestRequest || this.closed) return;
      const reviewed = this.legacy.read(guestReviewKey);
      if (!reviewed.ok) return;
      if (reviewed.value === 'yes' && this.legacy.write(guestReviewKey, JSON.stringify(fingerprints))) {
        this.guestNotice = false;
      } else {
        const seen = readFingerprints(reviewed.value);
        this.guestNotice = fingerprints.some((key) => !seen.includes(key));
      }
      this.listeners.forEach((listener) => listener());
    } catch { /* An unavailable browser store leaves guest data intact. */ }
  }

  async dismissGuestImport(fingerprints?: readonly string[]) {
    try {
      const reviewed = fingerprints ?? await guestFingerprints();
      await this.legacy.transact(guestReviewKey, () => {
        if (this.closed) return;
        const previous = this.legacy.read(guestReviewKey);
        if (!previous.ok || !this.legacy.write(guestReviewKey, JSON.stringify([...new Set([
          ...readFingerprints(previous.value), ...reviewed,
        ])]))) throw new UserDataError('storage');
      });
      await this.refreshGuestNotice();
    } catch { throw new UserDataError('storage'); }
  }

  getImportPrompt() {
    const guest = guestKeys.some((key) => {
      const item = userStorage.read(key);
      return item.ok && item.value !== null;
    }) || enumerateStorageKeys().some(isCookingKey);
    const previous = SYNC_KEYS.slice(0, 3).some((key) => {
      const item = this.legacy.read(key);
      return item.ok && item.value !== null;
    });
    return { guest, previous: previous || this.importReader('previous').progress.length > 0 };
  }

  private importReader(source: ImportSource) {
    if (source === 'guest') return { storage: userStorage, progress: enumerateStorageKeys().filter(isCookingKey) };
    const progress = enumerateStorageKeys().flatMap((key) => {
      const local = accountStorageLocalKey(this.uid, key);
      return local && isCookingKey(local) ? [local] : [];
    });
    return { storage: this.legacy, progress };
  }

  async reviewImport(source: ImportSource): Promise<EditableImport> {
    const { storage, progress } = this.importReader(source);
    // Use the same snapshot for the import and its acknowledgment.
    const snapshot = source === 'guest' ? guestSnapshots() : null;
    const fingerprints = snapshot ? await guestFingerprints(snapshot) : undefined;
    const { records, inventory, issues } = await previewGuestImport(snapshot ? storedReader(snapshot) : storage,
      currentMenuWeek(), snapshot ? Object.keys(snapshot).filter(isCookingKey) : progress);
    const stocks = inventory.flatMap(({ changes }) => changes.map(({ ingredientId, stock }) => ({
      collection: 'pantry' as const, id: ingredientId,
      data: { present: true, quantity: stock?.quantity ?? null, unit: stock?.unit ?? null, lastOperationId: '0'.repeat(64) },
    })));
    await this.reconcile(await this.repo.readSignal());
    const incoming = records as SyncRecord[];
    let { cache } = this.read();
    const requiresLots = incoming.some((record) => record.collection === 'pantryLots' || record.collection === 'cookingLotDeductions');
    if (requiresLots && !cache.cloud['pantryMigration/main'] && !(await this.ensurePantryLots())) {
      throw new UserDataError('review-required');
    }
    ({ cache } = this.read());
    const target = cache.cloud['pantryMigration/main'];
    let candidates = [...incoming, ...stocks];
    const possibleDuplicates: EditableImport['conflicts'] = [];
    if (target?.collection === 'pantryMigration') {
      if (!target.data.complete && !(await this.ensurePantryLots())) throw new UserDataError('review-required');
      ({ cache } = this.read());
      const namespace = source === 'guest' ? await this.guestPantryKey() : `previous:${this.uid}`;
      const remap = async (id: string) => `import-${await stableDigest(JSON.stringify([namespace, id]))}`;
      const legacy = legacyLotRecords(Object.fromEntries(candidates.map((record) => [recordKey(record), record])));
      const cloudLegacy = new Map(legacyLotRecords(cache.cloud).map((record) => [record.id, record]));
      const updated = await Promise.all([...incoming, ...legacy].map(async (record): Promise<SyncRecord | null> => {
        if (record.collection === 'pantryDetails') return null;
        if (record.collection === 'pantryLots') {
          // The matching aggregate could already have been imported by an older client.
          // Keep the original guest copy and surface an ambiguous match in import review.
          const prior = record.id.startsWith('legacy-') ? cloudLegacy.get(record.id) : undefined;
          const existing = cache.cloud[recordKey(record)];
          if (sameRecord(record, prior ?? null) && existing) {
            possibleDuplicates.push({ local: { ...record, id: await remap(record.id) }, cloud: existing });
            return null;
          }
          return { ...record, id: await remap(record.id), data: {
            ...record.data, customProductId: record.data.customProductId ? await remap(record.data.customProductId) : null,
          } };
        }
        if (record.collection === 'cookingLotDeductions') return { ...record, data: { ...record.data, lotId: await remap(record.data.lotId) } };
        return record;
      }));
      candidates = updated.filter((record): record is SyncRecord => record !== null);
    }
    const review: EditableImport = { records: [], conflicts: possibleDuplicates, unchanged: 0, issues: issues.length, skippedRelated: 0, guestFingerprints: fingerprints };
    for (const record of candidates) {
      const key = recordKey(record);
      const knownMissingPersonal = PERSONAL_COLLECTIONS.some((collection) => collection === record.collection) &&
        cache.cloud[key] === null;
      if (!Object.hasOwn(cache.cloud, key) || knownMissingPersonal) review.records.push(record);
      else if (sameRecord(cache.cloud[key], record)) review.unchanged++;
      else review.conflicts.push({ local: record, cloud: cache.cloud[key] });
    }
    // A date belongs to its original stock, and an imported deduction could otherwise be undone against unrelated stock.
    const groups = new Set(review.conflicts.map(({ local }) => importGroup(local)).filter(Boolean));
    const incomingStock = new Map(stocks.map((record) => [record.id, record]));
    if (review.records.some((record) => {
      if (record.collection !== 'cookingDeductions') return false;
      const id = record.data.ingredientId;
      const existing = cache.cloud[`pantry/${id}`] ?? null;
      return existing !== null && !sameRecord(existing, incomingStock.get(id) ?? null);
    })) groups.add('history');
    if (review.records.some((record) => record.collection === 'cookingLotDeductions' && groups.has(`lot/${record.data.lotId}`))) {
      groups.add('history');
    }
    const compatible = review.records.filter((record) => !groups.has(importGroup(record)));
    review.skippedRelated = review.records.length - compatible.length;
    review.records = compatible;
    return review;
  }

  private async guestPantryKey() {
    const key = 'smakota-guest-pantry-id';
    return withStorageTransaction(key, () => {
      const saved = userStorage.read(key);
      if (!saved.ok) throw new UserDataError('storage');
      if (saved.value) return saved.value;
      const value = newInventoryId();
      if (!userStorage.write(key, value)) throw new UserDataError('storage');
      return value;
    });
  }

  async importReviewed(review: EditableImport) {
    if (this.closed || !navigator.onLine) throw new UserDataError('unavailable');
    const records = review.records.filter(matchesUserDocument);
    const other = records.filter(({ collection }) => collection !== 'pantry');
    const stock = records.filter(({ collection }) => collection === 'pantry');
    for (const part of [...grouped(stock, STOCK_BATCH_LIMIT), ...grouped(other, 150)]) {
      await this.repo.applySync(part.map((after) => ({ before: null, after })),
        { operationId: newInventoryId(), kind: 'import', importing: true });
    }
    this.observedSignal = undefined;
    this.schedule(0);
  }
}

const guestReviewKey = 'guest-import-dismissed';
const guestKeys: readonly string[] = [CART_STORAGE_KEY, PLANNER_STORAGE_KEY, COOKBOOK_KEY, PERSONAL_RECIPES_KEY, assistantRecipesSchema.key, ...SETTINGS_KEYS];

function guestSnapshots(): SnapshotMap {
  return Object.fromEntries([...guestKeys, ...enumerateStorageKeys().filter(isCookingKey)].flatMap((key) => {
    const result = userStorage.read(key);
    return result.ok && result.value !== null ? [[key, result.value]] : [];
  }));
}

function readFingerprints(raw: string | null): string[] {
  try {
    const values: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(values) ? values.filter((item): item is string => typeof item === 'string') : [];
  } catch { return []; }
}

async function guestFingerprints(snapshot = guestSnapshots()): Promise<string[]> {
  // The fallback date here identifies legacy, undated records only for deduplication.
  const { records, issues } = await encodeRecords(snapshot, '2000-01-03', Object.keys(snapshot).filter(isCookingKey));
  return Promise.all([
    ...records.map((record) => stableDigest(JSON.stringify([recordKey(record),
      Object.entries(record.data).filter(([field]) => field !== 'position' && field !== 'lastOperationId').sort(([a], [b]) => a.localeCompare(b)),
    ]))),
    ...issues.map(({ source, reason }) => stableDigest(JSON.stringify([source, reason, snapshot[source] ?? null]))),
  ]);
}

function importGroup(record: SyncRecord) {
  switch (record.collection) {
    case 'menuEntries': case 'menuWeeks': case 'plannerPreferences': case 'recipeExclusions': return 'menu';
    case 'cookingHistory': case 'cookingDeductions': case 'cookingLotDeductions': return 'history';
    case 'preparedDishes': return `prepared/${record.id}`;
    case 'preparedDishUses': return `prepared/${record.data.dishId}`;
    case 'substitutions': return record.data.historyId ? 'history' : 'menu';
    case 'pantryLots': return `lot/${record.id}`;
    case 'pantry': return `stock/${record.id}`;
    case 'pantryDetails': return record.data.ingredientId ? `stock/${record.data.ingredientId}` : '';
    case 'collections': return `collection/${record.id}`;
    case 'collectionRecipes': return `collection/${record.data.collectionId}`;
    case 'shoppingLists': case 'shoppingItems': case 'shoppingPurchases': case 'shoppingTrips': case 'shoppingTripItems': return 'shopping';
    default: return '';
  }
}

function withoutDefaultExpectation(change: RecordChange, cloud: SyncRecord | null): RecordChange {
  if (!cloud && change.after && isSingletonCollection(change.after.collection)) {
    return { ...change, before: null };
  }
  return change;
}
