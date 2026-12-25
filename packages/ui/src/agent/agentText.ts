import type { AgentActionKind, AgentApprovalView, AgentDecision, AgentOverview, AgentTaskStatus, AgentTaskView } from './types';

export const KIND_TEXT: Record<AgentActionKind, string> = {
  edit_timeline: 'edit the timeline',
  import_media: 'import media',
  send_content: 'send file text to the AI provider',
  write_new: 'create files',
  overwrite: 'replace files',
  move: 'move files',
  export: 'export videos',
  delete: 'delete files',
};

export const STATUS_TEXT: Record<AgentTaskStatus, string> = {
  queued: 'Waiting for a free place',
  running: 'Working',
  waiting: 'Needs your answer',
  paused: 'Paused',
  finished: 'Finished',
  failed: 'Stopped',
  cancelled: 'Cancelled',
};

export const isOpenTask = (task: AgentTaskView): boolean => task.status === 'queued' || task.status === 'running' || task.status === 'waiting';

export function decisionText(decision: AgentDecision, approval: Pick<AgentApprovalView, 'folderName'>): string {
  if (decision === 'once') return 'Allow once';
  if (decision === 'task') return 'Allow for this task';
  if (decision === 'folder') return `Always allow in ${approval.folderName ?? 'this folder'}`;
  return "Don't allow";
}

/** Small amounts keep two significant digits, so a cost never reads as nothing. */
export function money(usd: number): string {
  if (usd <= 0) return '$0';
  if (usd < 0.0001) return 'under $0.0001';
  if (usd < 0.01) return `$${Number(usd.toPrecision(2))}`;
  return `$${usd < 0.1 ? usd.toFixed(3) : usd.toFixed(2)}`;
}

/** What leaves the computer when a task starts, before any file is read. */
export function sendingText(setup: AgentOverview['setup']): string {
  if (setup.scripted) return 'This is a scripted test model. Nothing leaves this computer, and what it says is not AI.';
  if (setup.onThisComputer) return `The AI model ${setup.model} runs on this computer. Nothing is sent anywhere, and it costs nothing. It is slower and makes more mistakes than a large model.`;
  return `Your request, the timeline, and the names of clips and files go to ${setup.vendors.join(' or ')} through ${setup.provider}. The text in a file is sent only after you allow it.`;
}
