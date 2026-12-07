import { isPantryQuantity, isPantryUnit, type PantryStock } from '@/src/data/pantryStock';
import { asRecord } from '@/src/lib/localStorage';
import { isBoundedInteger } from '@/src/lib/domainValidation';
import { pantryItemIds } from '@/src/lib/inventoryTransactions';
import { STOCK_BATCH_LIMIT, userFields, type UserPayload } from './userSchema';

export type InventoryKind = UserPayload<'inventoryOperations'>['kind'];

export interface StockChange {
  ingredientId: string;
  expectedRevision: number | null;
  stock: PantryStock | null;
}

export interface InventoryCommand {
  kind: InventoryKind;
  sourceId: string;
  changes: StockChange[];
}

export async function stableDigest(value: string) {
  const hash = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function isInventoryCommand(value: unknown): value is InventoryCommand {
  const command = asRecord(value);
  if (!userFields.inventoryOperations.kind.accepts(command.kind) || typeof command.sourceId !== 'string' ||
      !command.sourceId.trim() || command.sourceId.length > 500 || !Array.isArray(command.changes) ||
      !command.changes.length || command.changes.length > STOCK_BATCH_LIMIT || Object.keys(command).length !== 3) return false;
  const ids = new Set<string>();
  return command.changes.every((raw) => {
    const { ingredientId, expectedRevision, stock } = asRecord(raw);
    if (typeof ingredientId !== 'string' || !pantryItemIds.has(ingredientId) || ids.has(ingredientId) ||
        (expectedRevision !== null && !isBoundedInteger(expectedRevision, 1, 2147483646)) ||
        Object.keys(asRecord(raw)).length !== 3) return false;
    ids.add(ingredientId);
    if (stock === null) return true;
    const data = asRecord(stock);
    return Object.keys(data).length === 2 && (data.quantity === null ? data.unit === null :
      isPantryUnit(data.unit) && isPantryQuantity(data.quantity, data.unit));
  });
}

export async function prepareInventoryCommand(command: InventoryCommand) {
  if (!isInventoryCommand(command)) throw new TypeError('Invalid inventory command.');
  const { kind, sourceId } = command;
  const changes = command.changes.map(({ ingredientId, expectedRevision, stock }) => ({
    ingredientId, expectedRevision, stock: stock && { quantity: stock.quantity, unit: stock.unit },
  })).sort((a, b) => a.ingredientId < b.ingredientId ? -1 : a.ingredientId > b.ingredientId ? 1 : 0);
  const [id, fingerprint] = await Promise.all([
    stableDigest(JSON.stringify([kind, sourceId])),
    stableDigest(JSON.stringify(changes)),
  ]);
  return { id, fingerprint, kind, changes };
}
