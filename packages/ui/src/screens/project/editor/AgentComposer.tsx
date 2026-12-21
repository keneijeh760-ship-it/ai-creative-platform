import { useState } from 'react';
import { Button, TextArea } from '../../../components/primitives';
import { useSpeechInput } from './useSpeechInput';

const DEFAULT_CHIPS = ['Tighten pacing', 'Drop silences', 'Add B-roll in the middle', 'Interpret brief', 'Generate stills'];

export function AgentComposer({
  disabled,
  busy,
  onSend,
  chips = DEFAULT_CHIPS,
  placeholder = 'Describe the video you want — or pick a chip. Type or use the mic.',
}: {
  disabled?: boolean;
  busy?: boolean;
  onSend: (text: string, via: 'text' | 'voice') => void;
  chips?: string[];
  placeholder?: string;
}) {
  const [draft, setDraft] = useState('');
  const [viaVoice, setViaVoice] = useState(false);
  const speech = useSpeechInput((chunk) => {
    setViaVoice(true);
    setDraft((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk));
  });

  const send = (text = draft.trim(), via: 'text' | 'voice' = viaVoice ? 'voice' : 'text') => {
    if (!text || disabled || busy) return;
    onSend(text, via);
    setDraft('');
    setViaVoice(false);
    if (speech.listening) speech.stop();
  };

  const toggleMic = () => {
    if (speech.listening) speech.stop();
    else speech.start();
  };

  return (
    <div className="agent-composer">
      {chips.length > 0 ? (
        <div className="agent-chips" role="group" aria-label="Quick prompts">
          {chips.map((chip) => (
            <button key={chip} type="button" className="agent-chip" disabled={disabled || busy} onClick={() => send(chip, 'text')}>
              {chip}
            </button>
          ))}
        </div>
      ) : null}
      <TextArea
        aria-label="Message the agent"
        rows={3}
        disabled={disabled}
        value={draft}
        placeholder={placeholder}
        onChange={(e) => {
          setViaVoice(false);
          setDraft(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            send();
          }
        }}
      />
      {speech.listening && speech.interim ? (
        <p className="agent-interim" aria-live="polite">
          Hearing: {speech.interim}
        </p>
      ) : null}
      <div className="agent-composer-actions">
        <Button
          variant={speech.listening ? 'primary' : 'ghost'}
          disabled={disabled || !speech.supported}
          aria-pressed={speech.listening}
          aria-label={speech.listening ? 'Stop listening' : 'Speak to agent'}
          title={speech.supported ? (speech.listening ? 'Stop listening' : 'Speak to the agent') : 'Voice input unavailable here'}
          onClick={toggleMic}
        >
          {speech.listening ? 'Listening…' : 'Mic'}
        </Button>
        <span className="agent-composer-hint">
          {speech.listening ? 'Speak naturally — Enter to send' : 'Enter to send · Shift+Enter for newline'}
        </span>
        <Button variant="primary" disabled={disabled || !draft.trim()} busy={busy} onClick={() => send()}>
          Send
        </Button>
      </div>
      {speech.error ? <p className="field-error" role="alert">{speech.error}</p> : null}
    </div>
  );
}
