import { storageError } from './errors';

const NAME = 'creative-studio';
const VERSION = 1;
/** `files` and `dirs` hold the virtual project files. The others describe imported media. */
export type StoreName = 'files' | 'dirs' | 'media' | 'analysis' | 'frames';
const STORES: StoreName[] = ['files', 'dirs', 'media', 'analysis', 'frames'];

let opening: Promise<IDBDatabase> | null = null;

export function openDatabase(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((done, fail) => {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      for (const store of STORES)
        if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store);
    };
    request.onsuccess = () => {
      const database = request.result;
      const reset = () => {
        opening = null;
      };
      database.onclose = reset;
      database.onversionchange = () => {
        database.close();
        reset();
      };
      done(database);
    };
    request.onerror = () => fail(request.error);
    request.onblocked = () => fail(new Error('Creative Studio is open in an older tab. Close it and reload this page.'));
  }).catch((error: unknown) => {
    opening = null;
    throw error;
  });
  return opening;
}

/**
 * One transaction, all or nothing. `work` must queue its requests synchronously or from request callbacks.
 * Writes ask for strict durability, so "Saved" means the browser has flushed them.
 */
export async function transact<T>(
  stores: StoreName | StoreName[],
  mode: IDBTransactionMode,
  work: (transaction: IDBTransaction, result: (value: T) => void) => void,
): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((done, fail) => {
      let value: T;
      const transaction = database.transaction(stores, mode, { durability: 'strict' });
      transaction.oncomplete = () => done(value);
      transaction.onabort = () => fail(transaction.error ?? new DOMException('Aborted', 'AbortError'));
      work(transaction, (next) => {
        value = next;
      });
    });
  } catch (error) {
    throw storageError(error);
  }
}

export function readValue<T>(store: StoreName, key: string): Promise<T | undefined> {
  return transact<T | undefined>(store, 'readonly', (transaction, result) => {
    const request = transaction.objectStore(store).get(key);
    request.onsuccess = () => result(request.result as T | undefined);
  });
}

export function writeValue(store: StoreName, key: string, value: unknown): Promise<void> {
  return transact<void>(store, 'readwrite', (transaction) => {
    transaction.objectStore(store).put(value, key);
  });
}

export function deleteValues(store: StoreName, keys: string[]): Promise<void> {
  return transact<void>(store, 'readwrite', (transaction) => {
    for (const key of keys) transaction.objectStore(store).delete(key);
  });
}

export function readAll<T>(store: StoreName): Promise<T[]> {
  return transact<T[]>(store, 'readonly', (transaction, result) => {
    const request = transaction.objectStore(store).getAll();
    request.onsuccess = () => result(request.result as T[]);
  });
}
