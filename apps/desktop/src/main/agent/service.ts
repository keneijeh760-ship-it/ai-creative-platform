import { randomUUID } from 'node:crypto';
import {
  type AgentLimits,
  type AgentState,
  Approvals,
  type BudgetCaps,
  type BudgetedModel,
  BudgetExceededError,
  type FolderRule,
  KeyedLock,
  ModelCallError,
  newAgentState,
  NotConfiguredError,
  runAgent,
  type RunControl,
  Scheduler,
} from '@acp/agent-runtime';
import { describeOwnStyle, type WatchedVideo } from '@acp/media-local';
import type { AgentActionKind, AgentDecision, AgentOverview, AgentTaskInput, AgentTaskStatus, AgentTaskView } from '@acp/ui';
import { userFacingError } from '../ipc-validation';
import { type AgentFiles, type AgentSettings, MAX_NOTES } from './agent-files';
import type { FolderAccess, FolderGrant } from './folder-access';
import { AGENT_SYSTEM, createTools, timelineProblems, type ToolDeps, verifyEffects } from './tools';

const USER_ID = 'local';
const MAX_OPEN_TASKS = 10;
const MAX_KEPT_TASKS = 40;
const seconds = (value: number): string => `${Math.round(value * 100) / 100} s`;

interface AgentTask {
  version: 1;
  id: string;
  projectId: string;
  status: AgentTaskStatus;
  error: string | null;
  canResume: boolean;
  folderIds: string[];
  folderNames: string[];
  capUsd: number;
  scripted: boolean;
  /** Full auto: the user wants no questions. */
  withoutAsking?: boolean;
  createdAt: string;
  /** What was wrong with the timeline before the task. The user may want it like that, so it is not reported. */
  problemsBefore?: string[];
  state: AgentState;
}

export interface AgentServiceOptions {
  files: AgentFiles;
  settings: AgentSettings;
  access: FolderAccess;
  /** Null when the spending record could not be read. */
  model: BudgetedModel | null;
  models: { small: string; fallback?: string; strong?: string };
  media: ToolDeps['media'];
  content: ToolDeps['content'];
  addSound?(projectId: string, soundId: string): Promise<{ id: string }>;
  /** Measures one finished video on this computer. Null when it is none. */
  watchVideo?(path: string, signal: AbortSignal): Promise<WatchedVideo | null>;
  /** Set when the model runs on this computer. */
  onThisComputer?: boolean;
  /** Says why AI cannot be used now, for example because the plan ended. Undefined leaves it to the model client. */
  aiProblem?: () => string | null | undefined;
  limits?: Partial<AgentLimits>;
  dialogs: { pickFolder(): Promise<string | null>; confirmChanges(folderName: string): Promise<boolean> };
  onChange(overview: AgentOverview): void;
}

function isTask(value: unknown): value is AgentTask {
  const task = value as AgentTask | null;
  return Boolean(task) && task!.version === 1 && typeof task!.id === 'string' && Array.isArray(task!.state?.messages) && Array.isArray(task!.state.records) && Array.isArray(task!.folderIds);
}

/** The newest ones. Each takes some seconds to watch. */
const MOST_WATCHED = 12;

const isOpen = (status: AgentTaskStatus): boolean => status === 'queued' || status === 'running' || status === 'waiting';

/** Runs agents in the main process and answers the Agents window. The window can only send ids and choices back. */
export class AgentService {
  private readonly tasks = new Map<string, AgentTask>();
  private readonly scheduler = new Scheduler(2);
  private readonly writers = new KeyedLock();
  private readonly approvals: Approvals;
  private readonly changes: Record<string, number> = {};
  private notifyTimer: NodeJS.Timeout | null = null;
  private closed = false;
  private folders: FolderGrant[];
  private rules: FolderRule[];
  private notes: string[];
  private style: string[];
  /** How far watching the user's videos is, or null. */
  private learning: { done: number; of: number } | null = null;
  private readonly stopLearning = new AbortController();
  private readonly caps: BudgetCaps;

  constructor(private readonly options: AgentServiceOptions) {
    const { settings, access } = options;
    this.folders = settings.folders.filter((folder) => {
      try {
        access.assertAllowedPlace(folder.path);
        return true;
      } catch {
        return false;
      }
    });
    this.rules = settings.rules.filter((rule) => this.folders.some((folder) => folder.id === rule.grantId));
    this.caps = settings.caps;
    this.notes = settings.notes ?? [];
    this.style = settings.style ?? [];
    this.approvals = new Approvals(this.rules, {
      onChange: () => this.changed(),
      onLog: (entry) => this.log({ type: 'approval', ...entry }),
      saveFolderRules: async (rules) => {
        this.rules = rules;
        await this.saveSettings();
      },
    });
  }

  /** Tasks that were running when the app closed are paused. The user decides whether they go on. */
  async load(): Promise<void> {
    for (const task of (await this.options.files.loadTasks()).filter(isTask)) {
      if (isOpen(task.status)) Object.assign(task, { status: 'paused', canResume: true, error: 'The app was closed while this task was running.' });
      this.tasks.set(task.id, task);
    }
  }

  /** Who gets what is sent. Shown only when the user is asked about sending something. */
  private receiver(): string {
    const { model, models, onThisComputer } = this.options;
    if (!model || model.client.scripted) return 'the scripted test model, which stays on this computer';
    if (onThisComputer) return 'the AI model on this computer';
    const vendors = [...new Set(Object.values(models).filter((id): id is string => Boolean(id)).map((id) => model.prices.get(id).vendor))];
    return `${vendors.join(' or ')}, through ${model.client.provider}`;
  }

  overview(): AgentOverview {
    const { model } = this.options;
    const configured = model?.client.configured() ?? false;
    const known = this.options.aiProblem?.();
    const problem = !model
      ? 'The app could not read its own AI records, so AI is switched off.'
      : known !== undefined
        ? known
        : configured
          ? null
          : 'AI is not set up on this computer.';
    return {
      setup: {
        ready: problem === null,
        problem,
        scripted: model?.client.scripted ?? false,
        onThisComputer: this.options.onThisComputer ?? false,
      },
      folders: this.folders.map(({ id, name, access }) => ({ id, name, access, rules: this.approvals.rules().filter((rule) => rule.grantId === id).map((rule) => rule.kind) })),
      approvals: this.approvals.list().map(({ id, taskId, kind, title, details, preview, allowed, readFiles, grantId }) => ({
        id, taskId, kind, title, details, preview: preview ?? null, allowed: [...allowed], readFiles, folderName: this.folders.find((folder) => folder.id === grantId)?.name ?? null,
      })),
      tasks: [...this.tasks.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((task) => this.view(task)),
      changes: { ...this.changes },
      notes: [...this.notes],
      style: [...this.style],
      learning: this.learning && { ...this.learning },
    };
  }

  private view(task: AgentTask): AgentTaskView {
    const { state } = task;
    return {
      id: task.id,
      projectId: task.projectId,
      instruction: state.instruction,
      status: task.status,
      error: task.error,
      canResume: task.canResume,
      plan: state.plan,
      steps: state.records.map((record) => ({
        id: record.callId,
        label: record.label,
        status: record.status === 'committing' ? 'running' : record.status,
        note: record.status === 'failed' || record.status === 'denied' ? (record.result ?? null) : null,
        at: record.startedAt,
      })),
      report: state.report,
      scripted: task.scripted,
      withoutAsking: task.withoutAsking ?? false,
      folders: task.folderNames,
      createdAt: task.createdAt,
    };
  }

  private changed(): void {
    if (this.closed) return;
    this.notifyTimer ??= setTimeout(() => {
      this.notifyTimer = null;
      if (!this.closed) this.options.onChange(this.overview());
    }, 60);
  }

  private log(entry: Record<string, unknown>): void {
    this.options.files.activity.append({ at: new Date().toISOString(), ...entry }).catch((error: unknown) => console.error('Agent activity could not be saved', userFacingError(error).message));
  }

  /** Something outside changed what the window shows, such as the licence. */
  refreshView(): void {
    this.changed();
  }

  /** Called for every model call, so the log shows what was sent where and what it cost. */
  logCall(entry: object): void {
    this.log({ type: 'model call', ...entry });
    this.changed();
  }

  private saveSettings(): Promise<void> {
    return this.options.files.saveSettings({ folders: this.folders, rules: this.rules, caps: this.caps, notes: this.notes, style: this.style });
  }

  async start(input: AgentTaskInput): Promise<void> {
    const { setup } = this.overview();
    const { model } = this.options;
    if (!model || !setup.ready) throw new Error(setup.problem ?? 'AI is not ready.');
    if ([...this.tasks.values()].filter((task) => isOpen(task.status)).length >= MAX_OPEN_TASKS) throw new Error(`At most ${MAX_OPEN_TASKS} tasks can be open at once.`);
    await this.options.content.open(input.projectId);
    const folders = input.folderIds.map((id) => this.folders.find((folder) => folder.id === id));
    if (folders.some((folder) => !folder)) throw new Error('One of those folders is no longer allowed.');
    const focus = input.focus ? ` The playhead is at ${seconds(input.focus.playheadSeconds)}.${input.focus.selection ? ` The user selected the clip from ${seconds(input.focus.selection.start)} to ${seconds(input.focus.selection.end)} on the timeline, so "this clip" means that one.` : ''}` : '';
    const context = folders.length > 0 ? `Allowed folders: ${folders.map((folder) => `${folder!.name} (${folder!.access === 'write' ? 'read and change' : 'read only'})`).join(', ')}.` : 'No folders are allowed for this task.';
    const task: AgentTask = {
      version: 1,
      id: randomUUID(),
      projectId: input.projectId,
      status: 'queued',
      error: null,
      canResume: false,
      folderIds: input.folderIds,
      folderNames: folders.map((folder) => folder!.name),
      capUsd: this.caps.taskUsd,
      scripted: model.client.scripted,
      withoutAsking: input.withoutAsking,
      createdAt: new Date().toISOString(),
      state: newAgentState(input.instruction, context + focus),
    };
    await this.options.files.saveTask(task);
    this.tasks.set(task.id, task);
    this.log({ type: 'task started', taskId: task.id, projectId: task.projectId, folders: task.folderNames, withoutAsking: task.withoutAsking });
    this.run(task, model);
    await this.dropOldTasks();
  }

  private run(task: AgentTask, model: BudgetedModel): void {
    const set = (status: AgentTaskStatus, error: string | null = null, canResume = false) => {
      Object.assign(task, { status, error, canResume });
      this.changed();
    };
    set('queued');
    if (task.withoutAsking) this.approvals.neverAsk(task.id);
    void this.scheduler.start(task.id, {
      onStart: () => set('running'),
      work: (control) => this.work(task, model, control, set),
      onEnd: async (end, failure) => {
        const known = failure instanceof BudgetExceededError || failure instanceof ModelCallError || failure instanceof NotConfiguredError;
        if (end === 'failed') set('failed', userFacingError(failure).message, known);
        else set(end, null, end === 'paused');
        if (end !== 'paused') this.approvals.forgetTask(task.id);
        this.log({ type: `task ${end}`, taskId: task.id, error: task.error, checks: task.state.report?.checks });
        if (!this.closed) await this.options.files.saveTask(task).catch(() => undefined);
      },
    });
  }

  private async work(task: AgentTask, model: BudgetedModel, control: RunControl, set: (status: AgentTaskStatus) => void): Promise<void> {
    const { models, media, content, access, files, addSound } = this.options;
    const folders = () => this.folders.filter((folder) => task.folderIds.includes(folder.id));
    const deps: ToolDeps = {
      projectId: task.projectId,
      media,
      // A model on this computer cannot read pictures.
      sees: !this.options.onThisComputer,
      content,
      access,
      folders,
      writers: this.writers,
      ...(addSound ? { addSound: (soundId: string) => addSound(task.projectId, soundId) } : {}),
      receiver: this.receiver(),
      instruction: task.state.instruction,
      addNote: (note) => this.addNote(note),
      onProjectChange: () => {
        this.changes[task.projectId] = (this.changes[task.projectId] ?? 0) + 1;
        this.changed();
      },
    };
    task.problemsBefore ??= (await timelineProblems(deps, control.signal).catch(() => [])).map(({ id }) => id);
    const logged = new Map<string, string>();
    await runAgent({
      taskId: task.id,
      userId: USER_ID,
      taskCapUsd: task.capUsd,
      state: task.state,
      model,
      models,
      system: this.system(),
      limits: this.options.limits,
      tools: createTools(deps),
      signal: control.signal,
      approve: async (ask, readFiles) => {
        const waiting = this.approvals.ask(task.id, ask, readFiles, control.signal);
        if (!this.approvals.list().some((item) => item.taskId === task.id)) return waiting;
        // Handled again below. Without this a pause at this moment would count as an unhandled failure.
        waiting.catch(() => undefined);
        set('waiting');
        try {
          await control.offSlot(() => waiting);
        } finally {
          if (!control.signal.aborted) set('running');
        }
      },
      save: async (state, durable) => {
        for (const { callId, tool, label, status, result } of state.records) {
          if (logged.get(callId) === status) continue;
          logged.set(callId, status);
          if (status !== 'running') this.log({ type: 'tool', taskId: task.id, tool, label, status, ...(status === 'failed' ? { note: result } : {}) });
        }
        await files.saveTask(task, durable);
        this.changed();
      },
      verify: async (effects) => {
        const checks = await verifyEffects(effects, { projectId: task.projectId, content, access, folders });
        if (!effects.some((effect) => effect.tool !== 'import_media' && (effect.proof as { type?: string }).type === 'timeline')) return checks;
        const problems = (await timelineProblems(deps, control.signal).catch(() => [])).filter(({ id }) => !task.problemsBefore!.includes(id));
        return [...checks, { label: 'Finished video', ok: problems.length === 0, note: problems.map(({ text }) => text).join('. ') || 'No black bars, holes or dark ending.' }];
      },
    });
  }

  async control(taskId: string, action: 'pause' | 'cancel' | 'resume' | 'remove'): Promise<void> {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error('That task no longer exists.');
    if (action === 'pause') return this.scheduler.stop(taskId, 'paused');
    if (action === 'cancel') {
      await this.scheduler.stop(taskId, 'cancelled');
      if (task.status === 'paused') {
        Object.assign(task, { status: 'cancelled', canResume: false, error: null });
        this.approvals.forgetTask(taskId);
        await this.options.files.saveTask(task);
      }
    } else if (action === 'resume') {
      const { model } = this.options;
      if (!model || !task.canResume || this.scheduler.isActive(taskId)) throw new Error('That task cannot go on.');
      if (task.scripted !== model.client.scripted) throw new Error('That task was started with another kind of model. Start a new one.');
      this.log({ type: 'task resumed', taskId });
      this.run(task, model);
    } else {
      if (this.scheduler.isActive(taskId)) throw new Error('Stop the task first.');
      this.tasks.delete(taskId);
      await this.options.files.removeTask(taskId);
    }
    this.changed();
  }

  decide(approvalId: string, decision: AgentDecision): void {
    this.approvals.decide(approvalId, decision);
  }

  async addFolder(): Promise<void> {
    const picked = await this.options.dialogs.pickFolder();
    if (!picked) return;
    const grant = await this.options.access.createGrant(picked, this.folders);
    this.folders = [...this.folders, grant];
    await this.saveSettings();
    this.log({ type: 'folder allowed', folder: grant.name });
    this.changed();
  }

  async setFolderAccess(folderId: string, access: 'read' | 'write'): Promise<void> {
    const folder = this.folders.find((item) => item.id === folderId);
    if (!folder) throw new Error('That folder is no longer allowed.');
    if (access === 'write' && folder.access !== 'write' && !(await this.options.dialogs.confirmChanges(folder.name))) return;
    this.folders = this.folders.map((item) => (item.id === folderId ? { ...item, access } : item));
    await this.saveSettings();
    this.log({ type: 'folder access changed', folder: folder.name, access });
    this.changed();
  }

  async removeFolder(folderId: string): Promise<void> {
    const folder = this.folders.find((item) => item.id === folderId);
    this.folders = this.folders.filter((item) => item.id !== folderId);
    await this.approvals.forgetFolder(folderId);
    if (folder) this.log({ type: 'folder removed', folder: folder.name });
    this.changed();
  }

  private system(): string {
    const list = (lines: string[]) => lines.map((line) => `- ${line}`).join('\n');
    return [
      AGENT_SYSTEM,
      ...(this.notes.length > 0 ? [`What the user wants in every video, in their own words. It goes before TASTE and recipes, and after what they ask for now:\n${list(this.notes)}`] : []),
      ...(this.style.length > 0 ? [`Measured in finished videos that the user chose as their style. Use it for pace, opening and length when they leave that open. It goes before TASTE and recipes, and after their own words:\n${list(this.style)}`] : []),
    ].join('\n');
  }

  private async addNote(note: string): Promise<void> {
    this.notes = [...this.notes.filter((item) => item.toLowerCase() !== note.toLowerCase()), note].slice(-MAX_NOTES);
    await this.saveSettings();
    this.changed();
  }

  /** Looks at the newest videos of an allowed folder. Only the lines it ends with are kept, and nothing leaves this computer. */
  async learnStyle(folderId: string): Promise<void> {
    const { access, watchVideo } = this.options;
    const folder = this.folders.find((item) => item.id === folderId);
    if (!folder || !watchVideo) throw new Error('That folder is no longer allowed.');
    if (this.learning) throw new Error('Your videos are already being watched.');
    const { signal } = this.stopLearning;
    this.learning = { done: 0, of: 0 };
    this.changed();
    try {
      const { entries } = await access.list(folder, '');
      const files = entries.filter((entry) => entry.kind === 'file' && /\.(mp4|mov|m4v|webm|mkv)$/i.test(entry.name)).slice(0, MOST_WATCHED);
      if (files.length === 0) throw new Error(`There are no videos directly in ${folder.name}.`);
      this.learning.of = files.length;
      const watched: WatchedVideo[] = [];
      for (const file of files) {
        this.changed();
        // One file that cannot be read does not stop the others.
        const video = await access.mediaPath(folder, file.name).then((path) => watchVideo(path, signal)).catch(() => null);
        signal.throwIfAborted();
        if (!this.folders.includes(folder)) throw new Error('That folder is no longer allowed.');
        if (video) watched.push(video);
        this.learning.done += 1;
      }
      const style = describeOwnStyle(watched);
      if (style.length === 0) throw new Error(`No edited videos were found in ${folder.name}. Choose a folder with finished videos, not raw recordings.`);
      this.style = style;
      await this.saveSettings();
      this.log({ type: 'style learned', videos: watched.length });
    } finally {
      this.learning = null;
      this.changed();
    }
  }

  async removeNote(note: string): Promise<void> {
    this.notes = this.notes.filter((item) => item !== note);
    this.style = this.style.filter((item) => item !== note);
    await this.saveSettings();
    this.changed();
  }

  async removeRule(folderId: string, kind: AgentActionKind): Promise<void> {
    await this.approvals.removeRule(folderId, kind);
    this.changed();
  }

  private async dropOldTasks(): Promise<void> {
    const done = [...this.tasks.values()].filter((task) => !isOpen(task.status) && !task.canResume).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    for (const task of done.slice(MAX_KEPT_TASKS)) {
      this.tasks.delete(task.id);
      await this.options.files.removeTask(task.id);
    }
  }

  /** Synchronous, because the app is about to exit. What is on disk is enough to go on from. */
  shutdown(): void {
    this.closed = true;
    if (this.notifyTimer) clearTimeout(this.notifyTimer);
    this.stopLearning.abort();
    void this.scheduler.stopAll('paused');
  }

  /** For tests: resolves when no task runs. */
  async stopAll(): Promise<void> {
    await this.scheduler.stopAll('paused');
  }
}
