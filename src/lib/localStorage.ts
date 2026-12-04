const STORAGE_VERSION = 1;

export function readLocalValue(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocalValue(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // The app can still use its in-memory state when storage is unavailable.
  }
}

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function readStoredState(key: string, versions: readonly number[] = [STORAGE_VERSION]): Record<string, unknown> {
  return parseStoredState(readLocalValue(key), versions);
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

export function writeStoredState(key: string, data: object, version = STORAGE_VERSION): void {
  writeLocalValue(key, JSON.stringify({ version, data }));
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
