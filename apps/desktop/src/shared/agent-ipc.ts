import type { AgentActionKind, AgentDecision, AgentLimitsInput, AgentTaskInput } from '@acp/ui';

export const AGENT_IPC = {
  get: 'acp:agents:get',
  start: 'acp:agents:start',
  control: 'acp:agents:control',
  decide: 'acp:agents:decide',
  addFolder: 'acp:agents:add-folder',
  setFolderAccess: 'acp:agents:set-folder-access',
  removeFolder: 'acp:agents:remove-folder',
  removeRule: 'acp:agents:remove-rule',
  setLimits: 'acp:agents:set-limits',
  changed: 'acp:agents:changed',
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS: readonly AgentActionKind[] = ['edit_timeline', 'import_media', 'send_content', 'write_new', 'overwrite', 'move', 'export', 'delete'];
export const MAX_TASK_CAP_USD = 1;
export const MAX_DAILY_CAP_USD = 20;
export const MAX_TOTAL_CAP_USD = 200;
const MAX_INSTRUCTION = 4_000;

const invalid = (): never => {
  throw new Error('Invalid agent request');
};

export function parseId(value: unknown): string {
  return typeof value === 'string' && UUID.test(value) ? value : invalid();
}

export function parseOneOf<T extends string>(value: unknown, options: readonly T[]): T {
  return options.find((option) => option === value) ?? invalid();
}
export const parseDecision = (value: unknown): AgentDecision => parseOneOf(value, ['once', 'task', 'folder', 'deny']);
export const parseKind = (value: unknown): AgentActionKind => parseOneOf(value, KINDS);

function parseUsd(value: unknown, max: number, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) throw new Error(`${name} must be between $0 and $${max}.`);
  return value;
}

export function parseTaskInput(value: unknown): AgentTaskInput {
  if (!value || typeof value !== 'object') return invalid();
  const { projectId, instruction, folderIds, capUsd, withoutAsking } = value as Record<string, unknown>;
  const text = typeof instruction === 'string' ? instruction.trim() : '';
  if (!text) throw new Error('Describe what the agent should do.');
  if (text.length > MAX_INSTRUCTION) throw new Error(`Keep the task under ${MAX_INSTRUCTION} characters.`);
  if (!Array.isArray(folderIds) || folderIds.length > 20) return invalid();
  return { projectId: parseId(projectId), instruction: text, folderIds: folderIds.map(parseId), capUsd: parseUsd(capUsd, MAX_TASK_CAP_USD, 'The limit for a task'), withoutAsking: withoutAsking === true };
}

export function parseLimits(value: unknown): AgentLimitsInput {
  if (!value || typeof value !== 'object') return invalid();
  const { dailyCapUsd, totalCapUsd } = value as Record<string, unknown>;
  return { dailyCapUsd: parseUsd(dailyCapUsd, MAX_DAILY_CAP_USD, 'The daily limit'), totalCapUsd: parseUsd(totalCapUsd, MAX_TOTAL_CAP_USD, 'The total limit') };
}
