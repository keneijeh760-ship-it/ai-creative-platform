import { type ClipEffects, type ClipView, clipSpeed } from '@acp/contracts';
import { useEffect, useRef, useState } from 'react';
import { followFace, restOnFace } from '../../../media-local/src/reframe';
import { worksOnTop } from '../../../media-local/src/visual-effects';
import { Button, Spinner } from '../components/primitives';
import type { LocalMediaAsset } from '../platform';
import { findFaces } from './findFaces';
import { fullFrameLayout } from './keyframes';

interface Props {
  clip: ClipView;
  asset: LocalMediaAsset;
  frame: { width: number; height: number };
  /** A transition out of this clip needs it to fill the frame, so then the frame rests in one place. */
  hasTransitionOut: boolean;
  onApply(effects: ClipEffects): Promise<void>;
}

const round = (value: number) => Math.round(value * 1e4) / 1e4;

/** Crops the clip to the frame so that the face stays in it, and lets the frame move along when the person does. */
export function KeepFace({ clip, asset, frame, hasTransitionOut, onApply }: Props) {
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const job = useRef<AbortController | null>(null);
  const latest = useRef({ clip, frame, hasTransitionOut });
  latest.current = { clip, frame, hasTransitionOut };
  // Another clip was picked, so nobody is waiting for this any more.
  useEffect(() => () => job.current?.abort(new Error('Stopped')), []);

  const start = async () => {
    const control = new AbortController();
    job.current = control;
    setMessage(null);
    setProgress(0);
    const time = ({ numerator, denominator }: { numerator: number; denominator: number }) => numerator / denominator;
    const about = JSON.stringify([clip.inPoint, clip.duration, clipSpeed(clip), frame]);
    try {
      const { moments, looks } = await findFaces(asset, { inPoint: time(clip.inPoint), seconds: time(clip.duration), speed: clipSpeed(clip) }, control.signal, setProgress);
      if (control.signal.aborted) return;
      const now = latest.current;
      if (JSON.stringify([now.clip.inPoint, now.clip.duration, clipSpeed(now.clip), now.frame]) !== about) return setMessage('The clip was changed meanwhile, so nothing was done. Try again.');
      // A face in a few pictures only is more likely a poster on the wall than the person.
      if (moments.length === 0 || moments.length < looks * 0.25) return setMessage('No face was found that can be followed. Use Position X and Y instead.');
      const effects = now.clip.effects ?? {};
      const source = { width: asset.width!, height: asset.height! };
      const zoom = effects.transform?.scale ?? 1;
      const canMove = !effects.transitionIn && !effects.motion && !now.hasTransitionOut && (effects.videoEffects ?? []).every((effect) => worksOnTop(effect.id));
      const path = followFace(moments, source, now.frame, zoom);
      if (path.length === 1 || !canMove) {
        await onApply({ ...effects, transform: path.length === 1 ? path[0]!.framing : restOnFace(moments, source, now.frame, zoom) });
        setMessage(path.length === 1 ? null : 'The person moves, but the frame stays still because this clip has a transition, a movement or an effect that fills the frame.');
        return;
      }
      const { transform: _transform, ...rest } = effects;
      const place = (framing: (typeof path)[number]['framing']) => {
        const { x, y, scale } = fullFrameLayout(framing);
        return { x: round(x), y: round(y), scale };
      };
      await onApply({ ...rest, layout: place(path[0]!.framing), keyframes: path.map(({ at, framing }) => ({ at: round(at), ...place(framing), opacity: 1 })) });
    } catch (error) {
      if (!control.signal.aborted) setMessage(error instanceof Error ? error.message : 'The face could not be found.');
    } finally {
      if (!control.signal.aborted) setProgress(null);
    }
  };

  return progress === null ? (
    <>
      <Button variant="secondary" onClick={() => void start()}>
        Keep the face in the frame
      </Button>
      {message ? (
        <p className="ed-hint" role="status">
          {message}
        </p>
      ) : null}
    </>
  ) : (
    <p className="ed-hint" role="status">
      <Spinner label="Working" /> Looking for the face, {Math.round(progress * 100)}%{' '}
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => {
          job.current?.abort(new Error('Stopped'));
          setProgress(null);
        }}
      >
        Stop
      </button>
    </p>
  );
}
