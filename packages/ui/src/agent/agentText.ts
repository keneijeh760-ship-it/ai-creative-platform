import type { AgentActionKind, AgentApprovalView, AgentDecision, AgentTaskView } from './types';

export const KIND_TEXT: Record<AgentActionKind, string> = {
  edit_timeline: 'edit the timeline',
  import_media: 'import media',
  send_content: 'read file text',
  write_new: 'create files',
  overwrite: 'replace files',
  move: 'move files',
  export: 'export videos',
  delete: 'delete files',
};

export const isOpenTask = (task: AgentTaskView): boolean => task.status === 'queued' || task.status === 'running' || task.status === 'waiting';

export function decisionText(decision: AgentDecision, approval: Pick<AgentApprovalView, 'folderName'>): string {
  if (decision === 'once') return 'Allow';
  if (decision === 'task') return 'Allow for this job';
  if (decision === 'folder') return `Always allow in ${approval.folderName ?? 'this folder'}`;
  return "Don't allow";
}
