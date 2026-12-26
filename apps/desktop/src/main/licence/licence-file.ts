import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { LicenceStatus } from '@acp/agent-runtime';

export interface SavedLicence {
  key: string;
  aiWanted: boolean;
  status: LicenceStatus | null;
  checkedAt: number | null;
}

/** The part of Electron's safeStorage used here. */
export interface Cipher {
  isAsyncEncryptionAvailable(): Promise<boolean>;
  encryptStringAsync(text: string): Promise<Buffer>;
  decryptStringAsync(data: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>;
}

/** Keeps the licence key encrypted by the operating system. Without that encryption nothing is written to disk. */
export class LicenceFile {
  private canSave = false;
  private saves: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly path: string,
    private readonly cipher: Cipher,
  ) {}

  get persists(): boolean {
    return this.canSave;
  }

  async load(): Promise<SavedLicence | null> {
    this.canSave = await this.cipher.isAsyncEncryptionAvailable().catch(() => false);
    if (!this.canSave) return null;
    try {
      const { result } = await this.cipher.decryptStringAsync(await readFile(this.path));
      const saved = JSON.parse(result) as SavedLicence;
      return typeof saved.key === 'string' && typeof saved.aiWanted === 'boolean' ? saved : null;
    } catch {
      return null;
    }
  }

  /** One at a time, because every save goes through the same temporary file. */
  save(licence: SavedLicence | null): Promise<void> {
    const next = this.saves.then(async () => {
      if (!licence) return rm(this.path, { force: true });
      if (!this.canSave) return;
      await mkdir(dirname(this.path), { recursive: true });
      const temporary = `${this.path}.tmp`;
      await writeFile(temporary, await this.cipher.encryptStringAsync(JSON.stringify(licence)), { mode: 0o600 });
      await rename(temporary, this.path);
    });
    this.saves = next.catch(() => undefined);
    return next;
  }
}
