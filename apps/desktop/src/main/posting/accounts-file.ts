import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { PostPlatform } from '@acp/ui';
import type { Cipher } from '../licence/licence-file';

export interface SavedAccount {
  id: string;
  name: string;
  accessToken: string;
  refreshToken: string | null;
  /** When the access token stops working. */
  endsAt: number | null;
  reconnect?: boolean;
}
export type SavedAccounts = Partial<Record<PostPlatform, SavedAccount>>;

/** Sign-ins, encrypted by the operating system. Without that encryption they are kept only until the app closes. */
export class AccountsFile {
  private canSave = false;
  private saves: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly path: string,
    private readonly cipher: Cipher,
  ) {}

  async load(): Promise<SavedAccounts> {
    this.canSave = await this.cipher.isAsyncEncryptionAvailable().catch(() => false);
    if (!this.canSave) return {};
    try {
      const { result } = await this.cipher.decryptStringAsync(await readFile(this.path));
      const found = JSON.parse(result) as SavedAccounts;
      return Object.fromEntries(Object.entries(found).filter(([, item]) => typeof item?.accessToken === 'string' && typeof item.id === 'string' && typeof item.name === 'string'));
    } catch {
      return {};
    }
  }

  /** One at a time, because every save goes through the same temporary file. */
  save(accounts: SavedAccounts): Promise<void> {
    const text = JSON.stringify(accounts);
    const next = this.saves.then(async () => {
      if (Object.keys(accounts).length === 0) return rm(this.path, { force: true });
      if (!this.canSave) return;
      await mkdir(dirname(this.path), { recursive: true });
      const temporary = `${this.path}.tmp`;
      await writeFile(temporary, await this.cipher.encryptStringAsync(text), { mode: 0o600 });
      await rename(temporary, this.path);
    });
    this.saves = next.catch(() => undefined);
    return next;
  }
}
