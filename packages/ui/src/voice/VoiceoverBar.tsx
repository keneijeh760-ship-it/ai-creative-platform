import { useEffect, useState } from 'react';
import { MAX_RECORDING_SECONDS } from '../../../media-local/src/wav';
import { Button, Spinner } from '../components/primitives';
import { shortDuration } from '../editor/composition';
import type { Voiceover } from './useVoiceover';

/** Shown over the editor for as long as the microphone is on, whichever panel is open. */
export function VoiceoverBar({ voiceover }: { voiceover: Voiceover }) {
  const { state, startedAt } = voiceover;
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (state !== 'recording') return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [state]);
  if (state === 'idle') return null;
  const seconds = Math.max(0, (now - startedAt) / 1000);
  return (
    <div className="ed-voiceover" role="region" aria-label="Voiceover">
      {state === 'recording' ? (
        <>
          <span className="ed-voiceover-dot" aria-hidden="true" />
          <span role="status">Recording</span>
          <span className="ed-voiceover-time">
            {shortDuration(seconds)} of {shortDuration(MAX_RECORDING_SECONDS)}
          </span>
          <span className="ed-voiceover-level" aria-hidden="true">
            <span ref={voiceover.meter} />
          </span>
          <Button variant="primary" onClick={voiceover.stop}>
            Stop and keep
          </Button>
          <Button variant="ghost" onClick={voiceover.discard}>
            Discard
          </Button>
        </>
      ) : state === 'unsaved' ? (
        <>
          <span role="alert">The recording is not saved yet. {voiceover.error}</span>
          <Button variant="primary" onClick={voiceover.retry}>
            Try again
          </Button>
          <Button variant="ghost" onClick={voiceover.discard}>
            Discard
          </Button>
        </>
      ) : (
        <>
          <Spinner label={state === 'opening' ? 'Opening the microphone' : 'Saving the recording'} />
          <span>{state === 'opening' ? 'Opening the microphone' : 'Saving the recording'}</span>
          {state === 'opening' ? (
            <Button variant="ghost" onClick={voiceover.discard}>
              Cancel
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}
