/** What the agent service in the desktop main process shows and accepts. Absolute paths never appear here. */

export type AgentActionKind = 'edit_timeline' | 'import_media' | 'send_content' | 'write_new' | 'overwrite' | 'move' | 'export' | 'delete';
export type AgentDecision = 'once' | 'task' | 'folder' | 'deny';
export type AgentTaskStatus = 'queued' | 'running' | 'waiting' | 'paused' | 'finished' | 'failed' | 'cancelled';

export interface AgentFolderView {
  id: string;
  name: string;
  access: 'read' | 'write';
  /** Actions that no longer ask in this folder. */
  rules: AgentActionKind[];
}

export interface AgentApprovalView {
  id: string;
  taskId: string;
  kind: AgentActionKind;
  title: string;
  details: string[];
  preview: string | null;
  allowed: AgentDecision[];
  folderName: string | null;
  /** Files the task has read. Their text can try to steer an agent. */
  readFiles: string[];
}

export interface AgentStepView {
  id: string;
  label: string;
  status: 'running' | 'done' | 'failed' | 'denied';
  /** Why it failed or was refused. */
  note: string | null;
  at: string;
}

export interface AgentTaskView {
  id: string;
  projectId: string;
  instruction: string;
  status: AgentTaskStatus;
  /** Why it stopped. */
  error: string | null;
  canResume: boolean;
  plan: { title: string; status: 'todo' | 'doing' | 'done' }[];
  steps: AgentStepView[];
  notices: string[];
  report: { summary: string; leftUndone: string[]; checks: { label: string; ok: boolean; note: string }[] } | null;
  costUsd: number;
  capUsd: number;
  models: string[];
  /** True when the test model produced this. It is not AI. */
  scripted: boolean;
  withoutAsking?: boolean;
  folders: string[];
  createdAt: string;
}

export interface AgentOverview {
  setup: {
    ready: boolean;
    /** Why it is not ready. */
    problem: string | null;
    scripted: boolean;
    /** Who receives what is sent. */
    provider: string;
    /** The model itself runs here, so nothing is sent anywhere. */
    onThisComputer?: boolean;
    vendors: string[];
    model: string;
    pricesCheckedOn: string;
    pricesAreOld: boolean;
  };
  budget: { todayUsd: number; dailyCapUsd: number; totalUsd: number; totalCapUsd: number; taskCapUsd: number };
  folders: AgentFolderView[];
  approvals: AgentApprovalView[];
  tasks: AgentTaskView[];
  /** Goes up each time an agent changes this project's timeline or media. */
  changes: Record<string, number>;
}

export interface AgentTaskInput {
  projectId: string;
  instruction: string;
  folderIds: string[];
  capUsd: number;
  /** Ordinary steps in the chosen folders need no question. Replacing, moving and deleting always ask. */
  withoutAsking?: boolean;
}

export interface AgentLimitsInput {
  dailyCapUsd: number;
  totalCapUsd: number;
}

export interface AgentApi {
  get(): Promise<AgentOverview>;
  start(input: AgentTaskInput): Promise<void>;
  control(taskId: string, action: 'pause' | 'cancel' | 'resume' | 'remove'): Promise<void>;
  decide(approvalId: string, decision: AgentDecision): Promise<void>;
  /** Opens the system folder dialog. */
  addFolder(): Promise<void>;
  /** Allowing changes asks again in a system dialog. */
  setFolderAccess(folderId: string, access: 'read' | 'write'): Promise<void>;
  removeFolder(folderId: string): Promise<void>;
  removeRule(folderId: string, kind: AgentActionKind): Promise<void>;
  setLimits(limits: AgentLimitsInput): Promise<void>;
  /** Returns a function that stops listening. */
  onChange(listener: (overview: AgentOverview) => void): () => void;
}
