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

export function readStoredState(key: string): Record<string, unknown> {
  const raw = readLocalValue(key);
  if (raw === null) return {};

  try {
    const snapshot = asRecord(JSON.parse(raw));
    return snapshot.version === STORAGE_VERSION ? asRecord(snapshot.data) : {};
  } catch {
    return {};
  }
}

export function writeStoredState(key: string, data: object): void {
  writeLocalValue(key, JSON.stringify({ version: STORAGE_VERSION, data }));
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
