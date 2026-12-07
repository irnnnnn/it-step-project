import { useCallback, useEffect, useRef, useState } from 'react';
import { getStoredVersion, isCompatibleStoredState, parseStoredState, preserveStorageSnapshot, preservesSavedValues, reportStorageFailure, userStorage } from '@/src/lib/localStorage';
import { withStorageTransaction } from '@/src/lib/storageTransaction';

import { useUserDataScope } from './UserDataScope';

interface StateSchema<T> {
  key: string;
  version: number;
  versions: readonly number[];
  restore: (value: Record<string, unknown>, version?: number) => T;
}

export function useStoredUserState<T>({ key: storageKey, version, versions, restore }: StateSchema<T>) {
  const { keyFor } = useUserDataScope();
  const key = keyFor(storageKey);
  const decode = useCallback((raw: string | null) => {
    if (!isCompatibleStoredState(raw, versions)) {
      reportStorageFailure(key, 'incompatible');
      return restore({});
    }
    const value = parseStoredState(raw, versions);
    const storedVersion = getStoredVersion(raw);
    const data = restore(value, storedVersion);
    if (storedVersion === version && !preservesSavedValues(data, value)) reportStorageFailure(key, 'damaged');
    return data;
  }, [key, versions, version, restore]);
  const [snapshot, setSnapshot] = useState(() => {
    const read = userStorage.read(key);
    const raw = read.ok ? read.value : null;
    return { raw, data: decode(raw) };
  });
  const latest = useRef(snapshot);
  const publish = useCallback((next: typeof snapshot) => {
    if (next.raw === latest.current.raw && next.data === latest.current.data) return;
    latest.current = next;
    setSnapshot(next);
  }, []);

  const update = useCallback(async (apply: (current: T) => T, migrate = false): Promise<T> => {
    try {
      return await withStorageTransaction(key, () => {
        const read = userStorage.read(key);
        if (!read.ok) return latest.current.data;
        const raw = read.value;
        const current = raw === latest.current.raw ? latest.current.data : decode(raw);
        if (!isCompatibleStoredState(raw, versions)) {
          publish({ raw, data: current });
          return current;
        }
        const data = apply(current);
        const oldVersion = getStoredVersion(raw) ?? version;
        if (data === current && (!migrate || oldVersion === version)) {
          publish({ raw, data: current });
          return current;
        }
        if (raw !== null && (oldVersion !== version || !preservesSavedValues(current, parseStoredState(raw, versions)))) {
          if (!preserveStorageSnapshot(`${key}:backup:v${oldVersion}`, raw)) {
            publish({ raw, data: current });
            return current;
          }
        }
        const value = JSON.stringify({ version, data });
        if (value !== raw && !userStorage.write(key, value)) {
          publish({ raw, data: current });
          return current;
        }
        publish({ raw: value, data });
        return data;
      });
    } catch {
      reportStorageFailure(key, 'coordination');
      return latest.current.data;
    }
  }, [key, version, versions, decode, publish]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return;
      const read = userStorage.read(key);
      if (read.ok && read.value !== latest.current.raw) publish({ raw: read.value, data: decode(read.value) });
    };
    window.addEventListener('storage', sync);
    if (getStoredVersion(latest.current.raw) !== undefined && isCompatibleStoredState(latest.current.raw, versions) &&
        getStoredVersion(latest.current.raw) !== version) void update((current) => current, true);
    return () => window.removeEventListener('storage', sync);
  }, [key, version, versions, update, decode, publish]);

  const readLatest = useCallback(() => {
    const read = userStorage.read(key);
    if (!read.ok || !isCompatibleStoredState(read.value, versions)) return null;
    return read.value === latest.current.raw ? latest.current.data : decode(read.value);
  }, [key, versions, decode]);

  return [snapshot.data, update, readLatest] as const;
}
