import { useState } from 'react';

/** How much the assistant does by itself. */
export type AssistantMode = 'agent' | 'auto' | 'edit';

export const MODES: Record<AssistantMode, { label: string; hint: string }> = {
  agent: { label: 'Agent', hint: 'Does whole jobs and asks before each change' },
  auto: { label: 'Full auto', hint: 'Does whole jobs and never asks' },
  edit: { label: 'Quick edit', hint: 'Suggests one edit for you to apply' },
};

/** Without an agent the assistant can only plan one edit at a time, so whole jobs are not offered. */
export const modesFor = (hasAgents: boolean): AssistantMode[] => (hasAgents ? ['agent', 'auto', 'edit'] : ['edit', 'auto']);

const KEY = 'clipaide.assistant-mode';
const AGREED = 'clipaide.full-auto-agreed';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable; the choice then lasts for this session only.
  }
}

/** Full auto was chosen, so nothing is asked. */
export const neverAsks = (): boolean => read(KEY) === 'auto' && read(AGREED) === 'yes';

/** The first choice of full auto waits in `asking` until the user has read what it means. */
export function useAssistantMode(hasAgents: boolean) {
  const modes = modesFor(hasAgents);
  const [stored, setStored] = useState(() => read(KEY));
  const [asking, setAsking] = useState(false);
  const mode = modes.find((item) => item === stored) ?? modes[0]!;
  const keep = (next: AssistantMode) => {
    write(KEY, next);
    setStored(next);
  };
  return {
    mode,
    modes,
    asking,
    choose: (next: AssistantMode) => (next === 'auto' && read(AGREED) !== 'yes' ? setAsking(true) : keep(next)),
    answer: (yes: boolean) => {
      setAsking(false);
      if (!yes) return;
      write(AGREED, 'yes');
      keep('auto');
    },
  };
}
