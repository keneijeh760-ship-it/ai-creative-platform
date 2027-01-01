import type { AgentActionKind, AgentDecision, AgentTaskInput } from '@acp/ui';

export const AGENT_IPC = {
  get: 'acp:agents:get',
  start: 'acp:agents:start',
  control: 'acp:agents:control',
  decide: 'acp:agents:decide',
  addFolder: 'acp:agents:add-folder',
  setFolderAccess: 'acp:agents:set-folder-access',
  removeFolder: 'acp:agents:remove-folder',
  removeRule: 'acp:agents:remove-rule',
  removeNote: 'acp:agents:remove-note',
  learnStyle: 'acp:agents:learn-style',
  changed: 'acp:agents:changed',
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS: readonly AgentActionKind[] = ['edit_timeline', 'import_media', 'send_content', 'write_new', 'overwrite', 'move', 'export', 'delete'];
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
export const parseNote = (value: unknown): string => (typeof value === 'string' && value.length > 0 && value.length <= 200 ? value : invalid());
export const parseDecision = (value: unknown): AgentDecision => parseOneOf(value, ['once', 'task', 'folder', 'deny']);
export const parseKind = (value: unknown): AgentActionKind => parseOneOf(value, KINDS);

const time = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : invalid());
function parseFocus(value: unknown): AgentTaskInput['focus'] {
  if (value === undefined || value === null) return null;
  const { playheadSeconds, selection } = value as { playheadSeconds?: unknown; selection?: { start?: unknown; end?: unknown } | null };
  return { playheadSeconds: time(playheadSeconds), selection: selection ? { start: time(selection.start), end: time(selection.end) } : null };
}

export function parseTaskInput(value: unknown): AgentTaskInput {
  if (!value || typeof value !== 'object') return invalid();
  const { projectId, instruction, folderIds, withoutAsking, focus } = value as Record<string, unknown>;
  const text = typeof instruction === 'string' ? instruction.trim() : '';
  if (!text) throw new Error('Say what should be done.');
  if (text.length > MAX_INSTRUCTION) throw new Error(`Keep the task under ${MAX_INSTRUCTION} characters.`);
  if (!Array.isArray(folderIds) || folderIds.length > 20) return invalid();
  return { projectId: parseId(projectId), instruction: text, folderIds: folderIds.map(parseId), withoutAsking: withoutAsking === true, focus: parseFocus(focus) };
}
