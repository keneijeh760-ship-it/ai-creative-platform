import type { ClipView } from '@acp/contracts';
import { type PointerEvent, useState } from 'react';
import { LEAST_POINT_DB, MAX_VOLUME_POINTS, MOST_POINT_DB, pointsDb, type VolumePoint } from '../../../media-local/src/volume-shape';
import { Button } from '../components/primitives';
import { clipEnd, clipStart } from './composition';
import { Section, SliderField } from './Inspector';
import { type PlaybackClock, useAtPlayhead } from './playback';
import type { LocalEditorCommands } from './useLocalEditor';

/** Closer than this is the same moment. */
const APART = 0.05;
/** Short, so the slider next to it keeps its room. */
const moment = (seconds: number) => {
  const minutes = Math.floor(seconds / 60 + 1e-6);
  const rest = Math.max(0, seconds - minutes * 60).toFixed(2);
  return minutes > 0 ? `${minutes}:${rest.padStart(5, '0')}` : `${rest} s`;
};
const RANGE = MOST_POINT_DB - LEAST_POINT_DB;

/** With a point at this moment. It starts at the volume that was there, so adding it changes nothing. */
export function addPoint(points: readonly VolumePoint[], at: number): VolumePoint[] {
  if (points.length >= MAX_VOLUME_POINTS || points.some((point) => Math.abs(point.at - at) < APART)) return [...points];
  return [...points, { at: Number(at.toFixed(3)), db: Number(pointsDb(points, at).toFixed(1)) }].sort((a, b) => a.at - b.at);
}

/** With one point somewhere else. It cannot pass the points next to it, nor leave the clip. */
export function movePoint(points: readonly VolumePoint[], index: number, to: VolumePoint, length: number): VolumePoint[] {
  const least = index > 0 ? points[index - 1]!.at + APART : 0;
  const most = index < points.length - 1 ? points[index + 1]!.at - APART : length;
  const at = most < least ? points[index]!.at : Number(Math.max(least, Math.min(most, to.at)).toFixed(3));
  const db = Math.round(Math.max(LEAST_POINT_DB, Math.min(MOST_POINT_DB, to.db)) * 2) / 2;
  return points.map((point, i) => (i === index ? { at, db } : point));
}

export function VolumePointFields({
  clip,
  points,
  clock,
  onPreview,
  onCommit,
}: {
  clip: ClipView;
  points: readonly VolumePoint[];
  clock: PlaybackClock;
  onPreview: (points: VolumePoint[]) => void;
  onCommit: () => void;
}) {
  const start = clipStart(clip);
  const length = clipEnd(clip) - start;
  const inside = useAtPlayhead(clock, (seconds) => seconds >= start - 1e-6 && seconds <= start + length + 1e-6);
  const store = (next: VolumePoint[]) => {
    onPreview(next);
    onCommit();
  };
  return (
    <Section title="Volume over time" onReset={points.length > 0 ? () => store([]) : null}>
      <Button
        variant="secondary"
        disabled={!inside || points.length >= MAX_VOLUME_POINTS}
        onClick={() => store(addPoint(points, Math.max(0, Math.min(length, clock.getTime() - start))))}
      >
        Add a point at the playhead
      </Button>
      {points.map((point, index) => {
        // After a trim, a point can lie outside of what is left.
        if (point.at > length + 1e-3) return null;
        const at = moment(start + point.at);
        return (
          <div key={point.at} className="ed-volume-point">
            <SliderField
              label={`At ${at}`}
              unit="dB"
              min={LEAST_POINT_DB}
              max={MOST_POINT_DB}
              step={0.5}
              value={point.db}
              origin={0}
              onPreview={(db) => onPreview(points.map((other, i) => (i === index ? { ...other, db } : other)))}
              onCommit={onCommit}
            />
            <Button variant="ghost" aria-label={`Remove the point at ${at}`} onClick={() => store(points.filter((_, i) => i !== index))}>
              Remove
            </Button>
          </div>
        );
      })}
      <p className="ed-hint">
        {points.length === 0
          ? 'Points let the volume rise and fall inside the clip. Move the playhead over the clip and add the first one.'
          : 'The volume moves evenly from one point to the next. You can also drag the points on the clip in the timeline.'}
      </p>
    </Section>
  );
}

/** The volume of a clip drawn over it. The points can be dragged here, and set with the keyboard in the inspector. */
export function VolumeLine({ clip, pxPerSec, locked, commands }: { clip: ClipView; pxPerSec: number; locked: boolean; commands: LocalEditorCommands }) {
  const [draft, setDraft] = useState<VolumePoint[] | null>(null);
  const stored = clip.effects?.audio?.points;
  if (!stored?.length) return null;
  const points = draft ?? stored;
  const start = clipStart(clip);
  const length = clipEnd(clip) - start;
  const y = (db: number) => MOST_POINT_DB - db;
  const shown = points.filter((point) => point.at <= length + 1e-3);
  const line = [{ at: 0, db: pointsDb(points, 0) }, ...shown, { at: length, db: pointsDb(points, length) }];

  const drag = (e: PointerEvent<HTMLSpanElement>, index: number) => {
    // The lane below would start to move or to select clips.
    e.stopPropagation();
    if (e.button !== 0 || locked) return;
    e.preventDefault();
    const node = e.currentTarget;
    const { height } = node.parentElement!.getBoundingClientRect();
    const [x0, y0] = [e.clientX, e.clientY];
    const from = stored[index]!;
    let next: VolumePoint[] | null = null;
    node.setPointerCapture(e.pointerId);
    const move = (event: globalThis.PointerEvent) => {
      next = movePoint(stored, index, { at: from.at + (event.clientX - x0) / pxPerSec, db: from.db - ((event.clientY - y0) / height) * RANGE }, length);
      setDraft(next);
    };
    const end = (event: globalThis.PointerEvent) => {
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', end);
      node.removeEventListener('pointercancel', end);
      const changed = event.type === 'pointerup' && next && JSON.stringify(next) !== JSON.stringify(stored);
      if (!changed) return setDraft(null);
      void commands.setEffects(clip.id, { ...clip.effects, audio: { ...clip.effects?.audio, points: next! } }).finally(() => setDraft(null));
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
  };

  return (
    <div className="tl-volume" style={{ left: start * pxPerSec, width: length * pxPerSec }} aria-hidden="true">
      <svg viewBox={`0 0 ${length} ${RANGE}`} preserveAspectRatio="none">
        <polyline points={line.map((point) => `${point.at},${y(point.db)}`).join(' ')} />
      </svg>
      {points.map((point, index) =>
        point.at <= length + 1e-3 ? (
          <span
            key={index}
            className="tl-volume-point"
            title={`${point.db} dB`}
            style={{ left: point.at * pxPerSec, top: `${(y(point.db) / RANGE) * 100}%` }}
            onPointerDown={(e) => drag(e, index)}
          />
        ) : null,
      )}
    </div>
  );
}
