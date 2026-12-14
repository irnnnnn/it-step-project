import { useCallback, useEffect, useRef, useState } from 'react';
import { getStoredVersion, isCompatibleStoredState, parseStoredState, preserveStorageSnapshot, preservesSavedValues, reportStorageFailure } from '@/src/lib/localStorage';
import { withStorageTransaction } from '@/src/lib/storageTransaction';

import type { MenuUndo } from '@/src/lib/mealPlan';
import type { CriticalKind } from '@/src/lib/firebase/cloudSync';
import { useUserDataScope } from './UserDataScope';

interface StateSchema<T> {
  key: string;
  version: number;
  versions: readonly number[];
  auditVersions?: readonly number[];
  canWrite?: (value: Record<string, unknown>) => boolean;
  restore: (value: Record<string, unknown>, version?: number) => T;
}

export function useStoredUserState<T>({ key: storageKey, version, versions, restore, canWrite, auditVersions }: StateSchema<T>) {
  const { keyFor, storage, cloud } = useUserDataScope();
  const key = keyFor(storageKey);
  const decode = useCallback((raw: string | null) => {
    if (!isCompatibleStoredState(raw, versions)) {
      reportStorageFailure(key, 'incompatible');
      return restore({});
    }
    const value = parseStoredState(raw, versions);
    const storedVersion = getStoredVersion(raw);
    const data = restore(value, storedVersion);
    if (canWrite && !canWrite(value)) reportStorageFailure(key, 'damaged');
    if ((storedVersion === version || (storedVersion !== undefined && auditVersions?.includes(storedVersion))) && !preservesSavedValues(data, value)) reportStorageFailure(key, 'damaged');
    return data;
  }, [key, versions, version, restore, canWrite, auditVersions]);
  const [snapshot, setSnapshot] = useState(() => {
    const read = storage.read(key);
    const raw = read.ok ? read.value : null;
    return { raw, data: decode(raw) };
  });
  const latest = useRef(snapshot);
  const publish = useCallback((next: typeof snapshot) => {
    if (next.raw === latest.current.raw && next.data === latest.current.data) return;
    latest.current = next;
    setSnapshot(next);
  }, []);

  const update = useCallback(async (apply: (current: T) => T, migrate = false, kind?: CriticalKind, menuUndo?: MenuUndo): Promise<T> => {
    try {
      if (cloud && kind) await cloud.flushBeforeCritical();
      let critical: { id: string; data: T } | undefined;
      const result = await withStorageTransaction(key, () => {
        const read = storage.read(key);
        if (!read.ok) return latest.current.data;
        const raw = read.value;
        const current = raw === latest.current.raw ? latest.current.data : decode(raw);
        if (!isCompatibleStoredState(raw, versions)) {
          publish({ raw, data: current });
          return current;
        }
        const saved = parseStoredState(raw, versions);
        if (canWrite && !canWrite(saved)) {
          reportStorageFailure(key, 'damaged');
          return current;
        }
        const data = apply(current);
        const oldVersion = getStoredVersion(raw) ?? version;
        if (data === current && (!migrate || oldVersion === version)) {
          publish({ raw, data: current });
          return current;
        }
        if (raw !== null) {
          const damaged = !preservesSavedValues(current, saved);
          // Keep the original available for recovery until the user saves a change.
          if (data === current && auditVersions?.includes(oldVersion) && damaged) {
            publish({ raw, data: current });
            return current;
          }
          if ((oldVersion !== version || damaged) && !preserveStorageSnapshot(`${key}:backup:v${oldVersion}`, raw)) {
            publish({ raw, data: current });
            return current;
          }
        }
        const value = JSON.stringify({ version, data });
        if (cloud && kind && value !== raw) {
          const id = cloud.stageCritical(storageKey, value, kind);
          if (id) critical = { id, data };
          return current;
        }
        if (value !== raw && !(cloud && menuUndo ? cloud.stageMenuUndo(value, menuUndo) : storage.write(key, value))) {
          publish({ raw, data: current });
          return current;
        }
        publish({ raw: value, data });
        return data;
      });
      if (critical && cloud && await cloud.waitForOperation(critical.id)) return critical.data;
      return result;
    } catch {
      reportStorageFailure(key, 'coordination');
      return latest.current.data;
    }
  }, [key, version, versions, auditVersions, canWrite, decode, publish, storage, storageKey, cloud]);

  useEffect(() => {
    const refresh = () => {
      const read = storage.read(key);
      if (read.ok && read.value !== latest.current.raw) publish({ raw: read.value, data: decode(read.value) });
    };
    const sync = (event: StorageEvent) => { if (event.key === key || event.key === null) refresh(); };
    const unsubscribe = cloud?.subscribeStorage(refresh);
    window.addEventListener('storage', sync);
    refresh();
    if (getStoredVersion(latest.current.raw) !== undefined && isCompatibleStoredState(latest.current.raw, versions) &&
        getStoredVersion(latest.current.raw) !== version) void update((current) => current, true);
    return () => { window.removeEventListener('storage', sync); unsubscribe?.(); };
  }, [key, version, versions, update, decode, publish, storage, cloud]);

  const readLatest = useCallback(() => {
    const read = storage.read(key);
    if (!read.ok || !isCompatibleStoredState(read.value, versions)) return null;
    return read.value === latest.current.raw ? latest.current.data : decode(read.value);
  }, [key, versions, decode, storage]);

  return [snapshot.data, update, readLatest, snapshot.raw !== null] as const;
}
