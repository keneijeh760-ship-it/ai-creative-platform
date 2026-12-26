export const LICENCE_IPC = {
  get: 'acp:licence:get',
  setKey: 'acp:licence:set-key',
  removeKey: 'acp:licence:remove-key',
  setAiWanted: 'acp:licence:set-ai-wanted',
  open: 'acp:licence:open',
} as const;

export function parseLicenceKey(value: unknown): string {
  const key = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!/^CS[\s-]?(?:[0-9A-Z][\s-]?){32}$/.test(key)) throw new Error('That is not a full licence key. It starts with CS and has eight groups of four.');
  return key;
}

export function parsePage(value: unknown): 'buy' | 'manage' | 'credits' {
  if (value !== 'buy' && value !== 'manage' && value !== 'credits') throw new Error('Invalid licence request');
  return value;
}
