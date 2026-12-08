import { accountStorageKey, accountStorageLocalKey, createAccountStorage } from './accountStorage';
import { createUserRepository, SyncConflictError, UserDataError, type SyncSignal } from './repository';
import type { FirebaseServices } from './client';
import { ATOMIC_STOCK_LIMIT, SYNC_COLLECTIONS, STOCK_BATCH_LIMIT, matchesUserDocument, isSingletonCollection, signalCollection } from './userSchema';
import { userStorage, type UserStorage } from '@/src/lib/localStorage';
import { newInventoryId } from '@/src/lib/inventoryTransactions';
import { CART_STORAGE_KEY } from '@/src/lib/cartStorage';
import { PLANNER_STORAGE_KEY } from '@/src/lib/plannerStorage';
import type { MenuUndo } from '@/src/lib/mealPlan';
import { currentMenuWeek } from '@/src/lib/menuWeeks';
import { withStorageTransaction } from '@/src/lib/storageTransaction';
import { PERSONAL_COLLECTIONS } from '@/src/lib/accountOptions';
import { stableDigest } from './operations';
import { previewGuestImport } from './guestImport';
import { encodeRecords, isCookingKey, isMenuUndo, isSyncedKey, projectSnapshots, rebaseRecord, recordKey, repairCachedMenuLinks, sameRecord,
  snapshotChanges, storedReader, SETTINGS_KEYS, SYNC_KEYS, COOKBOOK_KEY, type RecordChange, type RecordResolution, type SnapshotMap, type SyncRecord, type SyncRecordConflict } from './syncRecords';

export type SyncStatus = 'saved' | 'syncing' | 'offline' | 'pending' | 'error' | 'conflict' | 'review';
export type CriticalKind = 'cook' | 'undo-cook' | 'purchase';
const criticalDependencies = {
  cook: ['menuEntries', 'substitutions', 'cookingHistory'],
  'undo-cook': [],
  purchase: ['shoppingItems', 'plannerPreferences', 'menuEntries', 'substitutions'],
} as const;
type Revisions = Partial<SyncSignal['versions']>;
type Failure = { operationId: string; status: 'error' | 'conflict' | 'review'; records?: SyncRecordConflict[];
  stagedAt?: string; reviewRequired?: boolean };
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
  menuUndo?: MenuUndo;
  claimed?: boolean;
};
type Cache = {
  version: 1;
  synced: boolean;
  signal: SyncSignal | null;
  cloud: Record<string, SyncRecord | null>;
  stockRevisions?: Record<string, number>;
  snapshots: SnapshotMap;
  operations: Operation[];
  acknowledged?: string[];
  failure?: Failure;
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
  return { version: 1, synced: false, signal: null, cloud: {}, snapshots, operations: [] };
}

function decodeCache(raw: string | null, storage: UserStorage): Cache {
  if (raw === null) return initialCache(storage);
  try {
    const cache: Cache = JSON.parse(raw);
    if (cache.version !== 1 || typeof cache.synced !== 'boolean' || !cache.snapshots || !cache.cloud ||
        !Array.isArray(cache.operations) || cache.operations.some((item) => !item.id || !item.before || !item.after)) throw new Error();
    return cache;
  } catch { throw new Error('Account sync cache could not be read'); }
}

function operationChanges(operation: Operation, cloud: Cache['cloud']) {
  const before = repairCachedMenuLinks(operation.before, cloud);
  const after = repairCachedMenuLinks(operation.after, cloud);
  return snapshotChanges(before, after, operation.week, operation.key);
}

function grouped<T>(items: readonly T[], size: number) {
  const result: T[][] = [];
  for (let start = 0; start < items.length; start += size) result.push(items.slice(start, start + size));
  return result;
}

const syncEvent = 'smakota-cloud-sync';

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
  private serverOffline = false;
  private guestNotice = false;
  private guestRequest = 0;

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
    if (!result.ok) throw new Error('Account storage is unavailable');
    return { raw: result.value, cache: decodeCache(result.value, this.legacy) };
  }

  private save(cache: Cache) {
    if (this.closed || !userStorage.write(this.cacheKey, JSON.stringify(cache))) return false;
    window.dispatchEvent(new CustomEvent(syncEvent, { detail: this.cacheKey }));
    return true;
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
    if (this.closed || (kind && (!navigator.onLine || !cache.synced || cache.operations.length || this.status === 'offline'))) return null;
    const relevantKeys = isCookingKey(key) ? [key] : key === 'smakota-cart' || key === 'smakota-planner'
      ? ['smakota-cart', 'smakota-planner'] : SETTINGS_KEYS.some((setting) => setting === key) ? SETTINGS_KEYS : [key];
    const before = Object.fromEntries(relevantKeys.flatMap((name) => {
      const saved = !cache.synced ? this.legacy.read(name) : null;
      const value = Object.hasOwn(cache.snapshots, name) ? cache.snapshots[name] : saved?.ok ? saved.value : null;
      return value === null ? [] : [[name, value]];
    }));
    if (before[key] === value) return 'unchanged';
    const last = cache.operations.at(-1);
    const combine = !kind && !menuUndo && !last?.critical && !last?.menuUndo && !last?.claimed && last?.key === key &&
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
    if (!this.save({ ...cache, snapshots, operations })) return null;
    if (!cache.failure) this.setStatus(navigator.onLine ? 'pending' : 'offline');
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
    return withStorageTransaction(this.cacheKey, () => {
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
    if (this.closed) return false;
    const { cache } = this.read();
    return cache.acknowledged?.includes(id) ?? false;
  }

  start() {
    const wake = () => this.schedule();
    const otherTab = (event: StorageEvent) => {
      if (event.key === this.cacheKey) wake();
      if (event.key === null || (event.key && (guestKeys.includes(event.key) || isCookingKey(event.key) ||
          event.key === accountStorageKey(this.uid, guestReviewKey)))) void this.refreshGuestNotice();
    };
    window.addEventListener('storage', otherTab);
    window.addEventListener('online', wake);
    window.addEventListener('offline', wake);
    const stopListening = this.repo.observeSync((signal) => {
      this.serverOffline = false;
      this.observedSignal = signal;
      wake();
    }, (offline) => {
      this.serverOffline = offline;
      this.setStatus(offline ? 'offline' : 'error');
      if (offline) this.schedule();
    });
    this.schedule(0);
    void this.refreshGuestNotice();
    const fallback = window.setInterval(() => {
      if (!['saved', 'conflict', 'review'].includes(this.status)) this.schedule(0);
    }, 15000);
    return () => {
      this.closed = true;
      clearTimeout(this.timer);
      window.clearInterval(fallback);
      window.removeEventListener('online', wake);
      window.removeEventListener('offline', wake);
      window.removeEventListener('storage', otherTab);
      stopListening();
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

  private async reconcile(nextSignal: SyncSignal | null, completed?: string, confirmed = false) {
    while (!this.closed) {
      const { raw, cache } = this.read();
      const olderSignal = cache.signal && (!nextSignal || cache.signal.revision > nextSignal.revision);
      const signal = olderSignal ? cache.signal : nextSignal;
      const changed = SYNC_COLLECTIONS.filter((name) => !cache.synced ||
        (name === 'pantry' && !cache.stockRevisions) ||
        (isSingletonCollection(name) && PERSONAL_COLLECTIONS.some((collection) => collection === name) &&
          !Object.hasOwn(cache.cloud, `${name}/main`)) ||
        (signal?.versions[signalCollection(name)] ?? 0) !== (cache.signal?.versions[signalCollection(name)] ?? 0));
      const operations = completed ? cache.operations.filter(({ id }) => id !== completed) : cache.operations;
      if (!changed.length && operations.length === cache.operations.length) return;

      const cloud = { ...cache.cloud };
      const stockRevisions = { ...cache.stockRevisions };
      // Paginate each collection; older cooking history is already in the UID cache on subsequent opens.
      await Promise.all(changed.map(async (name) => {
        let after: { time: NonNullable<SyncSignal>['time']; id: string } | undefined;
        do {
          const since = name === 'pantry' && !cache.stockRevisions ? undefined : cache.signal?.time;
          const page = await this.repo.readSyncChanges(name, since, after);
          for (const { key, record, revision } of page.documents) {
            cloud[key] = record;
            if (name === 'pantry' && revision !== null) stockRevisions[key.slice('pantry/'.length)] = revision;
          }
          after = page.next;
        } while (after && !this.closed);
      }));
      const overlay = { ...cloud };
      for (const operation of operations) {
        if (operation.critical) continue;
        try {
          for (const change of await operationChanges(operation, cloud)) {
            const record = (change.after ?? change.before)!;
            const id = recordKey(record);
            // Keep unsent edits visible with the pending/conflict indicator.
            const current = overlay[id] ?? null;
            const archived = cloud[id] === null && current === null;
            if (archived && ((record.collection === 'menuEntries' && !isMenuUndo(record, operation.menuUndo)) ||
              (record.collection === 'pantry' && (change.before || operation.stockRestores?.[record.id] !== stockRevisions[record.id])))) continue;
            const rebased = rebaseRecord(withoutDefaultExpectation(change, current), current, false, operation.resolutions?.[id]);
            overlay[id] = 'next' in rebased ? rebased.next : change.after;
          }
        } catch {
          // An unrepresentable local change stays in its original durable operation.
        }
      }
      const rows = Object.values(overlay).filter((record): record is SyncRecord => record !== null);
      const snapshots = projectSnapshots(rows, cache.snapshots);
      for (const operation of operations) {
        if (!operation.critical && cache.failure?.operationId === operation.id && cache.failure.status === 'error') {
          // Keep the failed draft in the queue without hiding a menu archive behind its stale snapshot.
          if (operation.key === PLANNER_STORAGE_KEY &&
              Object.entries(cloud).some(([key, record]) => record === null && key.startsWith('menuEntries/'))) continue;
          snapshots[operation.key] = repairCachedMenuLinks(operation.after, cloud)[operation.key];
        }
      }
      const saved = await withStorageTransaction(this.cacheKey, () => {
        if (this.closed) return true;
        if (this.read().raw !== raw) return false;
        if (!this.save({ ...cache, synced: true, signal, cloud, stockRevisions, snapshots, operations,
          ...(confirmed && completed && { acknowledged: [...(cache.acknowledged ?? []).slice(-23), completed] }),
          ...(completed === cache.failure?.operationId && { failure: undefined }) })) throw new Error('Cloud cache write failed');
        return true;
      });
      if (saved) return;
    }
  }

  private async process() {
    if (this.closed) return;
    if (!navigator.onLine) { this.setStatus('offline'); return; }
    let active: Operation | undefined;
    try {
      const { cache } = this.read();
      if (cache.operations.length || !cache.synced) this.setStatus('syncing');
      await this.reconcile(this.observedSignal === undefined ? await this.repo.readSignal() : this.observedSignal);

      while (!this.closed) {
        const current = await withStorageTransaction(this.cacheKey, () => {
          const { cache } = this.read();
          const [first, ...remaining] = cache.operations;
          if (this.closed || !first) return cache;
          // Reclassify conflicts saved by older versions using record-level comparisons.
          const legacyConflict = cache.failure?.status === 'conflict' && !cache.failure.records && !cache.failure.reviewRequired;
          if (cache.failure && !legacyConflict) return cache;
          if (first.claimed && !legacyConflict) return cache;
          const locked = { ...cache, ...(legacyConflict && { failure: undefined }), operations: [{ ...first, claimed: true }, ...remaining] };
          if (!this.save(locked)) throw new Error('Unable to save queued change');
          return locked;
        });
        active = current.operations[0];
        if (current.failure) { this.setStatus(current.failure.status); return; }
        if (!active) { this.setStatus(this.serverOffline ? 'offline' : 'saved'); return; }
        this.setStatus('syncing');
        const changes = (await operationChanges(active, current.cloud)).map((change) =>
          withoutDefaultExpectation(change, current.cloud[recordKey((change.after ?? change.before)!)] ?? null));
        const items = changes.filter(({ before, after }) => (after ?? before)?.collection === 'pantry');
        const other = changes.filter((change) => !items.includes(change));
        if (active.critical && (items.length > ATOMIC_STOCK_LIMIT || changes.length > 400)) throw new UserDataError('invalid-data');
        if (active.critical) {
          if (!active.sentParts) {
            await this.repo.applySync(changes, { operationId: active.id, kind: active.critical.kind,
              stockRestores: active.stockRestores, strictVersions: active.critical.versions, strictRevision: active.critical.versions ? undefined : active.critical.revision });
            await this.markSent(active.id, 1);
          }
        } else {
          const parts = [...grouped(items, STOCK_BATCH_LIMIT), ...grouped(other, 150)];
          for (let index = active.sentParts ?? 0; index < parts.length; index++) {
            await this.repo.applySync(parts[index], { operationId: `${active.id}:${index}`, kind: 'adjust',
              resolutions: active.resolutions, menuUndo: active.menuUndo, stockRestores: active.stockRestores });
            await this.markSent(active.id, index + 1);
          }
        }
        await this.reconcile(await this.repo.readSignal(), active.id, Boolean(active.critical));
      }
    } catch (error) {
      if (this.closed) return;
      if (!navigator.onLine || (error instanceof UserDataError && error.code === 'unavailable')) {
        this.setStatus('offline');
        return;
      }
      if (error instanceof UserDataError && error.code === 'retryable') {
        this.setStatus('pending');
        this.schedule(1000);
        return;
      }
      const records = error instanceof SyncConflictError ? error.records : undefined;
      const reviewRequired = Boolean(active?.critical && error instanceof UserDataError && ['conflict', 'review-required'].includes(error.code));
      const status = reviewRequired ? 'review' : records?.length ? 'conflict' : 'error';
      if (active) {
        const operationId = active.id;
        await withStorageTransaction(this.cacheKey, () => {
          const { cache } = this.read();
          if (cache.operations[0]?.id === operationId) this.save({ ...cache, failure: { operationId, status, records,
            stagedAt: active?.stagedAt, reviewRequired } });
        }).catch(() => {});
      }
      this.setStatus(status);
    }
  }

  private async markSent(id: string, count: number) {
    await withStorageTransaction(this.cacheKey, () => {
      const { cache } = this.read();
      const [first, ...rest] = cache.operations;
      if (first?.id !== id || (first.sentParts ?? 0) >= count) return;
      if (!this.save({ ...cache, operations: [{ ...first, sentParts: count }, ...rest] })) throw new Error('Could not confirm queued change');
    });
  }

  getFailure = () => {
    try {
      const { cache } = this.read();
      return cache.failure ? JSON.stringify({ ...cache.failure, critical: Boolean(cache.operations[0]?.critical) }) : '';
    } catch { return ''; }
  };

  async resolveRecord(operationId: string, key: string, choice: RecordResolution['choice']) {
    await withStorageTransaction(this.cacheKey, () => {
      const { cache } = this.read();
      const [first, ...rest] = cache.operations;
      const conflict = cache.failure?.records?.find((record) => record.key === key);
      if (!first || first.id !== operationId || first.critical || !conflict || (choice === 'local' && !conflict.canKeepLocal)) return;
      const resolutions = { ...first.resolutions, [key]: { choice, cloud: conflict.cloud, fields: conflict.fields } };
      if (!this.save({ ...cache, failure: undefined, operations: [{ ...first, resolutions }, ...rest] })) {
        throw new Error('Could not save the conflict decision');
      }
    });
    this.schedule(0);
  }

  async resolve(action: 'retry' | 'discard-critical') {
    let discard: string | undefined;
    await withStorageTransaction(this.cacheKey, () => {
      const { cache } = this.read();
      const [first] = cache.operations;
      if (!cache.failure || !first) return;
      if (action === 'discard-critical') {
        if (first.critical) discard = first.id;
        return;
      }
      if (!this.save({ ...cache, failure: undefined })) throw new Error('Could not retry the queued change');
    });
    if (discard) await this.reconcile(await this.repo.readSignal(), discard);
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
    const reviewed = fingerprints ?? await guestFingerprints();
    await this.legacy.transact(guestReviewKey, () => {
      if (this.closed) return;
      const previous = this.legacy.read(guestReviewKey);
      if (!previous.ok || !this.legacy.write(guestReviewKey, JSON.stringify([...new Set([
        ...readFingerprints(previous.value), ...reviewed,
      ])]))) throw new Error('Could not save the guest data review');
    });
    await this.refreshGuestNotice();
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
    const { cache } = this.read();
    const review: EditableImport = { records: [], conflicts: [], unchanged: 0, issues: issues.length, skippedRelated: 0, guestFingerprints: fingerprints };
    for (const record of [...records as SyncRecord[], ...stocks]) {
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
    const compatible = review.records.filter((record) => !groups.has(importGroup(record)));
    review.skippedRelated = review.records.length - compatible.length;
    review.records = compatible;
    return review;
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
    await this.reconcile(await this.repo.readSignal());
    if (review.guestFingerprints) await this.dismissGuestImport(review.guestFingerprints);
  }
}

const guestReviewKey = 'guest-import-dismissed';
const guestKeys: readonly string[] = [CART_STORAGE_KEY, PLANNER_STORAGE_KEY, COOKBOOK_KEY, ...SETTINGS_KEYS];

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
    case 'cookingHistory': case 'cookingDeductions': return 'history';
    case 'substitutions': return record.data.historyId ? 'history' : 'menu';
    case 'pantry': return `stock/${record.id}`;
    case 'pantryDetails': return record.data.ingredientId ? `stock/${record.data.ingredientId}` : '';
    case 'collections': return `collection/${record.id}`;
    case 'collectionRecipes': return `collection/${record.data.collectionId}`;
    case 'shoppingLists': case 'shoppingItems': return 'shopping';
    default: return '';
  }
}

function withoutDefaultExpectation(change: RecordChange, cloud: SyncRecord | null): RecordChange {
  if (!cloud && change.after && isSingletonCollection(change.after.collection)) {
    return { ...change, before: null };
  }
  return change;
}
