import { Button } from '../components/primitives';
import type { useVoice } from './useVoice';

/** What the microphone is doing now. It is always on the screen while it records. */
export function VoiceStatus({
  voice,
  left,
  hint,
  onCancelSend,
}: {
  voice: ReturnType<typeof useVoice>;
  left: number | null;
  hint?: string;
  onCancelSend: () => void;
}) {
  if (left !== null)
    return (
      <p className="voice-status" role="status">
        <span>Sending in {left}</span>
        <Button variant="ghost" onClick={onCancelSend}>
          Cancel
        </Button>
      </p>
    );
  if (voice.state === 'listening')
    return (
      <p className="voice-status" role="status">
        <span ref={voice.meter} className="voice-level" aria-hidden="true" />
        <span>Listening{hint ? `. ${hint}` : ''}</span>
        <Button variant="ghost" onClick={voice.done}>
          Done
        </Button>
      </p>
    );
  if (voice.state === 'writing')
    return (
      <p className="voice-status" role="status">
        <span>Writing down what you said</span>
      </p>
    );
  return voice.error ? (
    <p className="voice-status is-bad" role="alert">
      <span>{voice.error}</span>
    </p>
  ) : null;
}
