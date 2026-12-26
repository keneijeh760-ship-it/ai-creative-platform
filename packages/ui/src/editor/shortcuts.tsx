import { useEffect, useRef } from 'react';
import { Button, Modal } from '../components/primitives';

export interface ShortcutHandlers {
  toggle: () => void;
  faster: () => void;
  pause: () => void;
  step: (frames: number) => void;
  jump: (seconds: number) => void;
  start: () => void;
  end: () => void;
  split: () => void;
  remove: () => void;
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
export function resolveShortcut(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>,
): ((h: ShortcutHandlers) => void) | null {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.ctrlKey || e.metaKey) {
    if (e.altKey) return null;
    if (key === 'z') return e.shiftKey ? (h) => h.redo() : (h) => h.undo();
    if (key === 'y') return (h) => h.redo();
    if (key === 'b') return (h) => h.split();
    return null;
  }
  if (e.altKey) {
    if (key === 'ArrowLeft') return (h) => h.nudge(e.shiftKey ? -10 : -1);
    if (key === 'ArrowRight') return (h) => h.nudge(e.shiftKey ? 10 : 1);
    return null;
  }
  switch (key) {
    case ' ':
      return (h) => h.toggle();
    case 'l':
      return (h) => h.faster();
    case 'k':
      return (h) => h.pause();
    case 'ArrowLeft':
      return e.shiftKey ? (h) => h.jump(-1) : (h) => h.step(-1);
    case 'ArrowRight':
      return e.shiftKey ? (h) => h.jump(1) : (h) => h.step(1);
    case 'Home':
      return (h) => h.start();
    case 'End':
      return (h) => h.end();
    case 's':
      return (h) => h.split();
    case 'Delete':
    case 'Backspace':
      return (h) => h.remove();
    case '[':
      return (h) => h.trim('in');
    case ']':
      return (h) => h.trim('out');
    case '+':
    case '=':
      return (h) => h.zoom(1);
    case '-':
    case '_':
      return (h) => h.zoom(-1);
    case 'z':
      return e.shiftKey ? (h) => h.fit() : null;
    case 'n':
      return (h) => h.snap();
    case 'v':
      return (h) => h.tool('select');
    case 'b':
      return (h) => h.tool('blade');
    case 'Escape':
      return (h) => h.deselect();
    case '?':
      return (h) => h.help();
    default:
      return null;
  }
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
      const command = resolveShortcut(e);
      if (!command) return;
      e.preventDefault();
      command(latest.current);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer, true);
    };
  }, []);
}

const GROUPS: { title: string; keys: [string[], string][] }[] = [
  {
    title: 'Playback',
    keys: [
      [['Space'], 'Play or pause'],
      [['L'], 'Play, press again for double speed'],
      [['K'], 'Pause'],
      [['Left'], 'Back one frame'],
      [['Right'], 'Forward one frame'],
      [['Shift', 'Left'], 'Back one second'],
      [['Shift', 'Right'], 'Forward one second'],
      [['Home'], 'Go to start'],
      [['End'], 'Go to end'],
    ],
  },
  {
    title: 'Editing',
    keys: [
      [['S'], 'Split at playhead'],
      [['['], 'Trim start to playhead'],
      [[']'], 'Trim end to playhead'],
      [['Alt', 'Left'], 'Move clip back one frame'],
      [['Alt', 'Right'], 'Move clip forward one frame'],
      [['Delete'], 'Delete selected clips'],
      [['Ctrl', 'Z'], 'Undo'],
      [['Ctrl', 'Y'], 'Redo'],
      [['Escape'], 'Clear selection'],
    ],
  },
  {
    title: 'Timeline',
    keys: [
      [['V'], 'Select tool'],
      [['B'], 'Blade tool'],
      [['N'], 'Snapping on or off'],
      [['+'], 'Zoom in'],
      [['-'], 'Zoom out'],
      [['Shift', 'Z'], 'Fit timeline'],
      [['Ctrl', 'Wheel'], 'Zoom at pointer'],
      [['Alt', 'Drag'], 'Ignore snapping'],
      [['?'], 'Show this list'],
    ],
  },
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
      <div className="sc-groups">
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <dl>
              {group.keys.map(([keys, label]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    {keys.map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
