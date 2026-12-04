let database: Promise<IDBDatabase> | undefined;

function openTransactions(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('smakota-storage', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('transactions');
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        database = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Storage lock database is blocked'));
  }).catch((error) => {
    database = undefined;
    throw error;
  });
  return database;
}

async function serialize<T>(key: string, action: () => T): Promise<T> {
  const db = await openTransactions();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction('transactions', 'readwrite');
    const request = transaction.objectStore('transactions').get(key);
    let result: T;
    transaction.onabort = () => reject(transaction.error ?? new Error('Storage transaction aborted'));
    transaction.oncomplete = () => resolve(result);
    request.onsuccess = () => {
      try {
        result = action();
      } catch (error) {
        reject(error);
        transaction.abort();
      }
    };
  });
}

export async function withStorageTransaction<T>(key: string, action: () => T): Promise<T> {
  // The same IndexedDB guard is shared by tabs with and without Web Locks.
  if (!navigator.locks) return serialize(key, action);
  let acquired = false;
  try {
    return await navigator.locks.request(key, () => {
      acquired = true;
      return serialize(key, action);
    });
  } catch (error) {
    if (acquired) throw error;
    return serialize(key, action);
  }
}
