import type { PantryLot } from '@/src/lib/pantryLots';

/**
 * Pantry stock with an unknown quantity is never treated as enough: the shopping list still buys the full amount.
 * The person can either give the remaining amount (which changes the calculation) or confirm that the purchase is
 * needed. A confirmation only quiets the prompt for the exact set of unknown lots it was given for: once a new
 * unknown lot appears, the prompt returns. Confirmations never change stock or the calculation.
 */
export const STOCK_CONFIRMATIONS_KEY = 'smakota-shopping-stock-confirmed';
const VERSION = 1;
const MAX_ENTRIES = 200;

export type StockConfirmations = Readonly<Record<string, string>>;

/** A stable signature of the active lots whose quantity is not known. Empty when every lot has a quantity. */
export function unknownStockSignature(lots: readonly PantryLot[] | undefined): string {
  return (lots ?? []).filter(({ stock, depleted }) => !depleted && stock.quantity === null)
    .map(({ id }) => id).sort().join('|');
}

export function readStockConfirmations(raw: string | null): StockConfirmations {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || (parsed as { version?: unknown }).version !== VERSION) return {};
    const data = (parsed as { data?: unknown }).data;
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return {};
    return Object.fromEntries(Object.entries(data).filter(([id, value]) =>
      /^[a-z0-9_:-]{1,160}$/i.test(id) && typeof value === 'string' && value.length > 0 && value.length <= 4000).slice(0, MAX_ENTRIES));
  } catch {
    return {};
  }
}

export function writeStockConfirmations(confirmations: StockConfirmations): string {
  return JSON.stringify({ version: VERSION, data: confirmations });
}

export function confirmStockPurchase(confirmations: StockConfirmations, pantryId: string, signature: string): StockConfirmations {
  if (!signature) return confirmations;
  const next = { ...confirmations };
  delete next[pantryId];
  const entries = Object.entries(next);
  return Object.fromEntries([...entries.slice(Math.max(0, entries.length - MAX_ENTRIES + 1)), [pantryId, signature]]);
}

export function isStockPurchaseConfirmed(confirmations: StockConfirmations, pantryId: string, signature: string) {
  return Boolean(signature) && confirmations[pantryId] === signature;
}

export type TapPoint = { x: number; y: number; sequence: number };

/**
 * In store mode a checked line moves to the purchased section, so the next line slides under the finger: the second
 * tap of a double tap would check a different line, or, before the line moves, uncheck the same one. A tap is that
 * accidental second tap only when it is the very next interaction (no other press or key in between), within
 * DOUBLE_TAP_MS, at nearly the same point. The window is measured with a timer rather than the clock.
 */
export const DOUBLE_TAP_MS = 450;
export function isAccidentalSecondTap(previous: TapPoint | null, next: TapPoint, distance = 32) {
  return Boolean(previous && next.sequence - previous.sequence === 1 &&
    Math.hypot(next.x - previous.x, next.y - previous.y) < distance);
}
