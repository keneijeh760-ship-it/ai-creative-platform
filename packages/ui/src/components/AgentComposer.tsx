import { useCallback, useRef, useState } from 'react';
import { Button } from '../components/primitives';
import { Icon } from '../components/primitives';
import { Tooltip } from '../components/primitives';
import { useSpeechInput } from '../hooks/useSpeechInput';

export interface AgentComposerProps {
  onSend: (text: string) => void;
  onStop?: () => void;
  isGenerating?: boolean;
  disabled?: boolean;
  placeholder?: string;
}

export function AgentComposer({
  onSend,
  onStop,
  isGenerating = false,
  disabled = false,
  placeholder = 'Ask the agent to edit…',
}: AgentComposerProps) {
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const {
    isSupported,
    permissionState,
    isListening,
    micState,
    error,
    start,
    stop,
    clear,
    toggle,
    requestPermission,
  } = useSpeechInput();

  const handleSend = useCallback(() => {
    const text = draft.trim();
    if (!text || disabled) return;
    onSend(text);
    setDraft('');
    inputRef.current?.focus();
  }, [draft, disabled, onSend]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  const handleMicClick = useCallback(async () => {
    if (micState === 'listening') {
      stop();
      return;
    }
    if (micState === 'processing') return;
    const state = await requestPermission();
    if (state === 'granted') {
      await start();
    } else {
      // Permission denied — error state shown by hook
    }
  }, [micState, requestPermission, start]);

  const isMicDisabled = !isSupported || disabled || micState === 'processing' || error !== null;

  const micLabel =
    micState === 'listening' ? 'Stop voice input' : micState === 'processing' ? 'Transcribing…' : 'Start voice input';

  return (
    <div className="agent-composer">
      <div className="agent-composer-input-wrap">
        <Tooltip label={micLabel} disabled={isMicDisabled}>
          <Button
            variant="ghost"
            onClick={handleMicClick}
            disabled={isMicDisabled}
            aria-label={micLabel}
            className="agent-composer-mic"
          >
            <Icon name={isListening ? 'stop' : 'mic'} size={16} />
          </Button>
        </Tooltip>

        <textarea
          ref={inputRef}
          className="agent-composer-input"
          placeholder={placeholder}
          value={draft}
          onChange={(e) => setDraft((e.target as HTMLTextAreaElement).value)}
          onKeyDown={handleKeyDown}
          disabled={disabled || isGenerating}
          spellCheck={false}
          rows={1}
          style={{ height: 'auto' }}
          onInput={(e) => {
            setDraft((e.target as HTMLTextAreaElement).value);
            // Auto-resize textarea
            const el = e.target as HTMLTextAreaElement;
            el.style.height = 'auto';
            el.style.height = `${el.scrollHeight}px`;
          }}
        />

        {isGenerating ? (
          <Button variant="primary" onClick={onStop} disabled={disabled} aria-label="Stop generation">
            <Icon name="stop" size={14} />
          </Button>
        ) : (
          <Button
            variant="primary"
            onClick={handleSend}
            disabled={disabled || !draft.trim() || isGenerating}
            aria-label="Send message"
          >
            Send
          </Button>
        )}
      </div>

      {error && (
        <div className="agent-composer-error">
          <Icon name="alertCircle" size={12} />
          <span>{error}</span>
          <Button variant="ghost" onClick={clear}>
            Dismiss
          </Button>
        </div>
      )}

      {!isSupported && (
        <div className="agent-composer-unsupported">
          <Icon name="alertTriangle" size={12} />
          <span>Voice input unavailable in this browser</span>
        </div>
      )}
    </div>
  );
}
