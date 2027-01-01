import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import { type ActionKind, ALLOWED_DECISIONS, BudgetLedger, type BudgetCaps, DEFAULT_CAPS, type FolderRule, type LedgerEntry, type LedgerStore } from '@acp/agent-runtime';
import { renameWithRetry } from '../local-project-content';
import type { FolderGrant } from './folder-access';

export interface AgentSettings {
  folders: FolderGrant[];
  rules: FolderRule[];
  caps: BudgetCaps;
  /** Lasting wishes of the user, in their own words. */
  notes?: string[];
  /** What was measured in finished videos that the user chose. */
  style?: string[];
}

async function writeJson(path: string, value: unknown, durable: boolean): Promise<void> {
  await fs.mkdir(dirname(path), { recursive: true });
  const temp = `${path}.tmp`;
  const handle = await fs.open(temp, 'w');
  try {
    await handle.writeFile(JSON.stringify(value), 'utf8');
    if (durable) await handle.sync();
  } finally {
    await handle.close();
  }
  await renameWithRetry(temp, path);
}

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(path, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

/** Lines are only added, one at a time. */
export class JsonLines {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly path: string) {}

  append(value: unknown, durable = false): Promise<void> {
    const write = this.queue.then(async () => {
      const handle = await fs.open(this.path, 'a');
      try {
        await handle.writeFile(`${JSON.stringify(value)}\n`, 'utf8');
        if (durable) await handle.sync();
      } finally {
        await handle.close();
      }
    });
    this.queue = write.catch(() => undefined);
    return write;
  }

  /** A last line without its line end was cut off by a crash. It is dropped, so the next line starts clean. */
  async read(): Promise<unknown[]> {
    await fs.mkdir(dirname(this.path), { recursive: true });
    const raw = await fs.readFile(this.path, 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return '';
      throw error;
    });
    const end = raw.lastIndexOf('\n') + 1;
    if (end < raw.length) await fs.truncate(this.path, Buffer.byteLength(raw.slice(0, end)));
    return raw.slice(0, end).split('\n').filter(Boolean).map((line) => JSON.parse(line) as unknown);
  }
}

/** What was spent. A damaged file stops AI use, because the limits could not be kept without it. */
export class FileLedgerStore implements LedgerStore {
  private readonly lines: JsonLines;

  constructor(path: string) {
    this.lines = new JsonLines(path);
  }

  async load(): Promise<LedgerEntry[]> {
    const entries = await this.lines.read();
    for (const entry of entries as Record<string, unknown>[]) {
      const known = entry?.kind === 'settle' || (entry?.kind === 'reserve' && typeof entry.day === 'string' && typeof entry.userId === 'string' && typeof entry.taskId === 'string');
      if (!known || typeof entry.id !== 'string' || !Number.isSafeInteger(entry.nano) || (entry.nano as number) < 0) throw new Error('The spending record is damaged.');
    }
    return entries as LedgerEntry[];
  }

  append(entry: LedgerEntry): Promise<void> {
    // A lost settlement is safe: the full reservation then counts as spent. A lost reservation would hide spending.
    return this.lines.append(entry, entry.kind === 'reserve');
  }
}

export const MAX_NOTES = 20;
const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

/** Anything that does not look right is left out. Fewer permissions is the safe direction. */
export function parseSettings(value: unknown): AgentSettings {
  const record = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const folders = (Array.isArray(record.folders) ? record.folders : []).filter(
    (item: FolderGrant | null): item is FolderGrant =>
      Boolean(item) && [item!.id, item!.name, item!.path, item!.device, item!.inode].every(isText) && (item!.access === 'read' || item!.access === 'write'),
  );
  const rules = (Array.isArray(record.rules) ? record.rules : []).filter(
    (rule: FolderRule | null): rule is FolderRule =>
      Boolean(rule) && folders.some((folder) => folder.id === rule!.grantId) && Boolean(ALLOWED_DECISIONS[rule!.kind as ActionKind]?.includes('folder')),
  );
  let caps = DEFAULT_CAPS;
  try {
    const saved = record.caps as Partial<BudgetCaps> | undefined;
    caps = BudgetLedger.checkCaps(Object.fromEntries(Object.entries(DEFAULT_CAPS).map(([name, normal]) => [name, saved?.[name as keyof BudgetCaps] ?? normal])) as unknown as BudgetCaps);
  } catch {
    // The defaults are the low, safe limits.
  }
  const notes = (Array.isArray(record.notes) ? record.notes : []).filter((note): note is string => isText(note) && note.length <= 200).slice(-MAX_NOTES);
  const style = (Array.isArray(record.style) ? record.style : []).filter((line): line is string => isText(line) && line.length <= 200).slice(0, MAX_NOTES);
  return { folders, rules, caps, notes, style };
}

export class AgentFiles {
  readonly activity: JsonLines;
  private saves: Promise<unknown> = Promise.resolve();

  constructor(private readonly dir: string) {
    this.activity = new JsonLines(join(dir, 'activity.jsonl'));
  }

  get ledgerPath(): string {
    return join(this.dir, 'spending.jsonl');
  }

  async loadSettings(): Promise<AgentSettings> {
    return parseSettings(await readJson(join(this.dir, 'settings.json')));
  }

  /** One at a time, because every save goes through the same temporary file. */
  private inOrder<T>(work: () => Promise<T>): Promise<T> {
    const next = this.saves.then(work);
    this.saves = next.catch(() => undefined);
    return next;
  }

  saveSettings(settings: AgentSettings): Promise<void> {
    const copy = structuredClone(settings);
    return this.inOrder(() => writeJson(join(this.dir, 'settings.json'), copy, true));
  }

  async loadTasks(): Promise<unknown[]> {
    const folder = join(this.dir, 'tasks');
    const names = (await fs.readdir(folder).catch(() => [])).filter((name) => /^[0-9a-f-]{36}\.json$/.test(name));
    return Promise.all(names.map((name) => readJson(join(folder, name))));
  }

  saveTask(task: { id: string; state?: { messages?: readonly object[] } }, durable = true): Promise<void> {
    // Pictures of the user's videos are never written down.
    const { state } = task;
    const copy = structuredClone(state?.messages ? { ...task, state: { ...state, messages: state.messages.map((message) => ('images' in message ? { ...message, images: undefined } : message)) } } : task);
    return this.inOrder(() => writeJson(join(this.dir, 'tasks', `${copy.id}.json`), copy, durable));
  }

  removeTask(id: string): Promise<void> {
    return this.inOrder(() => fs.rm(join(this.dir, 'tasks', `${id}.json`), { force: true }));
  }
}
