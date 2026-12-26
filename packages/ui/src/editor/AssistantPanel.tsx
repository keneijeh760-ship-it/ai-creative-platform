import type { CompositionView } from '@acp/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../components/icons';
import { Button, Spinner } from '../components/primitives';
import { useSpeechInput } from '../hooks/useSpeechInput';
import type { LocalDirectorStatus, PlatformAdapter } from '../platform';
import { useSession } from '../session';
import { SpeechSetupDialog } from '../setup/SpeechSetupDialog';
import { useAutoSend } from '../voice/useAutoSend';
import { useVoice } from '../voice/useVoice';
import { voiceCommand } from '../voice/voiceCommand';
import { VoiceStatus } from '../voice/VoiceStatus';
import type { ReplyEntry, ThreadEntry } from './assistantThread';
import { clipEnd, clipStart, fileSize, timecode } from './composition';
import { IconButton, LiveText } from './controls';
import { type PlaybackClock, useAtPlayhead } from './playback';
import type { AssistantRequest } from './useAssistant';

export interface SelectedClipContext {
  id: string;
  name: string;
  start: number;
  end: number;
  hasPicture: boolean;
  hasSound: boolean;
}

// A media-local test runs every entry through the rule-based planner, so keep this a plain list of strings.
const SUGGESTIONS = [
  'Remove the silences',
  'Tighten this clip',
  'Split at the playhead',
  'Zoom in on this clip',
  'Close the gaps',
];

/** Only requests that make sense for what is on the timeline right now. */
export function suggestionsFor(
  composition: CompositionView,
  selected: SelectedClipContext | null,
  playhead: number,
): string[] {
  const main = composition.tracks.find((track) => track.role === 'PRIMARY_VIDEO')?.clips ?? [];
  const ordered = [...main].sort((a, b) => clipStart(a) - clipStart(b));
  const gap = ordered.some((clip, i) => clipStart(clip) - (i > 0 ? clipEnd(ordered[i - 1]!) : 0) > 0.05);
  const cuttable = composition.tracks
    .filter((track) => !track.locked)
    .flatMap((track) => track.clips)
    .some(
      (clip) =>
        (!selected || clip.id === selected.id) &&
        playhead > clipStart(clip) + 0.1 &&
        playhead < clipEnd(clip) - 0.1,
    );
  const fits: Record<string, boolean> = {
    'Remove the silences': !selected,
    'Tighten this clip': selected?.hasSound === true,
    'Split at the playhead': cuttable,
    'Zoom in on this clip': selected?.hasPicture === true,
    'Close the gaps': gap && !selected,
  };
  return SUGGESTIONS.filter((text) => fits[text]);
}

const SETUP_HINT =
  'To use an AI model, set OPENROUTER_API_KEY and ACP_LOCAL_DIRECTOR_MODE=vision before starting the app.';

/** Plain words for what will answer. The rule-based planner must never pass for an AI model. */
export function describeDirector(
  status: LocalDirectorStatus | undefined,
  host: PlatformAdapter['kind'] = 'desktop',
): {
  label: string;
  detail: string;
  model: boolean;
} {
  if (!status) return { label: 'Checking planner', detail: '', model: false };
  if (status.problem)
    return {
      label: 'Built-in rules',
      detail: `${status.problem} Built-in rules, which are not AI, answer simple requests.`,
      model: false,
    };
  if (status.mode === 'mock') {
    return {
      label: 'Mock planner',
      detail: `Built-in rules on this computer, not an AI model. Nothing is uploaded.${host === 'web' ? '' : ` ${SETUP_HINT}`}`,
      model: false,
    };
  }
  if (!status.credentialsConfigured) {
    return status.fallbackToMock
      ? {
          label: 'Mock planner',
          detail: `No key is set for ${status.modelKey}, so built-in rules answer instead.`,
          model: false,
        }
      : {
          label: 'Model unavailable',
          detail: `No key is set for ${status.modelKey}. Requests will fail until one is added.`,
          model: false,
        };
  }
  return {
    label: status.modelKey,
    detail:
      'Small still frames from your clips are sent to this model. Full files never leave this computer.',
    model: true,
  };
}

export function AssistantPanel({
  projectName,
  composition,
  selected,
  clock,
  fps,
  thread,
  working,
  revision,
  onSend,
  onStop,
  onApply,
  onReject,
  onUndo,
  onClear,
  onClose,
}: {
  projectName: string;
  composition: CompositionView;
  selected: SelectedClipContext | null;
  clock: PlaybackClock;
  fps: number;
  thread: ThreadEntry[];
  working: boolean;
  revision: number;
  onSend: (request: AssistantRequest) => void;
  onStop: () => void;
  onApply: () => void;
  onReject: () => void;
  onUndo: () => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const { platform } = useSession();
  const status = useQuery({
    queryKey: ['local-director-status'],
    queryFn: () => platform.getLocalDirectorStatus!(),
    enabled: Boolean(platform.getLocalDirectorStatus),
  });
  const hasClips = composition.tracks.some((track) => track.clips.length > 0);
  // Joined to a string so the panel renders only when the list itself changes, not on every playhead move.
  const suggestions = useAtPlayhead(clock, (seconds) =>
    thread.length > 0 ? '' : suggestionsFor(composition, selected, seconds).join('\n'),
  )
    .split('\n')
    .filter(Boolean);
  const director = status.isError
    ? { label: 'Planner status unavailable', detail: '', model: false }
    : describeDirector(status.data, platform.kind);
  const log = useRef<HTMLDivElement>(null);
  const count = thread.length;
  const last = thread[count - 1];
  const lastStatus = last?.kind === 'reply' ? last.status : null;
  const proposalOpen = lastStatus === 'proposed';
  const canUndo = last?.kind === 'reply' && last.status === 'applied' && last.appliedRevision === revision;

  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [count, lastStatus]);

  return (
    <section className="ed-panel ed-assistant" aria-label="Assistant">
      <header className="ed-panel-head">
        <h2>Assistant</h2>
        <div className="ed-panel-actions">
          <IconButton
            icon="trash"
            size={14}
            label="Clear conversation"
            disabled={count === 0}
            onClick={onClear}
          />
          <IconButton icon="close" size={14} label="Close assistant" onClick={onClose} />
        </div>
      </header>
      <div className="as-log" ref={log} role="log" aria-label="Conversation" aria-live="polite">
        {count === 0 ? (
          <div className="as-empty">
            <p>Describe a change to the cut. You see every edit before it touches the timeline.</p>
            {hasClips ? (
              <ul>
                {suggestions.map((text) => (
                  <li key={text}>
                    <button
                      type="button"
                      onClick={() => onSend(requestFor(text, selected, clock, fps, projectName))}
                    >
                      {text}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ed-hint">Add a clip to the timeline first, so there is something to edit.</p>
            )}
          </div>
        ) : (
          thread.map((entry) =>
            entry.kind === 'request' ? (
              <div key={entry.id} className="as-request">
                <p>{entry.text}</p>
                <span>{entry.context.join(', ')}</span>
              </div>
            ) : (
              <Reply
                key={entry.id}
                entry={entry}
                revision={revision}
                onStop={onStop}
                onApply={onApply}
                onReject={onReject}
                onUndo={onUndo}
              />
            ),
          )
        )}
      </div>
      <Composer
        projectName={projectName}
        selected={selected}
        clock={clock}
        fps={fps}
        working={working}
        proposalOpen={proposalOpen}
        canUndo={canUndo}
        onSend={onSend}
        onStop={onStop}
        onApply={onApply}
        onReject={onReject}
        onUndo={onUndo}
      />
      <p className={`as-model${director.model ? ' is-model' : ''}`}>
        <strong>{director.label}</strong>
        {director.detail ? <span>{director.detail}</span> : null}
      </p>
    </section>
  );
}

/** What a growing transcript has gained. A transcript that restarted counts as new from its beginning. */
export function newSpeech(before: string, after: string): string {
  return (after.startsWith(before) ? after.slice(before.length) : after).trim();
}

function requestFor(
  text: string,
  clip: SelectedClipContext | null,
  clock: PlaybackClock,
  fps: number,
  projectName: string,
  withPlayhead = true,
): AssistantRequest {
  const seconds = withPlayhead ? clock.getTime() : (clip?.start ?? 0);
  return {
    text,
    range:
      clip || withPlayhead
        ? {
            playheadSeconds: seconds,
            selectedClipId: clip?.id ?? null,
            ...(clip ? { selectionStartSeconds: clip.start, selectionEndSeconds: clip.end } : {}),
          }
        : null,
    context: [projectName, clip?.name, withPlayhead ? timecode(seconds, fps) : null].filter(
      (item): item is string => Boolean(item),
    ),
  };
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  // Hidden from the live region, or it would be read out every second.
  return (
    <span className="ed-timecode" aria-hidden="true">
      {Math.max(0, Math.round((now - since) / 1000))} s
    </span>
  );
}

const SHOWN_LINES = 8;

export function Reply({
  entry,
  revision,
  onStop,
  onApply,
  onReject,
  onUndo,
}: {
  entry: ReplyEntry;
  revision: number;
  onStop: () => void;
  onApply: () => void;
  onReject: () => void;
  onUndo: () => void;
}) {
  const [all, setAll] = useState(false);
  const { proposal, status } = entry;
  if (status === 'working') {
    return (
      <div className="as-working">
        <Spinner label="Planning edits" />
        <span>Reading media and planning edits</span>
        <Elapsed since={entry.startedAt} />
        <Button variant="ghost" onClick={onStop}>
          Stop
        </Button>
      </div>
    );
  }
  const lines = proposal ? (all ? proposal.lines : proposal.lines.slice(0, SHOWN_LINES)) : [];
  const open = status === 'proposed' || status === 'applying';
  return (
    <div className={`as-reply is-${status}`}>
      {proposal ? (
        <>
          <p>{proposal.rationale}</p>
          {proposal.fallbackReason ? (
            <p className="as-warning">
              <Icon name="warning" size={13} />
              <span>
                The model did not answer ({proposal.fallbackReason}). These edits come from the built-in
                rules.
              </span>
            </p>
          ) : null}
          <div className="as-changes">
            <header>
              <strong>{`${proposal.lines.length} ${proposal.lines.length === 1 ? 'change' : 'changes'}`}</strong>
              <span>{proposal.isMock ? 'Mock planner, not AI' : proposal.modelKey}</span>
            </header>
            <ol>
              {lines.map((line, i) => (
                <li key={i} className={/^(Remove|Cut)/.test(line.verb) ? 'is-removal' : undefined}>
                  <span className="as-verb">{line.verb}</span>
                  <span className="as-target" title={line.target}>
                    {line.target}
                  </span>
                  <span className="as-detail">{line.detail}</span>
                </li>
              ))}
            </ol>
            {proposal.lines.length > SHOWN_LINES ? (
              <button type="button" className="link" onClick={() => setAll((value) => !value)}>
                {all ? 'Show fewer' : `Show all ${proposal.lines.length}`}
              </button>
            ) : null}
            {open ? (
              <footer>
                <Button variant="ghost" disabled={status === 'applying'} onClick={onReject}>
                  Reject
                </Button>
                <Button variant="primary" busy={status === 'applying'} onClick={onApply}>
                  Apply
                </Button>
              </footer>
            ) : null}
          </div>
          {proposal.egressBytes > 0 ? (
            <p className="as-note">
              Sent {proposal.inspectedFrames} frames ({fileSize(proposal.egressBytes)}) to the model.
            </p>
          ) : null}
        </>
      ) : null}
      {status === 'applied' ? (
        <p className="as-outcome is-good">
          <Icon name="check" size={13} />
          <span>Applied to the timeline</span>
          {entry.appliedRevision === revision ? (
            <Button variant="ghost" onClick={onUndo}>
              Undo this edit
            </Button>
          ) : null}
        </p>
      ) : status === 'undone' ? (
        <p className="as-outcome">Applied, then undone.</p>
      ) : status === 'rejected' ? (
        <p className="as-outcome">Rejected. The timeline was not changed.</p>
      ) : status === 'cancelled' ? (
        <p className="as-outcome">Stopped. The timeline was not changed.</p>
      ) : status === 'expired' ? (
        <p className="as-outcome">No longer available. Ask again to get a fresh proposal.</p>
      ) : status === 'failed' ? (
        <p className="as-outcome is-bad" role="alert">
          <Icon name="warning" size={13} />
          <span>{entry.error ?? 'The request failed.'}</span>
        </p>
      ) : null}
    </div>
  );
}

function Composer({
  projectName,
  selected,
  clock,
  fps,
  working,
  proposalOpen,
  canUndo,
  onSend,
  onStop,
  onApply,
  onReject,
  onUndo,
}: {
  projectName: string;
  selected: SelectedClipContext | null;
  clock: PlaybackClock;
  fps: number;
  working: boolean;
  proposalOpen: boolean;
  canUndo: boolean;
  onSend: (request: AssistantRequest) => void;
  onStop: () => void;
  onApply: () => void;
  onReject: () => void;
  onUndo: () => void;
}) {
  const [draft, setDraft] = useState('');
  const [useClip, setUseClip] = useState(true);
  const [usePlayhead, setUsePlayhead] = useState(true);
  const input = useRef<HTMLTextAreaElement>(null);
  const speech = useSpeechInput();
  const heard = useRef('');
  // Only for hosts without their own speech recognition. The transcript grows as phrases are finalised, so only the new part joins the draft.
  useEffect(() => {
    const added = newSpeech(heard.current, speech.transcript);
    heard.current = speech.transcript;
    if (added) setDraft((current) => (current.trim() ? `${current.trimEnd()} ${added}` : added));
  }, [speech.transcript]);

  useLayoutEffect(() => {
    const node = input.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${Math.min(160, node.scrollHeight)}px`;
  }, [draft]);

  const send = () => {
    const text = draft.trim();
    if (!text || working) return;
    if (speech.isListening) speech.abort();
    onSend(requestFor(text, useClip ? selected : null, clock, fps, projectName, usePlayhead));
    setDraft('');
  };

  /** A spoken conversation: after each answer it listens again, until nobody speaks or the user ends it. */
  const [talking, setTalking] = useState(false);
  const autoSend = useAutoSend(send);
  const voice = useVoice((text) => {
    const command = voiceCommand(text, { proposalOpen, canUndo });
    if (command === 'apply') onApply();
    else if (command === 'reject') onReject();
    else if (command === 'undo') onUndo();
    else if (command === 'end') setTalking(false);
    else {
      setDraft((current) => (current.trim() ? `${current.trimEnd()} ${text}` : text));
      autoSend.begin();
    }
  });
  const { start: listen, cancel: stopListening } = voice;
  const quiet = voice.state === 'idle' && autoSend.left === null;
  const heardOnce = useRef(false);
  useEffect(() => {
    if (!talking || working || !quiet) return;
    // A moment for the last answer to arrive, so that the microphone does not open and close again.
    const timer = setTimeout(
      () =>
        void listen(heardOnce.current).then((heard) =>
          heard ? (heardOnce.current = true) : setTalking(false),
        ),
      heardOnce.current ? 500 : 0,
    );
    return () => clearTimeout(timer);
  }, [talking, working, quiet, listen]);
  const endTalk = () => {
    setTalking(false);
    autoSend.stop();
    stopListening();
  };
  const write = (text: string) => {
    if (talking) endTalk();
    setDraft(text);
  };

  return (
    <form
      className="as-composer"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className="as-chips" role="group" aria-label="Context sent with the request">
        <span className="as-chip">
          <Icon name="film" size={12} />
          <span>{projectName}</span>
        </span>
        {selected ? (
          <button
            type="button"
            className="as-chip"
            aria-pressed={useClip}
            data-tip={useClip ? 'Leave this clip out' : 'Include this clip'}
            onClick={() => setUseClip(!useClip)}
          >
            <Icon name="cursor" size={12} />
            <span>{selected.name}</span>
          </button>
        ) : null}
        <button
          type="button"
          className="as-chip"
          aria-pressed={usePlayhead}
          data-tip={usePlayhead ? 'Leave the playhead out' : 'Include the playhead'}
          onClick={() => setUsePlayhead(!usePlayhead)}
        >
          <Icon name="clock" size={12} />
          <LiveText
            className="ed-timecode"
            subscribe={clock.subscribeTime}
            read={() => timecode(clock.getTime(), fps)}
          />
        </button>
      </div>
      <textarea
        ref={input}
        name="assistant-request"
        aria-label="Ask the assistant to edit"
        placeholder="Describe an edit"
        rows={2}
        maxLength={2000}
        value={draft}
        onChange={(e) => write(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
      />
      <VoiceStatus
        voice={voice}
        left={autoSend.left}
        hint={proposalOpen ? 'Say "apply" or "no"' : undefined}
        onCancelSend={() => {
          endTalk();
          setDraft('');
        }}
      />
      {voice.needsSetup ? <SpeechSetupDialog onClose={voice.closeSetup} /> : null}
      {speech.isListening || speech.interimTranscript ? (
        <p className="as-hearing" role="status">
          {speech.interimTranscript || 'Listening'}
        </p>
      ) : null}
      {speech.error ? (
        <p className="as-hearing is-bad" role="alert">
          {speech.error}
        </p>
      ) : null}
      <div className="as-composer-row">
        {voice.available ? (
          <IconButton
            icon="mic"
            label={talking ? 'End voice mode' : 'Talk to the assistant'}
            pressed={talking}
            onClick={() => {
              if (talking) return endTalk();
              heardOnce.current = false;
              voice.clearError();
              setTalking(true);
            }}
          />
        ) : (
          <IconButton
            icon="mic"
            label={speech.isListening ? 'Stop voice input' : 'Start voice input'}
            tip={speech.isSupported ? undefined : 'Voice input is not available here'}
            pressed={speech.isListening}
            disabled={!speech.isSupported}
            onClick={() => void speech.toggle()}
          />
        )}
        <span className="ed-spacer" />
        {working ? (
          <button
            type="button"
            className="as-send is-stop"
            aria-label="Stop request"
            data-tip="Stop"
            onClick={onStop}
          >
            <Icon name="stop" size={14} />
          </button>
        ) : (
          <button
            type="submit"
            className="as-send"
            aria-label="Send"
            data-tip="Send"
            data-shortcut="Enter"
            disabled={!draft.trim()}
          >
            <Icon name="arrowUp" size={16} />
          </button>
        )}
      </div>
    </form>
  );
}
