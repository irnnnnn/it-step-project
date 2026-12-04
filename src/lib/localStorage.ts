const STORAGE_VERSION = 1;

export type StorageFailure = 'read' | 'quota' | 'write' | 'incompatible' | 'damaged' | 'coordination';

export interface UserStorage {
  read(key: string): { ok: true; value: string | null } | { ok: false };
  write(key: string, value: string): boolean;
}

const listeners = new Set<() => void>();
let failures: ReadonlyMap<string, StorageFailure> = new Map();

export function reportStorageFailure(key: string, failure?: StorageFailure) {
  if (failures.get(key) === failure) return;
  const next = new Map(failures);
  if (failure) next.set(key, failure);
  else next.delete(key);
  failures = next;
  listeners.forEach((listener) => listener());
}

export const getStorageFailures = () => failures;
export function subscribeStorageFailures(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function createUserStorage(getStorage: () => Pick<Storage, 'getItem' | 'setItem'>): UserStorage {
  return {
    read(key) {
      try {
        const value = getStorage().getItem(key);
        if (failures.get(key) === 'read') reportStorageFailure(key);
        return { ok: true, value };
      } catch {
        reportStorageFailure(key, 'read');
        return { ok: false };
      }
    },
    write(key, value) {
      try {
        const storage = getStorage();
        storage.setItem(key, value);
        if (storage.getItem(key) === value) {
          reportStorageFailure(key);
          return true;
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'QuotaExceededError') {
          reportStorageFailure(key, 'quota');
          return false;
        }
      }
      reportStorageFailure(key, 'write');
      return false;
    },
  };
}

export const userStorage = createUserStorage(() => window.localStorage);

export function readLocalValue(key: string): string | null {
  const result = userStorage.read(key);
  return result.ok ? result.value : null;
}

export function writeLocalValue(key: string, value: string): boolean {
  return userStorage.write(key, value);
}

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function readStoredState(key: string, versions: readonly number[] = [STORAGE_VERSION]): Record<string, unknown> {
  const raw = readLocalValue(key);
  if (!isCompatibleStoredState(raw, versions)) reportStorageFailure(key, 'incompatible');
  return parseStoredState(raw, versions);
}

function readCompatibleState(raw: string, versions: readonly number[]): Record<string, unknown> | undefined {
  try {
    const snapshot = asRecord(JSON.parse(raw));
    if (typeof snapshot.version !== 'number' || !versions.includes(snapshot.version)) return undefined;
    const data = asRecord(snapshot.data);
    return data === snapshot.data ? data : undefined;
  } catch {
    return undefined;
  }
}

export function isCompatibleStoredState(raw: string | null, versions: readonly number[]): boolean {
  return raw === null || readCompatibleState(raw, versions) !== undefined;
}

export function parseStoredState(raw: string | null, versions: readonly number[]): Record<string, unknown> {
  return raw === null ? {} : readCompatibleState(raw, versions) ?? {};
}

export function writeStoredState(key: string, data: object, version = STORAGE_VERSION): boolean {
  const current = userStorage.read(key);
  if (!current.ok) return false;
  if (!isCompatibleStoredState(current.value, [version])) {
    reportStorageFailure(key, 'incompatible');
    return false;
  }
  const value = JSON.stringify({ version, data });
  return current.value === value || writeLocalValue(key, value);
}

export function readIds<T extends string>(
  value: unknown,
  options: readonly { id: T }[],
  fallback: T[],
): T[] {
  if (!Array.isArray(value)) return fallback;
  const validIds = new Set<string>(options.map(({ id }) => id));
  return [...new Set(value.filter((id): id is T => typeof id === 'string' && validIds.has(id)))];
}

export function readInteger(value: unknown, min: number, max: number): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    ? value
    : undefined;
}

export function getStoredVersion(raw: string | null): number | undefined {
  try {
    const { version } = asRecord(JSON.parse(raw ?? 'null'));
    return typeof version === 'number' ? version : undefined;
  } catch {
    return undefined;
  }
}

export function preserveStorageSnapshot(key: string, raw: string): boolean {
  for (let index = 0; index < 10; index++) {
    const candidate = index === 0 ? key : `${key}:${index}`;
    const backup = userStorage.read(candidate);
    if (!backup.ok) return false;
    if (backup.value === raw) return true;
    if (backup.value === null) return userStorage.write(candidate, raw);
  }
  reportStorageFailure(key, 'write');
  return false;
}

// Defaults may add fields. Any original value changed by validation needs a recoverable snapshot.
export function preservesSavedValues(restored: unknown, original: unknown): boolean {
  if (Object.is(restored, original)) return true;
  if (typeof original !== 'object' || original === null || typeof restored !== 'object' || restored === null ||
      Array.isArray(original) !== Array.isArray(restored)) return false;
  return Object.entries(original).every(([key, value]) =>
    Object.hasOwn(restored, key) && preservesSavedValues((restored as Record<string, unknown>)[key], value));
}
