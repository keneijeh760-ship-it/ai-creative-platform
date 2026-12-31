import type { TextTitle } from '@acp/contracts';
import { type PointerEvent, useState } from 'react';
import { Icon } from '../components/icons';
import { timecode, toFrame } from './composition';
import type { Visuals } from './useVisuals';

const EDGE = 6;
const SHORTEST = 0.1;

type Drag = { id: string; mode: 'move' | 'start' | 'end'; shift: number };

export function movedTitle(title: Pick<TextTitle, 'startSeconds' | 'durationSeconds'>, mode: Drag['mode'], shift: number, fps: number) {
  const end = title.startSeconds + title.durationSeconds;
  if (mode === 'move') return { startSeconds: toFrame(title.startSeconds + shift, fps), durationSeconds: title.durationSeconds };
  if (mode === 'end') return { startSeconds: title.startSeconds, durationSeconds: Math.max(SHORTEST, toFrame(end + shift, fps) - title.startSeconds) };
  const start = Math.min(end - SHORTEST, toFrame(title.startSeconds + shift, fps));
  return { startSeconds: start, durationSeconds: end - start };
}

/** The text of the project above the tracks. Texts that overlap in time are put in rows of their own. */
export function TextLane({ visuals, pxPerSec, fps }: { visuals: Visuals; pxPerSec: number; fps: number }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const { titles, title: selected, selectTitle, updateTitle } = visuals;
  const rows: number[] = [];
  const placed = [...titles]
    .sort((a, b) => a.startSeconds - b.startSeconds)
    .map((title) => {
      const free = rows.findIndex((end) => end <= title.startSeconds + 1e-6);
      const row = free < 0 ? rows.length : free;
      rows[row] = title.startSeconds + title.durationSeconds;
      return { title, row };
    });

  const begin = (e: PointerEvent<HTMLButtonElement>, title: TextTitle) => {
    if (e.button !== 0) return;
    // The lanes below would start a selection of clips.
    e.stopPropagation();
    selectTitle(title.id);
    const node = e.currentTarget;
    const box = node.getBoundingClientRect();
    const from = e.clientX;
    const mode = from - box.left < EDGE ? 'start' : box.right - from < EDGE ? 'end' : 'move';
    node.setPointerCapture(e.pointerId);
    let shift = 0;
    const move = (event: globalThis.PointerEvent) => {
      shift = Math.abs(event.clientX - from) < 3 && shift === 0 ? 0 : (event.clientX - from) / pxPerSec;
      if (shift !== 0) setDrag({ id: title.id, mode, shift });
    };
    const stop = (event: Event) => {
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', stop);
      node.removeEventListener('pointercancel', stop);
      if (event.type === 'pointerup' && shift !== 0) void updateTitle(title.id, movedTitle(title, mode, shift, fps)).finally(() => setDrag(null));
      else setDrag(null);
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', stop);
    node.addEventListener('pointercancel', stop);
  };

  return (
    <div className="tl-track tl-texts" style={{ height: rows.length * 24 + 4 }}>
      <div className="tl-head">
        <div className="tl-head-name">
          <Icon name="text" size={12} />
          <span>Text</span>
        </div>
      </div>
      <div className="tl-text-lane">
        {placed.map(({ title, row }) => {
          const { startSeconds, durationSeconds } = drag?.id === title.id ? movedTitle(title, drag.mode, drag.shift, fps) : title;
          return (
            <button
              key={title.id}
              type="button"
              className="tl-text"
              aria-pressed={selected?.id === title.id}
              aria-label={`Text ${title.text}, starts at ${timecode(startSeconds, fps)}`}
              style={{ left: startSeconds * pxPerSec, width: Math.max(4, durationSeconds * pxPerSec), top: row * 24 + 2 }}
              onPointerDown={(e) => begin(e, title)}
              onClick={() => selectTitle(title.id)}
            >
              {title.text}
            </button>
          );
        })}
      </div>
    </div>
  );
}
