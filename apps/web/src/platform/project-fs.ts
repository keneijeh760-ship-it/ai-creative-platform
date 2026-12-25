import type { LocalContentFs } from '../../../desktop/src/main/local-project-content';
import type { LocalProjectFs } from '../../../desktop/src/main/local-projects';
import { transact } from './database';

interface StoredFile {
  data: string;
  mtimeMs: number;
}

function failure(code: 'ENOENT' | 'EEXIST', path: string): Error {
  return Object.assign(new Error(`${code}: ${path}`), { code });
}

/** Every key below a folder. "0" is the character after "/". */
const inside = (path: string) => IDBKeyRange.bound(`${path}/`, `${path}0`, false, true);

/**
 * The file operations the desktop project store needs, over IndexedDB. A rename is one transaction, which gives the
 * store's write-then-rename the same all-or-nothing result it has on disk.
 */
export const projectFs: LocalProjectFs & LocalContentFs = {
  mkdir: (path, options) =>
    transact<void>('dirs', 'readwrite', (transaction) => {
      const dirs = transaction.objectStore('dirs');
      if (options?.recursive) dirs.put(true, path);
      else dirs.add(true, path);
    }).catch((error: unknown) => {
      throw error instanceof DOMException && error.name === 'ConstraintError' ? failure('EEXIST', path) : error;
    }),
  readdir: (path) =>
    transact<string[]>(['dirs', 'files'], 'readonly', (transaction, result) => {
      const names = new Set<string>();
      const collect = (request: IDBRequest<IDBValidKey[]>) => {
        request.onsuccess = () => {
          for (const key of request.result) names.add(String(key).slice(path.length + 1).split('/')[0]!);
          result([...names]);
        };
      };
      collect(transaction.objectStore('dirs').getAllKeys(inside(path)));
      collect(transaction.objectStore('files').getAllKeys(inside(path)));
    }),
  async readFile(path) {
    const file = await transact<StoredFile | undefined>('files', 'readonly', (transaction, result) => {
      const request = transaction.objectStore('files').get(path);
      request.onsuccess = () => result(request.result as StoredFile | undefined);
    });
    if (!file) throw failure('ENOENT', path);
    return file.data;
  },
  writeFile: (path, data) => write(path, data),
  writeSynced: (path, data) => write(path, data),
  async rename(from, to) {
    const found = await transact<boolean>('files', 'readwrite', (transaction, result) => {
      const files = transaction.objectStore('files');
      const request = files.get(from);
      request.onsuccess = () => {
        result(request.result !== undefined);
        if (request.result === undefined) return;
        files.put(request.result, to);
        files.delete(from);
      };
    });
    if (!found) throw failure('ENOENT', from);
  },
  rm: (path, options) =>
    transact<void>(['dirs', 'files'], 'readwrite', (transaction) => {
      for (const name of ['dirs', 'files'] as const) {
        transaction.objectStore(name).delete(path);
        if (options?.recursive) transaction.objectStore(name).delete(inside(path));
      }
    }),
  async stat(path) {
    const found = await transact<{ file?: StoredFile; dir?: boolean }>(['dirs', 'files'], 'readonly', (transaction, result) => {
      const entry: { file?: StoredFile; dir?: boolean } = {};
      result(entry);
      const file = transaction.objectStore('files').get(path);
      file.onsuccess = () => (entry.file = file.result as StoredFile | undefined);
      const dir = transaction.objectStore('dirs').get(path);
      dir.onsuccess = () => (entry.dir = dir.result as boolean | undefined);
    });
    if (!found.file && !found.dir) throw failure('ENOENT', path);
    return { isDirectory: () => Boolean(found.dir), isFile: () => Boolean(found.file), mtimeMs: found.file?.mtimeMs };
  },
  // Durability is part of the transaction.
  syncDir: () => Promise.resolve(),
};

function write(path: string, data: string): Promise<void> {
  return transact<void>('files', 'readwrite', (transaction) => {
    transaction.objectStore('files').put({ data, mtimeMs: Date.now() } satisfies StoredFile, path);
  });
}
