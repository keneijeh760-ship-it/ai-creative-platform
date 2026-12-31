import { type ClipRetimed, clipSpeed, type ClipView } from '@acp/contracts';
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { FLAT_CURVE, isRetimed, SPEED_CURVES, type SpeedPoint, timeMap } from '../../../media-local/src/speed-curve';
import { Button, Spinner } from '../components/primitives';
import { useSession } from '../session';
import { addPoint, curvePath, heightOf, movePoint, removePoint, speedOf } from './speedPoints';
import type { LocalEditorCommands } from './useLocalEditor';

/** Clips whose copy is being made, so that it still shows when somebody looks at another clip meanwhile. */
const working = new Set<string>();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const WIDTH = 240;
const HEIGHT = 96;

type Draft = { points: SpeedPoint[]; backwards: boolean };
const draftOf = (retimed: ClipRetimed | undefined): Draft => ({ points: retimed?.points ?? FLAT_CURVE, backwards: retimed?.backwards ?? false });

export function SpeedCurve({ clip, locked, commands }: { clip: ClipView; locked: boolean; commands: LocalEditorCommands }) {
  const { platform } = useSession();
  const retimed = clip.effects?.retimed;
  const stored = JSON.stringify(draftOf(retimed));
  const [draft, setDraft] = useState<Draft>(() => draftOf(retimed));
  const [chosen, setChosen] = useState(1);
  const [, redraw] = useState(0);
  const mounted = useRef(true);
  useEffect(() => setDraft(JSON.parse(stored) as Draft), [stored, clip.id]);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);
  if (!platform.retimeLocalMedia || clipSpeed(clip) === 0) return null;

  const { points, backwards } = draft;
  const busy = working.has(clip.id);
  const disabled = busy || locked;
  const index = Math.min(chosen, points.length - 1);
  const wanted = { ...(points.some((point) => point.speed !== 1) ? { points } : {}), ...(backwards ? { backwards } : {}) };
  const edit = (next: SpeedPoint[], at = index) => {
    setDraft({ points: next, backwards });
    setChosen(at);
  };
  const use = async () => {
    working.add(clip.id);
    redraw((count) => count + 1);
    try {
      await commands.retimeClip(clip.id, isRetimed(wanted) ? wanted : null);
    } finally {
      working.delete(clip.id);
      if (mounted.current) redraw((count) => count + 1);
    }
  };
  const drag = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (disabled || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = event.currentTarget.getBoundingClientRect();
    edit(movePoint(points, index, { at: (event.clientX - box.left) / box.width, speed: speedOf(1 - (event.clientY - box.top) / box.height) }));
  };
  const grab = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (disabled) return;
    const box = event.currentTarget.getBoundingClientRect();
    const far = points.map((point) => Math.hypot(point.at * box.width - (event.clientX - box.left), (1 - heightOf(point.speed)) * box.height - (event.clientY - box.top)));
    const nearest = far.indexOf(Math.min(...far));
    if (far[nearest]! > 24) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setChosen(nearest);
  };
  const current = points[index]!;
  const seconds = timeMap({ fromSeconds: 0, seconds: 1, points }).seconds;

  return (
    <div className="ed-curve">
      <div className="ed-row">
        <span>Speed curve</span>
      </div>
      <span className="ed-choice ed-curves" role="group" aria-label="Speed curve">
        {[{ id: 'none', label: 'Even', points: FLAT_CURVE }, ...SPEED_CURVES].map((item) => (
          <button key={item.id} type="button" title={item.label} aria-label={item.label} aria-pressed={same(points, item.points)} disabled={disabled} onClick={() => edit(item.points, 1)}>
            <svg viewBox="0 0 40 20" aria-hidden="true">
              <path d={curvePath(item.points, 40, 20)} />
            </svg>
          </button>
        ))}
      </span>
      <svg className="ed-curve-graph" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true" onPointerDown={grab} onPointerMove={drag}>
        <line x1={0} x2={WIDTH} y1={(1 - heightOf(1)) * HEIGHT} y2={(1 - heightOf(1)) * HEIGHT} />
        <path d={curvePath(points, WIDTH, HEIGHT)} />
        {points.map((point, i) => (
          <circle key={i} className={i === index ? 'on' : undefined} cx={point.at * WIDTH} cy={(1 - heightOf(point.speed)) * HEIGHT} r={i === index ? 6 : 4.5} />
        ))}
      </svg>
      <div className="ed-row">
        <span>Point</span>
        <span className="ed-choice" role="group" aria-label="Point of the curve">
          {points.map((_, i) => (
            <button key={i} type="button" aria-label={`Point ${i + 1}`} aria-pressed={i === index} disabled={disabled} onClick={() => setChosen(i)}>
              {i + 1}
            </button>
          ))}
        </span>
      </div>
      <label className="ed-row">
        <span>Speed at this point</span>
        <input type="range" min={0} max={100} value={Math.round(heightOf(current.speed) * 100)} aria-valuetext={`${current.speed}x`} disabled={disabled} onChange={(e) => edit(movePoint(points, index, { speed: speedOf(Number(e.target.value) / 100) }))} />
        <output>{current.speed}x</output>
      </label>
      {index > 0 && index < points.length - 1 ? (
        <label className="ed-row">
          <span>Place of this point</span>
          <input type="range" min={0} max={100} value={Math.round(current.at * 100)} aria-valuetext={`${Math.round(current.at * 100)}%`} disabled={disabled} onChange={(e) => edit(movePoint(points, index, { at: Number(e.target.value) / 100 }))} />
          <output>{Math.round(current.at * 100)}%</output>
        </label>
      ) : null}
      <div className="ed-row">
        <Button
          variant="secondary"
          disabled={disabled || !addPoint(points)}
          onClick={() => {
            const more = addPoint(points);
            if (more) edit(more.points, more.index);
          }}
        >
          Add a point
        </Button>
        <Button variant="secondary" disabled={disabled || index === 0 || index === points.length - 1} onClick={() => edit(removePoint(points, index), Math.max(0, index - 1))}>
          Remove point
        </Button>
      </div>
      <label className="ed-check">
        <input type="checkbox" checked={backwards} disabled={disabled} onChange={(e) => setDraft({ points, backwards: e.target.checked })} />
        Play backwards
      </label>
      <Button variant="primary" disabled={disabled || same(draft, JSON.parse(stored))} onClick={() => void use()}>
        {retimed && !isRetimed(wanted) ? 'Back to normal' : 'Use this speed'}
      </Button>
      {busy ? (
        <p className="ed-hint" role="status">
          <Spinner label="Working" /> Making a copy with this speed. You can go on editing.
        </p>
      ) : (
        <p className="ed-hint">
          {seconds === 1 ? '' : `The clip becomes ${seconds > 1 ? 'longer' : 'shorter'}: ${Math.round(seconds * 100)}% of its length at normal speed. `}
          This makes a copy of this part of the file. The original stays as it is.
        </p>
      )}
    </div>
  );
}
