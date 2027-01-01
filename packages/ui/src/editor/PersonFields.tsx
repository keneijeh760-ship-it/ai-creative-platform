import { type ClipCutout, type ClipEffects, type ClipView, clipSpeed, type CopiedClip, rationalToSeconds, type TrackView } from '@acp/contracts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { maskCovers, timeLeft } from '../../../media-local/src/cutout';
import { worksOnTop } from '../../../media-local/src/visual-effects';
import { Button, Spinner } from '../components/primitives';
import type { LocalMediaAsset } from '../platform';
import { useSession } from '../session';
import { clipEnd, clipStart, normaliseEffects } from './composition';
import { hasGraphicsChip } from './graphicsChip';
import { Section } from './Inspector';
import { fullFrameLayout } from './keyframes';
import { type CutoutProgress, makeCutout } from './makeCutout';
import type { LocalEditorCommands } from './useLocalEditor';

type Use = 'remove' | 'text' | 'again';

/** What a clip shows only when it fills the frame. A cut-out cannot follow it. */
const fillsFrame = (effects: ClipEffects) => Boolean(effects.transitionIn || effects.motion || effects.videoEffects?.some((item) => !worksOnTop(item.id)));

export function withCutout(effects: ClipEffects, cutout: ClipCutout): ClipEffects {
  const { transform, background: _background, frame: _frame, ...rest } = effects;
  return { ...rest, layout: effects.layout ?? fullFrameLayout(transform), cutout };
}

/** The same clip once more, for the track above: only the person, without the sound and captions of the first. */
export function personAbove(clip: ClipView, cutout: ClipCutout): CopiedClip {
  const { id: _id, linkedClipId: _linked, sortIndex: _index, group: _group, ...rest } = clip;
  const { captions: _captions, audio: _audio, ...look } = clip.effects ?? {};
  return { ...rest, trackKind: 'VIDEO', effects: normaliseEffects({ ...withCutout(look, cutout), audio: { gainDb: -40 } }) };
}

const partOf = (clip: ClipView) => {
  const from = rationalToSeconds(clip.inPoint);
  return { from, to: from + rationalToSeconds(clip.duration) * clipSpeed(clip) };
};

/** Takes the background away around people, or makes room for text behind them. */
export function PersonFields({ projectId, clip, track, tracks, asset, commands }: { projectId: string; clip: ClipView; track: TrackView; tracks: readonly TrackView[]; asset: LocalMediaAsset; commands: LocalEditorCommands }) {
  const { platform } = useSession();
  const [progress, setProgress] = useState<CutoutProgress | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const job = useRef<AbortController | null>(null);
  const latest = useRef({ clip, tracks });
  latest.current = { clip, tracks };
  const slow = useMemo(() => !hasGraphicsChip(), []);
  // Another clip was picked, so nobody is waiting for this any more.
  useEffect(() => () => job.current?.abort(new Error('Stopped')), []);
  const api = platform.cutouts;
  if (!api || asset.kind !== 'VIDEO' || clipSpeed(clip) <= 0) return null;

  const effects = clip.effects ?? {};
  const { cutout } = effects;
  const { from, to } = partOf(clip);
  const next = track.clips.find((other) => other.effects?.transitionIn && Math.abs(clipStart(other) - clipEnd(clip)) < 0.02);
  const blocked = !cutout && (fillsFrame(effects) || Boolean(next));
  const outgrown = Boolean(cutout && !maskCovers(cutout, from, to));

  /** Another clip of the same file may already have a mask of this part. */
  const madeBefore = () => {
    for (const other of latest.current.tracks.flatMap((item) => item.clips)) {
      const found = other.assetId === clip.assetId ? other.effects?.cutout : undefined;
      if (found && maskCovers(found, from, to)) return found;
    }
    return null;
  };

  const start = async (use: Use) => {
    const control = new AbortController();
    job.current = control;
    setMessage(null);
    setProgress({ share: 0, secondsLeft: null });
    try {
      const ready = madeBefore();
      const made = ready ? { cutout: ready, dark: false, found: 1 } : await makeCutout(api, projectId, { assetId: clip.assetId, startSeconds: from, seconds: to - from }, control.signal, setProgress);
      if (control.signal.aborted) return;
      const now = latest.current.clip;
      const part = partOf(now);
      if (now.assetId !== clip.assetId || !maskCovers(made.cutout, part.from, part.to) || (!now.effects?.cutout && fillsFrame(now.effects ?? {}))) return setMessage('The clip was changed meanwhile, so nothing was done. Try again.');
      if (!ready) await commands.refreshMedia();
      const done = await commands.setVisuals((composition) => {
        const item = composition.tracks.flatMap((one) => one.clips).find((one) => one.id === clip.id) ?? now;
        return use === 'text' ? { cut: { type: 'Paste', clips: [personAbove(item, made.cutout)], at: item.start } } : { clips: [{ clipId: clip.id, effects: normaliseEffects(withCutout(item.effects ?? {}, made.cutout)) }] };
      });
      if (!done) return;
      const notes = [
        use === 'text' ? 'Done. The person is now also on a track above. Add a text, select it and turn on Behind the person.' : 'Done. Put a video or picture on a track below this clip to give it a new background.',
        ...(made.dark ? ['This clip is dark, so arms and hair may be missing. Check it, and film with more light if you can.'] : []),
        ...(made.found < 0.9 ? ['In some parts no person was found. Those parts show nothing of this clip.'] : []),
      ];
      setMessage(notes.join(' '));
    } catch (error) {
      if (!control.signal.aborted) setMessage(error instanceof Error ? error.message : 'The person could not be cut out.');
    } finally {
      if (job.current === control) setProgress(null);
    }
  };
  const remove = () => {
    const { cutout: _cutout, ...rest } = effects;
    void commands.setEffects(clip.id, normaliseEffects(rest));
  };

  return (
    <Section title="Cut out the person" onReset={cutout ? remove : null}>
      {outgrown ? (
        <p className="ed-hint" role="alert">
          This clip now shows a part that was not cut out yet. Cut the person out again.
        </p>
      ) : null}
      {progress ? (
        <p className="ed-hint" role="status">
          <Spinner label="Working" /> Cutting out the person, {Math.round(progress.share * 100)}%{progress.secondsLeft === null ? '' : `, ${timeLeft(progress.secondsLeft)}`}{' '}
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
      ) : blocked ? (
        <p className="ed-hint">This clip has a transition, a movement or an effect that fills the frame. Take it off first, then the person can be cut out.</p>
      ) : cutout ? (
        outgrown ? (
          <Button variant="secondary" disabled={asset.bindingStatus !== 'available'} onClick={() => void start('again')}>
            Cut out again
          </Button>
        ) : null
      ) : (
        <>
          <Button variant="secondary" disabled={asset.bindingStatus !== 'available'} onClick={() => void start('remove')}>
            Remove the background
          </Button>
          <Button variant="secondary" disabled={asset.bindingStatus !== 'available'} onClick={() => void start('text')}>
            Put text behind the person
          </Button>
          <p className="ed-hint">
            {slow ? 'This computer has no graphics chip that the app can use, so one minute of video can take half an hour. ' : 'This takes longer than the clip itself. '}
            It works best in good light with the person close to the camera. The video stays on this computer.
          </p>
        </>
      )}
      {message ? (
        <p className="ed-hint" role="status">
          {message}
        </p>
      ) : null}
    </Section>
  );
}
