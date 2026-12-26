import { randomUUID } from 'node:crypto';

/** What an agent can ask to do. The list is fixed in code; a model cannot add to it. */
export type ActionKind = 'edit_timeline' | 'import_media' | 'send_content' | 'write_new' | 'overwrite' | 'move' | 'export' | 'delete';
export type ApprovalDecision = 'once' | 'task' | 'folder' | 'deny';

/** Which answers the user may give. Deleting is always asked, and replacing or moving a file can never be allowed forever. */
export const ALLOWED_DECISIONS: Record<ActionKind, readonly ApprovalDecision[]> = {
  edit_timeline: ['once', 'task', 'deny'],
  import_media: ['once', 'task', 'folder', 'deny'],
  send_content: ['once', 'task', 'folder', 'deny'],
  write_new: ['once', 'task', 'folder', 'deny'],
  export: ['once', 'task', 'folder', 'deny'],
  overwrite: ['once', 'task', 'deny'],
  move: ['once', 'task', 'deny'],
  delete: ['once', 'deny'],
};

export interface ApprovalAsk {
  kind: ActionKind;
  /** The folder grant this falls under, or null for actions inside the project. */
  grantId: string | null;
  /** Written by the app, never by the model: the exact action and file. */
  title: string;
  details: string[];
  /** The text that would be written or sent, shortened for display. */
  preview?: string;
}

export interface PendingApproval extends ApprovalAsk {
  id: string;
  taskId: string;
  allowed: readonly ApprovalDecision[];
  /** Files this task has read. Their text may try to steer the agent, so the user is reminded. */
  readFiles: string[];
  askedAt: string;
}

export interface FolderRule {
  grantId: string;
  kind: ActionKind;
}

export class ApprovalDeniedError extends Error {
  constructor(title: string) {
    super(`The user said no to: ${title}. Do not try to reach the same result another way.`);
    this.name = 'ApprovalDeniedError';
  }
}

export interface ApprovalLogEntry {
  taskId: string;
  title: string;
  decision: ApprovalDecision | 'allowed by task rule' | 'allowed by folder rule' | 'allowed by full auto';
}

/** Holds every open question. Answers come only through `decide`, which is wired to the user interface and nothing else. */
export class Approvals {
  private readonly pending = new Map<string, { view: PendingApproval; resolve: (decision: ApprovalDecision) => void }>();
  private readonly taskRules = new Map<string, Set<string>>();
  private readonly freeTasks = new Set<string>();

  constructor(
    private folderRules: FolderRule[],
    private readonly hooks: {
      onChange: () => void;
      onLog: (entry: ApprovalLogEntry) => void;
      saveFolderRules: (rules: FolderRule[]) => Promise<void>;
    },
  ) {
    this.folderRules = folderRules.filter((rule) => ALLOWED_DECISIONS[rule.kind]?.includes('folder'));
  }

  list(): PendingApproval[] {
    return [...this.pending.values()].map((item) => item.view);
  }

  rules(): FolderRule[] {
    return this.folderRules.map((rule) => ({ ...rule }));
  }

  private static ruleKey(ask: Pick<ApprovalAsk, 'kind' | 'grantId'>): string {
    return `${ask.kind}:${ask.grantId ?? 'project'}`;
  }

  /** Resolves when the action may go ahead and throws when it may not. */
  async ask(taskId: string, ask: ApprovalAsk, readFiles: readonly string[], signal: AbortSignal): Promise<void> {
    const allowed = ALLOWED_DECISIONS[ask.kind];
    const log = (decision: ApprovalLogEntry['decision']) => this.hooks.onLog({ taskId, title: ask.title, decision });
    if (this.freeTasks.has(taskId)) return log('allowed by full auto');
    if (allowed.includes('folder') && ask.grantId !== null && this.folderRules.some((rule) => rule.grantId === ask.grantId && rule.kind === ask.kind)) {
      return log('allowed by folder rule');
    }
    if (allowed.includes('task') && this.taskRules.get(taskId)?.has(Approvals.ruleKey(ask))) return log('allowed by task rule');
    if (signal.aborted) throw new Error('Cancelled');
    const view: PendingApproval = {
      ...ask,
      id: randomUUID(),
      taskId,
      allowed: ask.grantId === null ? allowed.filter((decision) => decision !== 'folder') : allowed,
      readFiles: [...readFiles],
      askedAt: new Date().toISOString(),
    };
    const decision = await new Promise<ApprovalDecision>((resolve, reject) => {
      const abort = () => {
        this.pending.delete(view.id);
        this.hooks.onChange();
        reject(new Error('Cancelled'));
      };
      signal.addEventListener('abort', abort, { once: true });
      this.pending.set(view.id, {
        view,
        resolve: (answer) => {
          signal.removeEventListener('abort', abort);
          resolve(answer);
        },
      });
      this.hooks.onChange();
    });
    log(decision);
    if (decision === 'deny') throw new ApprovalDeniedError(ask.title);
    if (decision === 'task') {
      const rules = this.taskRules.get(taskId) ?? new Set();
      this.taskRules.set(taskId, rules.add(Approvals.ruleKey(ask)));
    }
    if (decision === 'folder' && ask.grantId !== null) {
      this.folderRules.push({ grantId: ask.grantId, kind: ask.kind });
      await this.hooks.saveFolderRules(this.rules());
    }
  }

  /**
   * The user chose full auto for this task, so nothing is asked. What it can reach is still held by the tools: only the
   * folders the user gave it, changes only where the user allowed them, and the recycle bin for what is replaced or deleted.
   */
  neverAsk(taskId: string): void {
    this.freeTasks.add(taskId);
  }

  decide(id: string, decision: ApprovalDecision): void {
    const item = this.pending.get(id);
    if (!item) throw new Error('That question is no longer open.');
    if (!item.view.allowed.includes(decision)) throw new Error('That answer is not allowed for this action.');
    this.pending.delete(id);
    item.resolve(decision);
    this.hooks.onChange();
  }

  /** Removing a folder also removes everything that was allowed in it, for running tasks too. */
  async forgetFolder(grantId: string): Promise<void> {
    this.folderRules = this.folderRules.filter((rule) => rule.grantId !== grantId);
    for (const rules of this.taskRules.values()) for (const key of rules) if (key.endsWith(`:${grantId}`)) rules.delete(key);
    for (const [id, item] of this.pending) if (item.view.grantId === grantId) this.decide(id, 'deny');
    await this.hooks.saveFolderRules(this.rules());
  }

  async removeRule(grantId: string, kind: ActionKind): Promise<void> {
    this.folderRules = this.folderRules.filter((rule) => rule.grantId !== grantId || rule.kind !== kind);
    await this.hooks.saveFolderRules(this.rules());
  }

  forgetTask(taskId: string): void {
    this.taskRules.delete(taskId);
    this.freeTasks.delete(taskId);
  }
}
