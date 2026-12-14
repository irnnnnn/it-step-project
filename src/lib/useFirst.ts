import { isPantryExpired } from '@/src/lib/pantryDetails';
import type { PantryLot } from '@/src/lib/pantryLots';
import { preparedStatus, remainingServings, type PreparedDish, type PreparedStatus, type PreparedUse } from '@/src/lib/preparedDishes';

/** Days ahead that count as "expiring soon" for lots, the same window the recommendations use. */
export const USE_FIRST_DAYS = 3;
const dayMs = 86_400_000;

export type UseFirstLot = {
  kind: 'lot';
  /** The pantry lots group key: the ingredient id or the custom product id. */
  product: string;
  lot: PantryLot;
  status: 'expired' | 'today' | 'soon' | 'opened';
  /** The user's date this row is sorted by, or null when there is none. */
  date: string | null;
};
export type UseFirstDish = { kind: 'dish'; dish: PreparedDish; left: number; status: PreparedStatus; date: string | null };
export type UseFirstItem = UseFirstLot | UseFirstDish;

function lotStatus(lot: PantryLot, today: string): UseFirstLot['status'] | null {
  if (lot.depleted) return null;
  if (lot.expiresOn) {
    if (isPantryExpired(lot.expiresOn, today)) return 'expired';
    const days = Math.round((Date.parse(lot.expiresOn + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / dayMs);
    if (days === 0) return 'today';
    if (days <= USE_FIRST_DAYS) return 'soon';
  }
  return lot.openedOn ? 'opened' : null;
}

const rank = (date: string | null) => date ?? '9999-12-31';

/**
 * What to use first: lots that expire within a few days or are opened, and prepared dishes with portions left.
 * Sorted by the nearest date the user entered; rows without a date follow, oldest first. Expired rows are returned separately
 * and are never offered as food.
 */
export function getUseFirstItems(lotGroups: ReadonlyMap<string, readonly PantryLot[]>, dishes: readonly PreparedDish[], uses: readonly PreparedUse[], today: string) {
  const items: UseFirstItem[] = [];
  for (const [product, lots] of lotGroups) {
    for (const lot of lots) {
      const status = lotStatus(lot, today);
      if (status) items.push({ kind: 'lot', product, lot, status, date: lot.expiresOn });
    }
  }
  for (const dish of dishes) {
    const left = remainingServings(dish, uses);
    if (left > 0) items.push({ kind: 'dish', dish, left, status: preparedStatus(dish, today), date: dish.expiresOn });
  }
  const since = (item: UseFirstItem) => item.kind === 'dish' ? item.dish.cookedOn : item.lot.openedOn ?? item.lot.acquiredOn ?? '';
  const id = (item: UseFirstItem) => item.kind === 'dish' ? item.dish.id : item.lot.id;
  items.sort((a, b) => rank(a.date).localeCompare(rank(b.date)) || since(a).localeCompare(since(b)) || id(a).localeCompare(id(b)));
  return {
    current: items.filter((item) => item.status !== 'expired'),
    expired: items.filter((item) => item.status === 'expired'),
  };
}
