import type { FrameRequest } from '@acp/ui';

export const PROJECT_IPC = {
  copy: 'acp:projects:copy',
  versions: 'acp:projects:versions',
  saveVersion: 'acp:projects:save-version',
  removeVersion: 'acp:projects:remove-version',
  restoreVersion: 'acp:projects:restore-version',
  saveFrame: 'acp:projects:save-frame',
  style: 'acp:projects:style',
  changeStyle: 'acp:projects:change-style',
  logo: 'acp:projects:logo',
  font: 'acp:projects:font',
  freeFont: 'acp:projects:free-font',
  placeLogo: 'acp:projects:place-logo',
} as const;

const DAY = 86_400;

export function parseFrameRequest(value: unknown): FrameRequest {
  const { seconds, format } = (value ?? {}) as Record<string, unknown>;
  if (typeof seconds !== 'number' || !(seconds >= 0 && seconds <= DAY) || (format !== 'png' && format !== 'jpg')) throw new Error('Invalid picture request');
  return { seconds, format };
}
