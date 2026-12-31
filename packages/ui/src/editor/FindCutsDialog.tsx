import { type ClipView, clipSpeed, rationalToSeconds } from '@acp/contracts';
import { useEffect, useState } from 'react';
import { Button, Modal, Spinner } from '../components/primitives';
import type { LocalMediaAsset } from '../platform';
import { findCuts } from './findCuts';

/** Looks through a finished video for its cuts, and splits the clip there when that is wanted. */
export function FindCutsDialog({ clip, asset, fps, onClose, onSplit }: { clip: ClipView; asset: LocalMediaAsset; fps: number; onClose: () => void; /** Frames since the start of the clip. */ onSplit: (frames: number[]) => void }) {
  const [progress, setProgress] = useState(0);
  const [found, setFound] = useState<number[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const control = new AbortController();
    findCuts(asset, { inPoint: rationalToSeconds(clip.inPoint), seconds: rationalToSeconds(clip.duration), speed: clipSpeed(clip) }, fps, control.signal, setProgress)
      .then((cuts) => !control.signal.aborted && setFound(cuts))
      .catch((error: unknown) => !control.signal.aborted && setProblem(error instanceof Error ? error.message : 'The video could not be looked through.'));
    return () => control.abort(new Error('Stopped'));
    // The dialog covers the timeline, so the clip cannot change while it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const count = found?.length ?? 0;
  return (
    <Modal
      title="Find the cuts in this video"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{count > 0 || (!found && !problem) ? 'Cancel' : 'Close'}</Button>
          {count > 0 ? (
            <Button variant="primary" onClick={() => onSplit(found!)}>
              {count === 1 ? 'Split there' : `Split at all ${count}`}
            </Button>
          ) : null}
        </>
      }
    >
      {problem ? (
        <p role="alert">{problem}</p>
      ) : found ? (
        <p role="status">
          {count === 0 ? 'No cuts were found.' : count === 1 ? '1 cut was found.' : `${count} cuts were found.`} Slow fades from one shot to the next and very short shots can be missed.
        </p>
      ) : (
        <p role="status">
          <Spinner label="Working" /> Looking through the video, {Math.round(progress * 100)}%
        </p>
      )}
    </Modal>
  );
}
