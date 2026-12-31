import type { ShortcutHandlers } from './shortcuts';

/** Every command that has keys. The first key is the one that is shown. */
interface Command {
  id: string;
  group: 'Playback' | 'Editing' | 'Timeline';
  label: string;
  keys: string[];
  run: (h: ShortcutHandlers) => void;
  /** Holding the key repeats it. */
  repeats?: boolean;
}

export const COMMANDS = [
  { id: 'toggle', group: 'Playback', label: 'Play or pause', keys: ['Space'], run: (h) => h.toggle() },
  { id: 'faster', group: 'Playback', label: 'Play, press again for double speed', keys: ['L'], run: (h) => h.faster() },
  { id: 'pause', group: 'Playback', label: 'Pause', keys: ['K'], run: (h) => h.pause() },
  { id: 'back', group: 'Playback', label: 'Back one frame', keys: ['Left'], repeats: true, run: (h) => h.step(-1) },
  { id: 'forward', group: 'Playback', label: 'Forward one frame', keys: ['Right'], repeats: true, run: (h) => h.step(1) },
  { id: 'backSecond', group: 'Playback', label: 'Back one second', keys: ['Shift+Left'], repeats: true, run: (h) => h.jump(-1) },
  { id: 'forwardSecond', group: 'Playback', label: 'Forward one second', keys: ['Shift+Right'], repeats: true, run: (h) => h.jump(1) },
  { id: 'start', group: 'Playback', label: 'Go to start', keys: ['Home'], run: (h) => h.start() },
  { id: 'end', group: 'Playback', label: 'Go to end', keys: ['End'], run: (h) => h.end() },
  { id: 'split', group: 'Editing', label: 'Split at playhead', keys: ['S', 'Ctrl+B'], run: (h) => h.split() },
  { id: 'splitAll', group: 'Editing', label: 'Split every track at playhead', keys: ['Ctrl+Shift+B'], run: (h) => h.splitAll() },
  { id: 'trimIn', group: 'Editing', label: 'Trim start to playhead', keys: ['['], run: (h) => h.trim('in') },
  { id: 'trimOut', group: 'Editing', label: 'Trim end to playhead', keys: [']'], run: (h) => h.trim('out') },
  { id: 'copy', group: 'Editing', label: 'Copy', keys: ['Ctrl+C'], run: (h) => h.copy() },
  { id: 'cut', group: 'Editing', label: 'Cut', keys: ['Ctrl+X'], run: (h) => h.cut() },
  { id: 'paste', group: 'Editing', label: 'Paste at playhead', keys: ['Ctrl+V'], run: (h) => h.paste() },
  { id: 'duplicate', group: 'Editing', label: 'Duplicate', keys: ['Ctrl+D'], run: (h) => h.duplicate() },
  { id: 'replace', group: 'Editing', label: 'Replace with another file', keys: ['R'], run: (h) => h.replace() },
  { id: 'remove', group: 'Editing', label: 'Delete', keys: ['Delete', 'Backspace'], run: (h) => h.remove() },
  { id: 'removeGap', group: 'Editing', label: 'Delete and close the gap', keys: ['Shift+Delete', 'Shift+Backspace'], run: (h) => h.removeGap() },
  { id: 'nudgeBack', group: 'Editing', label: 'Move clip back one frame', keys: ['Alt+Left'], repeats: true, run: (h) => h.nudge(-1) },
  { id: 'nudgeForward', group: 'Editing', label: 'Move clip forward one frame', keys: ['Alt+Right'], repeats: true, run: (h) => h.nudge(1) },
  { id: 'nudgeBackTen', group: 'Editing', label: 'Move clip back ten frames', keys: ['Alt+Shift+Left'], repeats: true, run: (h) => h.nudge(-10) },
  { id: 'nudgeForwardTen', group: 'Editing', label: 'Move clip forward ten frames', keys: ['Alt+Shift+Right'], repeats: true, run: (h) => h.nudge(10) },
  { id: 'group', group: 'Editing', label: 'Group clips', keys: ['Ctrl+G'], run: (h) => h.group() },
  { id: 'ungroup', group: 'Editing', label: 'Ungroup clips', keys: ['Ctrl+Shift+G'], run: (h) => h.ungroup() },
  { id: 'undo', group: 'Editing', label: 'Undo', keys: ['Ctrl+Z'], repeats: true, run: (h) => h.undo() },
  { id: 'redo', group: 'Editing', label: 'Redo', keys: ['Ctrl+Y', 'Ctrl+Shift+Z'], repeats: true, run: (h) => h.redo() },
  { id: 'selectAfter', group: 'Timeline', label: 'Select everything after playhead', keys: ['A'], run: (h) => h.selectAfter() },
  { id: 'deselect', group: 'Timeline', label: 'Clear selection', keys: ['Escape'], run: (h) => h.deselect() },
  { id: 'marker', group: 'Timeline', label: 'Add a marker', keys: ['M'], run: (h) => h.marker() },
  { id: 'nextMarker', group: 'Timeline', label: 'Go to next marker', keys: ['Shift+M'], repeats: true, run: (h) => h.toMarker(1) },
  { id: 'previousMarker', group: 'Timeline', label: 'Go to previous marker', keys: ['Shift+N'], repeats: true, run: (h) => h.toMarker(-1) },
  { id: 'select', group: 'Timeline', label: 'Select tool', keys: ['V'], run: (h) => h.tool('select') },
  { id: 'blade', group: 'Timeline', label: 'Blade tool', keys: ['B'], run: (h) => h.tool('blade') },
  { id: 'snap', group: 'Timeline', label: 'Snapping on or off', keys: ['N'], run: (h) => h.snap() },
  { id: 'zoomIn', group: 'Timeline', label: 'Zoom in', keys: ['+', '='], repeats: true, run: (h) => h.zoom(1) },
  { id: 'zoomOut', group: 'Timeline', label: 'Zoom out', keys: ['-', '_'], repeats: true, run: (h) => h.zoom(-1) },
  { id: 'fit', group: 'Timeline', label: 'Fit timeline', keys: ['Shift+Z'], run: (h) => h.fit() },
  { id: 'help', group: 'Timeline', label: 'Show this list', keys: ['?'], run: (h) => h.help() },
] as const satisfies readonly Command[];

export type CommandId = (typeof COMMANDS)[number]['id'];
export type Keymap = Record<CommandId, readonly string[]>;
export const DEFAULT_KEYS = Object.fromEntries(COMMANDS.map(({ id, keys }) => [id, keys])) as unknown as Keymap;

type KeyPress = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'> & { code?: string };
const NAMES: Record<string, string> = { ' ': 'Space', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down' };

/** What was pressed, such as "Ctrl+Shift+B". Null while only Ctrl, Shift or Alt is down. */
export function keyOf(e: KeyPress): string | null {
  if (['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'Dead', 'Process', 'Unidentified', 'CapsLock'].includes(e.key)) return null;
  // Keyboards without Latin letters still say which key it was.
  const latin = e.key.length === 1 && e.key > '~' ? /^Key([A-Z])$/.exec(e.code ?? '')?.[1] : undefined;
  const key = NAMES[e.key] ?? latin ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  const command = e.ctrlKey || e.metaKey;
  // Shift is already part of a sign such as "?", but not of a letter or a named key.
  const shift = e.shiftKey && (key.length > 1 || /^[A-Z]$/.test(key));
  return [command ? 'Ctrl' : '', e.altKey ? 'Alt' : '', shift ? 'Shift' : '', key].filter(Boolean).join('+');
}

export function commandFor(key: string | null, map: Keymap): Command | undefined {
  return key ? COMMANDS.find(({ id }) => map[id].includes(key)) : undefined;
}

/** Keys the system, the browser or moving through the page needs. */
export function isReserved(key: string): boolean {
  return /^(Ctrl\+)?(Shift\+)?(Tab|Enter|Escape)$|^F\d+$|^Ctrl\+(Shift\+)?[NTWRLQ]$|^Alt\+F4$|^Ctrl\+Alt\+/.test(key);
}

/** Gives a command one key and takes that key from whatever had it. */
export function withKey(map: Keymap, id: CommandId, key: string): Keymap {
  const next = Object.fromEntries(Object.entries(map).map(([other, keys]) => [other, keys.filter((item) => item !== key)])) as unknown as Keymap;
  return { ...next, [id]: [key] };
}

const STORE = 'clipaide.keys.v1';

/** Only what differs from the start is kept, so that new commands get their keys. */
function load(): Keymap {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, unknown>;
    const map: Record<string, readonly string[]> = { ...DEFAULT_KEYS };
    const own = new Set<string>();
    for (const { id } of COMMANDS) {
      const keys = saved?.[id];
      if (!Array.isArray(keys)) continue;
      map[id] = keys.filter((key): key is string => typeof key === 'string');
      for (const key of map[id]) own.add(key);
    }
    // A key the user chose wins over the key of a command that came later.
    for (const { id } of COMMANDS) if (!Array.isArray(saved?.[id])) map[id] = map[id]!.filter((key) => !own.has(key));
    return map as Keymap;
  } catch {
    return DEFAULT_KEYS;
  }
}

let current: Keymap | null = null;
const listeners = new Set<() => void>();

export const keymap = {
  get: (): Keymap => (current ??= load()),
  set: (next: Keymap): void => {
    current = next;
    try {
      const changed = COMMANDS.filter(({ id }) => next[id].join() !== DEFAULT_KEYS[id].join()).map(({ id }) => [id, next[id]]);
      localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(changed)));
    } catch {
      // Without storage the keys last until the window closes.
    }
    for (const listener of listeners) listener();
  },
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** Buttons name the key they start out with. This is the key that does the same now, or nothing when it has none. */
export function shownKey(original: string | undefined): string | undefined {
  const command = original ? COMMANDS.find(({ keys }) => keys[0] === original) : undefined;
  return command ? keymap.get()[command.id][0] : original;
}
