import { classifySyncFailure } from '@/src/lib/firebase/syncIssues';

/** Localized [uk, en] message for a sync failure code or an error carrying one. */
export function syncErrorMessage(error: unknown): [string, string] {
  const online = typeof navigator === 'undefined' || navigator.onLine;
  const [uk, en] = classifySyncFailure(error, online).message;
  return [uk, en];
}

export function syncErrorHint(error: unknown): [string, string] {
  const online = typeof navigator === 'undefined' || navigator.onLine;
  const [uk, en] = classifySyncFailure(error, online).hint;
  return [uk, en];
}
