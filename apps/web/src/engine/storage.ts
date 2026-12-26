/** Private files in the origin's own storage. Usable from a worker. */
export async function openFolder(name: string): Promise<FileSystemDirectoryHandle> {
  return (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
}

export async function removeStored(folder: string, name: string): Promise<void> {
  try {
    await (await openFolder(folder)).removeEntry(name);
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
  }
}

export async function readStored(folder: string, name: string): Promise<File | null> {
  try {
    return await (await (await openFolder(folder)).getFileHandle(name)).getFile();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return null;
    throw error;
  }
}

/** Workers only, so the DOM types this project compiles against leave it out. */
export interface SyncFile {
  write(data: Uint8Array<ArrayBuffer>, options: { at: number }): number;
  truncate(size: number): void;
  getSize(): number;
  flush(): void;
  close(): void;
}

export async function openForWriting(folder: string, name: string): Promise<SyncFile> {
  const file = (await (await openFolder(folder)).getFileHandle(name, { create: true })) as FileSystemFileHandle & {
    createSyncAccessHandle(): Promise<SyncFile>;
  };
  const handle = await file.createSyncAccessHandle();
  handle.truncate(0);
  return handle;
}

/** A sync handle can write fewer bytes than asked when the disk is nearly full, without throwing. */
export function writeFully(handle: SyncFile, data: Uint8Array<ArrayBuffer>, at: number): void {
  let done = 0;
  while (done < data.byteLength) {
    const written = handle.write(data.subarray(done), { at: at + done });
    if (written <= 0) throw new DOMException('No space left', 'QuotaExceededError');
    done += written;
  }
}
