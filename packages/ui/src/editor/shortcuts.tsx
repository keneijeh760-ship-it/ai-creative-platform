import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Modal } from '../components/primitives';
import { commandFor, type CommandId, COMMANDS, DEFAULT_KEYS, isReserved, type Keymap, keymap, keyOf, withKey } from './keys';

export interface ShortcutHandlers {
  toggle: () => void;
  faster: () => void;
  pause: () => void;
  step: (frames: number) => void;
  jump: (seconds: number) => void;
  start: () => void;
  end: () => void;
  split: () => void;
  splitAll: () => void;
  copy: () => void;
  cut: () => void;
  paste: () => void;
  duplicate: () => void;
  replace: () => void;
  group: () => void;
  ungroup: () => void;
  selectAfter: () => void;
  marker: () => void;
  toMarker: (direction: 1 | -1) => void;
  remove: () => void;
  removeGap: () => void;
  undo: () => void;
  redo: () => void;
  nudge: (frames: number) => void;
  trim: (edge: 'in' | 'out') => void;
  zoom: (direction: 1 | -1) => void;
  fit: () => void;
  snap: () => void;
  tool: (tool: 'select' | 'blade') => void;
  deselect: () => void;
  help: () => void;
}

/** Maps one key press to a command, or null when the key is not ours. Pure, so the whole keymap can be tested. */
export function resolveShortcut(e: Parameters<typeof keyOf>[0], map: Keymap = DEFAULT_KEYS): ((h: ShortcutHandlers) => void) | null {
  return commandFor(keyOf(e), map)?.run ?? null;
}

function typing(target: Element | null): boolean {
  if (!target) return false;
  if (target instanceof HTMLInputElement) return target.type !== 'range' && target.type !== 'checkbox';
  return target.matches('textarea, select, [contenteditable=true]');
}

/**
 * Keys a focused control needs for itself. A button that was clicked keeps focus, but Space must still play:
 * only a button reached from the keyboard owns it. (:focus-visible cannot tell, it turns on at the first key press.)
 */
export function ownedByControl(target: Element | null, key: string, clicked: Element | null): boolean {
  if (!target) return false;
  if (target.matches('input[type=range]')) return /^(Arrow|Home|End)/.test(key);
  if (key === ' ' || key === 'Enter')
    return target !== clicked && target.matches('button:not(.timeline-clip), a, input[type=checkbox]');
  return false;
}

export function useShortcuts(handlers: ShortcutHandlers): void {
  const latest = useRef(handlers);
  latest.current = handlers;
  useEffect(() => {
    let clicked: Element | null = null;
    const onPointer = (e: PointerEvent) => {
      // Clicking elsewhere, such as the ruler, does not move focus, so the last clicked control still counts.
      clicked = (e.target as Element).closest('button, a, input') ?? clicked;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') clicked = null;
      const target = e.target instanceof Element ? e.target : null;
      if (
        e.defaultPrevented ||
        document.querySelector('dialog[open]') ||
        typing(target) ||
        ownedByControl(target, e.key, clicked)
      )
        return;
      const command = commandFor(keyOf(e), keymap.get());
      if (!command) return;
      // Words selected on the page, such as an answer of the assistant, are copied as usual.
      if ((command.id === 'copy' || command.id === 'cut') && window.getSelection()?.toString() && !document.activeElement?.matches('.timeline-clip, .tl-text')) return;
      e.preventDefault();
      if (!e.repeat || command.repeats) command.run(latest.current);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer, true);
    };
  }, []);
}

const MOUSE: [string[], string][] = [
  [['Ctrl', 'Wheel'], 'Zoom at pointer'],
  [['Alt', 'Drag'], 'Ignore snapping'],
];
const GROUPS = ['Playback', 'Editing', 'Timeline'] as const;
const parts = (key: string) => (key.endsWith('+') ? [...key.slice(0, -1).split('+').filter(Boolean), '+'] : key.split('+'));

/** The list of keys. Choosing one and pressing another changes it. */
export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const map = useSyncExternalStore(keymap.subscribe, keymap.get);
  const [waiting, setWaiting] = useState<CommandId | null>(null);
  const [taken, setTaken] = useState<{ id: CommandId; key: string; by: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const changed = COMMANDS.some(({ id, keys }) => map[id].join() !== keys.join());

  const choose = (id: CommandId) => {
    setTaken(null);
    setProblem(null);
    setWaiting(id);
  };
  const press = (e: ReactKeyboardEvent, id: CommandId) => {
    if (waiting !== id || e.key === 'Tab') return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') return setWaiting(null);
    const key = keyOf(e.nativeEvent);
    if (!key) return;
    setWaiting(null);
    if (isReserved(key)) return setProblem(`${key} is needed for something else. Choose another key.`);
    const owner = commandFor(key, map);
    if (owner && owner.id !== id) return setTaken({ id, key, by: owner.label });
    keymap.set(withKey(map, id, key));
  };

  return (
    <Modal
      title="Keyboard shortcuts"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" disabled={!changed} onClick={() => (setTaken(null), setProblem(null), keymap.set(DEFAULT_KEYS))}>
            Reset all keys
          </Button>
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      <p className="sc-note">Choose a key to change it, then press the new one.</p>
      {taken ? (
        <div className="notice notice-warning" role="alert">
          <div className="notice-body">
            {taken.key} is already used for "{taken.by}", which would then have no key.
          </div>
          <div className="notice-action">
            <Button autoFocus onClick={() => (keymap.set(withKey(map, taken.id, taken.key)), setTaken(null))}>
              Use it anyway
            </Button>
            <Button variant="ghost" onClick={() => setTaken(null)}>
              Keep it
            </Button>
          </div>
        </div>
      ) : null}
      {problem ? <p role="alert">{problem}</p> : null}
      <div className="sc-groups">
        {GROUPS.map((group) => (
          <section key={group}>
            <h3>{group}</h3>
            <dl>
              {COMMANDS.filter((command) => command.group === group).map(({ id, label }) => {
                const key = map[id][0];
                return (
                  <div key={id}>
                    <dt>{label}</dt>
                    <dd>
                      <button
                        type="button"
                        className="sc-key"
                        aria-label={waiting === id ? `Press the new key for ${label}` : `${label}: ${key ?? 'no key'}. Change`}
                        onClick={() => choose(id)}
                        onKeyDown={(e) => press(e, id)}
                        onBlur={() => setWaiting((now) => (now === id ? null : now))}
                      >
                        {waiting === id ? 'Press a key' : key ? parts(key).map((part) => <kbd key={part}>{part}</kbd>) : 'None'}
                      </button>
                    </dd>
                  </div>
                );
              })}
              {group === 'Timeline'
                ? MOUSE.map(([keys, label]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>
                        {keys.map((key) => (
                          <kbd key={key}>{key}</kbd>
                        ))}
                      </dd>
                    </div>
                  ))
                : null}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
