import { userStorage, type UserStorage } from '@/src/lib/localStorage';
import { isOwnUid } from './userSchema';
import { isInventoryCommand, prepareInventoryCommand, type InventoryCommand } from './operations';
import { withStorageTransaction } from '@/src/lib/storageTransaction';

const inventoryDraftVersion = 1;
type AccountStorage = UserStorage & { transact<T>(key: string, action: () => T): Promise<T> };

const accountPrefix = 'smakota-account:';

export function accountStorageKey(uid: string, key: string) {
  if (!isOwnUid(uid)) throw new TypeError('Account UID is required.');
  return `${accountPrefix}${JSON.stringify([uid, key])}`;
}

export function isAccountStorageKey(key: string, uid?: string) {
  return uid === undefined ? key.startsWith(accountPrefix)
    : key.startsWith(`${accountPrefix}[${JSON.stringify(uid)},`);
}

export function accountStorageLocalKey(uid: string, physicalKey: string): string | null {
  if (!isAccountStorageKey(physicalKey, uid)) return null;
  try {
    const tuple: unknown = JSON.parse(physicalKey.slice(accountPrefix.length));
    if (!Array.isArray(tuple) || tuple.length !== 2 || tuple[0] !== uid || typeof tuple[1] !== 'string') return null;
    return tuple[1];
  } catch { return null; }
}

export function createAccountStorage(uid: string, storage: UserStorage = userStorage,
  coordinate = withStorageTransaction): AccountStorage {
  if (!isOwnUid(uid)) throw new TypeError('Account UID is required.');
  const scoped = (key: string) => accountStorageKey(uid, key);
  return {
    read: (key) => storage.read(scoped(key)),
    write: (key, value) => storage.write(scoped(key), value),
    transact: (key, action) => coordinate(scoped(key), action),
  };
}

function draftKey(id: string) {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new TypeError('Invalid inventory operation id.');
  return `pending-inventory:${id}`;
}

export async function stageInventoryCommand(storage: AccountStorage, command: InventoryCommand) {
  const prepared = await prepareInventoryCommand(command);
  const key = draftKey(prepared.id);
  const snapshot = JSON.stringify({ version: inventoryDraftVersion, command: {
    kind: prepared.kind, sourceId: command.sourceId, changes: prepared.changes,
  } });
  try {
    const saved = await storage.transact(key, () => {
      const current = storage.read(key);
      // Retain the first pending intent so another tab cannot alter it.
      return current.ok && (current.value === snapshot || (current.value === null && storage.write(key, snapshot)));
    });
    return { id: prepared.id, saved };
  } catch {
    return { id: prepared.id, saved: false };
  }
}

export async function readStagedInventoryCommand(storage: UserStorage, id: string):
  Promise<{ status: 'ready'; command: InventoryCommand } | { status: 'missing' | 'unavailable' | 'invalid' }> {
  const result = storage.read(draftKey(id));
  if (!result.ok) return { status: 'unavailable' };
  if (result.value === null) return { status: 'missing' };
  try {
    const { version, command } = JSON.parse(result.value);
    if (version === inventoryDraftVersion && isInventoryCommand(command) && (await prepareInventoryCommand(command)).id === id) {
      return { status: 'ready', command };
    }
  } catch { /* A damaged draft needs review before retry. */ }
  return { status: 'invalid' };
}
