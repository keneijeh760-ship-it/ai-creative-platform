import type { TimelineMarker } from '@acp/contracts';
import { useCallback, useMemo, useState } from 'react';
import { Button, Field, Modal, TextInput } from '../components/primitives';
import type { LocalProjectContentView } from '../platform';
import type { SnapTarget } from '../screens/localTimelineMath';
import { framesPerSecond, timecode, toFrame } from './composition';
import type { PlaybackClock } from './playback';
import type { LocalEditorCommands } from './useLocalEditor';

export const MARKER_COLORS = [
  { value: '#ffb020', label: 'Yellow' },
  { value: '#ff5c5c', label: 'Red' },
  { value: '#4cc38a', label: 'Green' },
  { value: '#52a8ff', label: 'Blue' },
  { value: '#c58bff', label: 'Purple' },
  { value: '#f1f4f7', label: 'White' },
] as const;
const colorOf = (marker: TimelineMarker) => marker.color ?? MARKER_COLORS[0].value;
const NONE: TimelineMarker[] = [];

/** The next marker in a direction, a little past the playhead, so that jumping never stays where it is. */
export function markerFrom(markers: readonly TimelineMarker[], seconds: number, direction: 1 | -1): TimelineMarker | undefined {
  const ahead = markers.filter((marker) => (marker.atSeconds - seconds) * direction > 0.005);
  return ahead.sort((a, b) => (a.atSeconds - b.atSeconds) * direction)[0];
}

export type Markers = ReturnType<typeof useMarkers>;

/** Places in the video the user wants to find again. They are part of the project, unlike beats. */
export function useMarkers({ content, clock, commands, onNotice }: { content: LocalProjectContentView | undefined; clock: PlaybackClock; commands: LocalEditorCommands; onNotice: (text: string) => void }) {
  const list = content?.composition.markers ?? NONE;
  const fps = content ? framesPerSecond(content.composition) : 30;
  const save = useCallback((change: (now: TimelineMarker[]) => TimelineMarker[]) => commands.setVisuals((now) => ({ markers: change(now.markers ?? []) })), [commands]);
  return useMemo(
    () => ({
      list,
      fps,
      add: () => {
        const atSeconds = toFrame(clock.getTime(), fps);
        if (list.some((marker) => Math.abs(marker.atSeconds - atSeconds) < 0.5 / fps)) return onNotice('There is a marker here already. Choose it to name it.');
        void save((now) => [...now, { id: crypto.randomUUID(), atSeconds }]);
      },
      update: (id: string, part: { name?: string | undefined; color?: string }) =>
        save((now) =>
          now.map((marker) => {
            if (marker.id !== id) return marker;
            const { name, ...rest } = { ...marker, ...part };
            return name ? { ...rest, name } : rest;
          }),
        ),
      remove: (id: string) => save((now) => now.filter((marker) => marker.id !== id)),
      jump: (direction: 1 | -1) => {
        const next = markerFrom(list, clock.getTime(), direction);
        if (!next) return onNotice(list.length === 0 ? 'This video has no markers yet.' : direction > 0 ? 'There is no marker after this.' : 'There is no marker before this.');
        clock.pause();
        clock.seek(next.atSeconds);
      },
      snapTargets: list.map((marker): SnapTarget => ({ time: marker.atSeconds, kind: 'marker' })),
    }),
    [clock, fps, list, onNotice, save],
  );
}

/** Flags on the ruler. */
export function MarkerFlags({ markers, clock, pxPerSec, from, to }: { markers: Markers; clock: PlaybackClock; pxPerSec: number; from: number; to: number }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const marker = markers.list.find((item) => item.id === chosen);
  return (
    <>
      {markers.list.map((item) => {
        const x = item.atSeconds * pxPerSec;
        if (x < from || x > to) return null;
        return (
          <button
            key={item.id}
            type="button"
            className="tl-marker"
            style={{ left: x, color: colorOf(item) }}
            aria-label={`Marker ${item.name ?? 'without a name'} at ${timecode(item.atSeconds, markers.fps)}`}
            data-tip={item.name ?? 'Marker'}
            // The ruler would move the playhead along with the pointer.
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              clock.pause();
              clock.seek(item.atSeconds);
              setChosen(item.id);
            }}
          >
            <span aria-hidden="true" />
            {item.name ? <b aria-hidden="true">{item.name}</b> : null}
          </button>
        );
      })}
      {marker ? (
        <div onPointerDown={(e) => e.stopPropagation()}>
          <MarkerDialog marker={marker} markers={markers} onClose={() => setChosen(null)} />
        </div>
      ) : null}
    </>
  );
}

function MarkerDialog({ marker, markers, onClose }: { marker: TimelineMarker; markers: Markers; onClose: () => void }) {
  const [name, setName] = useState(marker.name ?? '');
  const [color, setColor] = useState<string>(colorOf(marker));
  const done = () => {
    const next = name.trim();
    if (next !== (marker.name ?? '') || color !== colorOf(marker)) void markers.update(marker.id, { name: next || undefined, color });
    onClose();
  };
  return (
    <Modal
      title={`Marker at ${timecode(marker.atSeconds, markers.fps)}`}
      onClose={onClose}
      footer={
        <>
          <Button
            variant="ghost"
            onClick={() => {
              void markers.remove(marker.id);
              onClose();
            }}
          >
            Remove marker
          </Button>
          <Button variant="primary" onClick={done}>
            Done
          </Button>
        </>
      }
    >
      <Field label="Name">{(id) => <TextInput id={id} value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && done()} />}</Field>
      <fieldset className="tl-marker-colors">
        <legend>Color</legend>
        {MARKER_COLORS.map(({ value, label }) => (
          <label key={value} title={label}>
            <input type="radio" name="marker-color" checked={color === value} onChange={() => setColor(value)} aria-label={label} />
            <span style={{ background: value }} />
          </label>
        ))}
      </fieldset>
    </Modal>
  );
}
