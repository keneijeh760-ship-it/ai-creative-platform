import { createHash, randomUUID } from 'node:crypto';
import { type BigIntStats, constants, promises as fs, realpath } from 'node:fs';
import { basename, dirname, extname, join, parse, sep } from 'node:path';
import { ToolRefusal } from '@acp/agent-runtime';
import { isInside, isProtectedName, parseRelativePath, TEXT_EXTENSIONS } from './path-rules';

export interface FolderGrant {
  id: string;
  /** What the model and the user see. The absolute path stays in this process. */
  name: string;
  /** Real path at the time of the grant. */
  path: string;
  /** Identity of the folder, so another folder put in its place is noticed. */
  device: string;
  inode: string;
  access: 'read' | 'write';
  grantedAt: string;
}

export interface FolderEntry {
  name: string;
  kind: 'file' | 'folder';
  sizeBytes: number;
  /** When the file was last changed. 0 for a folder. */
  changedMs: number;
}

export interface TextFile {
  text: string;
  sizeBytes: number;
  sha256: string;
}

export interface FolderAccessOptions {
  /** Places that can never be granted: system folders and the app's own data. Real paths. */
  protectedRoots: string[];
  /** Moves a file to the recycle bin. Must fail instead of deleting for good. */
  trash(path: string): Promise<void>;
  /** True when a project uses this file as media. */
  inUse(path: string): Promise<boolean>;
}

export const MAX_TEXT_BYTES = 256 * 1024;
const MAX_LISTED = 200;
const MAX_VISITED = 3_000;
const MAX_FOUND = 50;
const MAX_DEPTH = 8;

const sha256 = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');
const codeOf = (error: unknown): string => (error as NodeJS.ErrnoException).code ?? '';
const sameFile = (a: BigIntStats, b: BigIntStats): boolean => a.dev === b.dev && a.ino === b.ino;

async function fileHash(path: string): Promise<string> {
  const hash = createHash('sha256');
  const handle = await fs.open(path, 'r');
  try {
    for await (const chunk of handle.createReadStream()) hash.update(chunk as Buffer);
  } finally {
    await handle.close().catch(() => undefined);
  }
  return hash.digest('hex');
}

interface Located {
  path: string;
  stat: BigIntStats | null;
}

/**
 * The only code through which an agent reaches files. Every call starts again from the grant and checks the real path on
 * disk, because anything checked earlier may have changed since.
 */
export class FolderAccess {
  constructor(private readonly options: FolderAccessOptions) {}

  /** Also used for grants read from disk, so a changed settings file cannot open a protected place. */
  assertAllowedPlace(path: string): void {
    if (parse(path).root === path) throw new Error('A whole drive cannot be allowed. Choose one folder in it.');
    for (const root of this.options.protectedRoots) {
      if (isInside(path, root, sep)) throw new Error('That folder belongs to Windows, an app or your user settings, so agents cannot use it.');
      if (isInside(root, path, sep)) throw new Error('That folder contains protected folders. Choose a smaller one, such as a project folder.');
    }
    if (path.slice(parse(path).root.length).split(sep).some(isProtectedName)) throw new Error('That folder is protected, so agents cannot use it.');
  }

  /** Turns a folder picked in the system dialog into a grant, or says why it cannot be one. */
  async createGrant(picked: string, existing: readonly FolderGrant[]): Promise<FolderGrant> {
    const real = await fs.realpath(picked).catch(() => null);
    const path = real && (await realNative(real));
    if (!path || path.startsWith('\\\\')) throw new Error('Choose a folder on this computer. Network folders are not supported.');
    this.assertAllowedPlace(path);
    const stat = await fs.lstat(path, { bigint: true });
    if (!stat.isDirectory()) throw new Error('Choose a folder.');
    if (existing.some((grant) => grant.path.toLowerCase() === path.toLowerCase())) throw new Error('That folder is already allowed.');
    const base = basename(path).replace(/[^\p{L}\p{N} ._()-]/gu, '_').slice(0, 60) || 'Folder';
    let name = base;
    for (let i = 2; existing.some((grant) => grant.name.toLowerCase() === name.toLowerCase()); i++) name = `${base} (${i})`;
    return { id: randomUUID(), name, path, device: String(stat.dev), inode: String(stat.ino), access: 'read', grantedAt: new Date().toISOString() };
  }

  /**
   * Walks from the granted folder to the target one step at a time. Links and junctions are refused at every step, even
   * when they point back inside. At the end the real path must be exactly the path that was walked.
   */
  private async locate(grant: FolderGrant, relative: string): Promise<Located> {
    const segments = parseRelativePath(relative);
    const root = await fs.lstat(grant.path, { bigint: true }).catch(() => null);
    if (!root?.isDirectory() || String(root.dev) !== grant.device || String(root.ino) !== grant.inode) {
      throw new ToolRefusal(`The folder ${grant.name} was moved or replaced. Ask the user to allow it again.`);
    }
    let path = grant.path;
    let stat: BigIntStats | null = root;
    for (const [i, segment] of segments.entries()) {
      path = join(path, segment);
      stat = await fs.lstat(path, { bigint: true }).catch((error: unknown) => {
        if (codeOf(error) === 'ENOENT') return null;
        throw new ToolRefusal('That file or folder could not be opened.');
      });
      const last = i === segments.length - 1;
      if (!stat && !last) throw new ToolRefusal(`The folder ${JSON.stringify(segments.slice(0, i + 1).join('/'))} does not exist in ${grant.name}.`);
      if (stat?.isSymbolicLink()) throw new ToolRefusal('That path goes through a link to another place, which agents cannot follow.');
      if (stat && !last && !stat.isDirectory()) throw new ToolRefusal(`${JSON.stringify(segment)} is not a folder.`);
    }
    // Catches what a step by step check cannot see, such as short names (PROGRA~1) that stand for a protected name.
    const real = await realNative(stat ? path : dirname(path));
    if (!real || real.normalize('NFC').toLowerCase() !== (stat ? path : dirname(path)).normalize('NFC').toLowerCase()) {
      throw new ToolRefusal('That path does not lead where it seems to, so it was not used. Write the full names of files and folders.');
    }
    return { path, stat };
  }

  private async locateFile(grant: FolderGrant, relative: string): Promise<{ path: string; stat: BigIntStats }> {
    const { path, stat } = await this.locate(grant, relative);
    if (!stat) throw new ToolRefusal(`${JSON.stringify(relative)} does not exist in ${grant.name}.`);
    if (!stat.isFile()) throw new ToolRefusal(`${JSON.stringify(relative)} is not a file.`);
    // A second name for the same file can sit outside the folder, where nobody allowed anything.
    if (stat.nlink > 1n) throw new ToolRefusal(`${JSON.stringify(relative)} is linked to another place on the disk, so agents cannot use it.`);
    return { path, stat };
  }

  async exists(grant: FolderGrant, relative: string): Promise<boolean> {
    return (await this.locate(grant, relative)).stat !== null;
  }

  async list(grant: FolderGrant, relative: string): Promise<{ entries: FolderEntry[]; hidden: number; more: number }> {
    const { path, stat } = await this.locate(grant, relative);
    if (!stat?.isDirectory()) throw new ToolRefusal(`${JSON.stringify(relative || '.')} is not a folder in ${grant.name}.`);
    const inside = await fs.readdir(path, { withFileTypes: true });
    const shown = inside.filter((entry) => !isProtectedName(entry.name) && (entry.isFile() || entry.isDirectory()));
    const all: FolderEntry[] = [];
    for (let i = 0; i < shown.length; i += 200)
      all.push(
        ...(await Promise.all(
          shown.slice(i, i + 200).map(async (entry): Promise<FolderEntry> => {
            const file = entry.isFile() ? await fs.lstat(join(path, entry.name)).catch(() => null) : null;
            return { name: entry.name, kind: entry.isFile() ? 'file' : 'folder', sizeBytes: file?.size ?? 0, changedMs: file?.mtimeMs ?? 0 };
          }),
        )),
      );
    // Folders first, then the newest file first, so that "my latest video" is never among the ones left out.
    all.sort((a, b) => Number(a.kind === 'file') - Number(b.kind === 'file') || b.changedMs - a.changedMs || a.name.localeCompare(b.name));
    await this.locate(grant, relative);
    return { entries: all.slice(0, MAX_LISTED), hidden: inside.length - shown.length, more: Math.max(0, all.length - MAX_LISTED) };
  }

  /** Looks at names only. File contents are read one at a time, each with its own permission. */
  async search(grant: FolderGrant, query: string, signal: AbortSignal): Promise<{ found: string[]; complete: boolean }> {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) throw new ToolRefusal('Say what to look for in the file names.');
    const found: string[] = [];
    const queue = [''];
    let visited = 0;
    while (queue.length > 0) {
      if (signal.aborted) throw new Error('Cancelled');
      const folder = queue.shift()!;
      const located = await this.locate(grant, folder).catch(() => null);
      if (!located?.stat?.isDirectory()) continue;
      for (const entry of await fs.readdir(located.path, { withFileTypes: true }).catch(() => [])) {
        if (++visited > MAX_VISITED || found.length >= MAX_FOUND) return { found, complete: false };
        if (isProtectedName(entry.name)) continue;
        const path = folder ? `${folder}/${entry.name}` : entry.name;
        if (entry.isDirectory() && path.split('/').length < MAX_DEPTH) queue.push(path);
        if (entry.isFile() && words.every((word) => path.toLowerCase().includes(word))) found.push(path);
      }
    }
    return { found, complete: true };
  }

  async readText(grant: FolderGrant, relative: string): Promise<TextFile> {
    if (!(TEXT_EXTENSIONS as readonly string[]).includes(extname(relative).toLowerCase())) {
      throw new ToolRefusal(`Only text files can be read: ${TEXT_EXTENSIONS.join(', ')}.`);
    }
    const { path, stat } = await this.locateFile(grant, relative);
    if (stat.size > BigInt(MAX_TEXT_BYTES)) throw new ToolRefusal(`${JSON.stringify(relative)} is larger than ${MAX_TEXT_BYTES / 1024} KB.`);
    const handle = await fs.open(path, 'r');
    try {
      const opened = await handle.stat({ bigint: true });
      const buffer = Buffer.alloc(MAX_TEXT_BYTES + 1);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      // Checked again after reading: what was opened must still be the file at this path, with no link on the way.
      const now = await this.locateFile(grant, relative);
      if (!sameFile(opened, stat) || !sameFile(opened, now.stat)) throw new ToolRefusal('That file changed while it was being read. Try again.');
      if (bytesRead > MAX_TEXT_BYTES) throw new ToolRefusal(`${JSON.stringify(relative)} is larger than ${MAX_TEXT_BYTES / 1024} KB.`);
      const data = buffer.subarray(0, bytesRead);
      let text: string;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(data);
      } catch {
        throw new ToolRefusal(`${JSON.stringify(relative)} is not plain UTF-8 text.`);
      }
      if (text.includes('\u0000')) throw new ToolRefusal(`${JSON.stringify(relative)} is not plain text.`);
      return { text, sizeBytes: bytesRead, sha256: sha256(data) };
    } finally {
      await handle.close();
    }
  }

  /** Makes one new folder inside an allowed one. An existing folder is left as it is. */
  async makeFolder(grant: FolderGrant, relative: string): Promise<void> {
    this.requireWrite(grant);
    const { path, stat } = await this.locate(grant, relative);
    if (stat && !stat.isDirectory()) throw new ToolRefusal(`${JSON.stringify(relative)} is a file, not a folder.`);
    if (stat) return;
    await fs.mkdir(path);
    await this.locate(grant, relative);
  }

  async hash(grant: FolderGrant, relative: string): Promise<string | null> {
    const { stat } = await this.locate(grant, relative);
    if (!stat) return null;
    return fileHash((await this.locateFile(grant, relative)).path);
  }

  private requireWrite(grant: FolderGrant): void {
    if (grant.access !== 'write') throw new ToolRefusal(`The folder ${grant.name} is read only. The user can allow changes in the Agents window.`);
  }

  /** Checks that need no change on disk, so a pointless question is never asked. */
  async checkNew(grant: FolderGrant, relative: string, extensions: readonly string[]): Promise<void> {
    this.requireWrite(grant);
    if (!extensions.includes(extname(relative).toLowerCase())) throw new ToolRefusal(`Only these types can be created here: ${extensions.join(', ')}.`);
    const { stat } = await this.locate(grant, relative);
    if (stat) throw new ToolRefusal(`${JSON.stringify(relative)} already exists in ${grant.name}.`);
  }

  async checkChange(grant: FolderGrant, relative: string): Promise<{ sizeBytes: number; sha256: string }> {
    this.requireWrite(grant);
    const { path, stat } = await this.locateFile(grant, relative);
    if (await this.options.inUse(path)) throw new ToolRefusal(`${JSON.stringify(relative)} is media used by a project, so agents cannot change, move or delete it.`);
    return { sizeBytes: Number(stat.size), sha256: await fileHash(path) };
  }

  /**
   * Writes next to the target first and then gives the finished file its name with a hard link, which fails when the name
   * is taken. Nothing is ever overwritten, and nobody sees half a file.
   */
  async create(grant: FolderGrant, relative: string, content: string | { copyOf: string }, extensions: readonly string[], options: { replaceSha256?: string; tempId?: string } = {}): Promise<string> {
    const { replaceSha256, tempId = randomUUID() } = options;
    if (replaceSha256 === undefined) await this.checkNew(grant, relative, extensions);
    const { path } = await this.locate(grant, relative);
    const temp = join(dirname(path), `.acp-${tempId}.tmp`);
    const handle = await fs.open(temp, 'wx');
    let written: BigIntStats;
    try {
      try {
        if (typeof content === 'string') await handle.writeFile(content, 'utf8');
        else {
          const source = await fs.open(content.copyOf, 'r');
          try {
            for await (const chunk of source.createReadStream()) await handle.write(chunk as Buffer);
          } finally {
            await source.close().catch(() => undefined);
          }
        }
        await handle.sync();
        written = await handle.stat({ bigint: true });
      } finally {
        await handle.close();
      }
      const hash = await fileHash(temp);
      // The folder must still be the checked one. If it was swapped, the finished file is not in it and the link fails.
      await this.locate(grant, relative);
      const there = await fs.lstat(temp, { bigint: true });
      if (!sameFile(there, written)) throw new ToolRefusal('The folder changed while the file was being written. Nothing was changed.');
      if (replaceSha256 !== undefined) {
        const old = await this.checkChange(grant, relative);
        if (old.sha256 !== replaceSha256) throw new ToolRefusal('That file changed after the user was asked, so it was left alone. Read it again.');
        await this.options.trash(path);
      }
      await publish(temp, path);
      return hash;
    } finally {
      await fs.rm(temp, { force: true }).catch(() => undefined);
    }
  }

  /** Clears what a crash left behind next to a file that was being written. */
  async removeTemp(grant: FolderGrant, relative: string, tempId: string): Promise<void> {
    if (!/^[0-9a-f-]{36}$/.test(tempId)) return;
    await fs.rm(join(dirname((await this.locate(grant, relative)).path), `.acp-${tempId}.tmp`), { force: true });
  }

  async move(from: { grant: FolderGrant; path: string }, to: { grant: FolderGrant; path: string }, approvedSha256: string): Promise<void> {
    const old = await this.checkChange(from.grant, from.path);
    if (old.sha256 !== approvedSha256) throw new ToolRefusal('That file changed after the user was asked, so it was left alone.');
    await this.checkMoveTarget(from.path, to);
    const source = await this.locateFile(from.grant, from.path);
    const target = await this.locate(to.grant, to.path);
    try {
      await publish(source.path, target.path);
    } catch (error) {
      if (codeOf(error) === 'EXDEV') throw new ToolRefusal('Files can only be moved between folders on the same drive.');
      throw error;
    }
    const moved = await fs.lstat(target.path, { bigint: true });
    try {
      await this.locate(to.grant, to.path);
    } catch (error) {
      // The target folder was swapped in between. The original is still in place, so only the new name is taken back.
      if (sameFile(moved, source.stat)) await fs.unlink(target.path).catch(() => undefined);
      throw error;
    }
    const left = await fs.lstat(source.path, { bigint: true });
    // Only the old name of the same file is removed. A copy on a disk without links goes to the recycle bin instead.
    if (sameFile(moved, left)) await fs.unlink(source.path);
    else await this.options.trash(source.path);
  }

  async checkMoveTarget(fromPath: string, to: { grant: FolderGrant; path: string }): Promise<void> {
    this.requireWrite(to.grant);
    if (extname(fromPath).toLowerCase() !== extname(to.path).toLowerCase()) throw new ToolRefusal('A move must keep the file type.');
    if ((await this.locate(to.grant, to.path)).stat) throw new ToolRefusal(`${JSON.stringify(to.path)} already exists in ${to.grant.name}.`);
  }

  async recycle(grant: FolderGrant, relative: string, approvedSha256: string): Promise<void> {
    const old = await this.checkChange(grant, relative);
    if (old.sha256 !== approvedSha256) throw new ToolRefusal('That file changed after the user was asked, so it was left alone.');
    await this.options.trash((await this.locateFile(grant, relative)).path);
  }

  /** For handing a media file to the importer, which reads it where it is. */
  async mediaPath(grant: FolderGrant, relative: string): Promise<string> {
    return (await this.locateFile(grant, relative)).path;
  }
}

function realNative(path: string): Promise<string | null> {
  return new Promise((resolve) => realpath.native(path, (error, value) => resolve(error ? null : value)));
}

/** Gives a file a second name and fails when the name is taken. Disks without links get an exclusive copy. */
async function publish(from: string, to: string): Promise<void> {
  try {
    await fs.link(from, to);
  } catch (error) {
    const code = codeOf(error);
    if (code === 'EEXIST') throw new ToolRefusal('A file with that name appeared in the meantime. Nothing was overwritten.');
    if (code !== 'EPERM' && code !== 'ENOTSUP' && code !== 'ENOSYS' && code !== 'EISDIR') throw error;
    await fs.copyFile(from, to, constants.COPYFILE_EXCL).catch((failure: unknown) => {
      if (codeOf(failure) === 'EEXIST') throw new ToolRefusal('A file with that name appeared in the meantime. Nothing was overwritten.');
      throw failure;
    });
  }
}
