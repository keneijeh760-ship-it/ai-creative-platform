import { useSyncExternalStore } from 'react';

/** How much of the editor is shown. Kept on this computer and never in a project. */
export type EditorView = 'simple' | 'full';

const VIEW = 'clipaide.editor-view';
const EVERY = 'clipaide.sections-open';
const FOLDS = 'clipaide.sections';

/** Holds what could not be stored, so that a choice then lasts for this session. */
const session = new Map<string, string>();
const listeners = new Set<() => void>();

function read(key: string): string | null {
  try {
    return session.get(key) ?? localStorage.getItem(key);
  } catch {
    return session.get(key) ?? null;
  }
}
function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
    session.delete(key);
  } catch {
    session.set(key, value);
  }
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const readView = (): EditorView => (read(VIEW) === 'full' ? 'full' : 'simple');
export const useEditorView = (): EditorView => useSyncExternalStore(subscribe, readView, readView);
export const setEditorView = (view: EditorView) => write(VIEW, view);

/** Every section of the inspector stays open, for people who prefer to scroll. */
const readEvery = () => read(EVERY) === 'yes';
export const useEverySectionOpen = () => useSyncExternalStore(subscribe, readEvery, readEvery);
export const setEverySectionOpen = (on: boolean) => write(EVERY, on ? 'yes' : 'no');

function folds(): Record<string, unknown> {
  try {
    const saved: unknown = JSON.parse(read(FOLDS) ?? '{}');
    return saved && typeof saved === 'object' ? (saved as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
/** What was chosen before for this section, if anything. */
export const savedOpen = (id: string): boolean | undefined => {
  const open = folds()[id];
  return typeof open === 'boolean' ? open : undefined;
};
export const saveOpen = (id: string, open: boolean) => write(FOLDS, JSON.stringify({ ...folds(), [id]: open }));
