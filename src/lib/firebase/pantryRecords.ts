import { legacyLots, restoreCart } from '@/src/lib/cartStorage';
import type { PantryLot, PantryLots } from '@/src/lib/pantryLots';
import { stableDigest } from './operations';
import type { SyncRecord } from './syncRecords';
import type { UserPayload } from './userSchema';

export function pantryLotRecord({ id, stock, depleted, ...details }: PantryLot): Extract<SyncRecord, { collection: 'pantryLots' }> {
  return { collection: 'pantryLots', id, data: { ...details, customProductId: details.ingredientId === null ? details.customProductId ?? id : null, ...stock, depleted: Boolean(depleted) } };
}

export function fromPantryLotRecord(id: string, { quantity, unit, depleted, customProductId, ...details }: UserPayload<'pantryLots'>) {
  return { ...details, id, ...(customProductId && { customProductId }), stock: { quantity, unit }, ...(depleted && { depleted: true }) };
}

export function legacyLotRecords(records: Readonly<Record<string, SyncRecord | null>>) {
  const pantryStock: Record<string, unknown> = {};
  const pantryDetails: Record<string, unknown> = {};
  for (const record of Object.values(records)) {
    if (record?.collection === 'pantry' && record.data.present) pantryStock[record.id] = record.data;
    if (record?.collection === 'pantryDetails') {
      const { quantity, unit, ...details } = record.data;
      pantryDetails[record.id] = { ...details, stock: { quantity, unit } };
    }
  }
  return fromLots(legacyLots(restoreCart({ pantryStock, pantryDetails })));
}

function fromLots(lots: PantryLots) {
  return Object.values(lots).map(pantryLotRecord);
}

export async function pantryLotFingerprint(records: readonly ReturnType<typeof pantryLotRecord>[]) {
  const sorted = [...records].sort((a, b) => a.id.localeCompare(b.id));
  return stableDigest(JSON.stringify(sorted.map(({ id, data }) => [id, Object.entries(data).sort(([a], [b]) => a.localeCompare(b))])));
}
