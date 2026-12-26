import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { safeStorage } from 'electron';

/**
 * Keeps the refresh token in main-process memory and, when OS encryption (DPAPI/Keychain/libsecret) is available,
 * on disk encrypted with Electron safeStorage. Without OS encryption the token is never written to disk.
 */
export class SessionStore {
  private token: string | null = null;
  private encryptionAvailable = false;

  constructor(private readonly filePath: string) {}

  /** Must be awaited after `app.whenReady()` and before the renderer loads. */
  async init(): Promise<void> {
    this.encryptionAvailable = await safeStorage.isAsyncEncryptionAvailable();
    if (!this.encryptionAvailable) return;
    try {
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(await readFile(this.filePath));
      this.token = result;
      if (shouldReEncrypt) await this.persist(result);
    } catch {
      this.token = null;
    }
  }

  get persists(): boolean {
    return this.encryptionAvailable;
  }

  get(): string | null {
    return this.token;
  }

  async set(token: string): Promise<void> {
    this.token = token;
    if (this.encryptionAvailable) await this.persist(token);
  }

  async clear(): Promise<void> {
    this.token = null;
    await rm(this.filePath, { force: true });
  }

  private async persist(token: string): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    // Replace in one step so a crash mid-write cannot leave a truncated token and sign the user out.
    const tempPath = `${this.filePath}.tmp`;
    await writeFile(tempPath, await safeStorage.encryptStringAsync(token), { mode: 0o600 });
    await rename(tempPath, this.filePath);
  }
}
