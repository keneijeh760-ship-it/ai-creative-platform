import type { CompositionView } from '@acp/contracts';
import { wantsCaptions, wantsFirstCut } from '../../../media-local/src/first-cut';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isOpenTask } from '../agent/agentText';
import { AgentTurn, ApprovalCard, FolderChip, NotesChip, StyleChip } from '../agent/AgentTurn';
import type { AgentApprovalView } from '../agent/types';
import type { AgentsState } from '../agent/useAgents';
import { Icon } from '../components/icons';
import { Badge, Button, Modal, Notice, Spinner } from '../components/primitives';
import { useSpeechInput } from '../hooks/useSpeechInput';
import { LICENCE_QUERY } from '../licence/LicenceDialog';
import { LimitDialog } from '../licence/LimitDialog';
import type { LicenceView } from '../licence/types';
import type { LocalDirectorStatus } from '../platform';
import { useSession } from '../session';
import { SpeechSetupDialog } from '../setup/SpeechSetupDialog';
import { useSpeechFirst } from '../setup/useSpeechFirst';
import { useAutoSend } from '../voice/useAutoSend';
import { useVoice } from '../voice/useVoice';
import { voiceCommand } from '../voice/voiceCommand';
import { VoiceStatus } from '../voice/VoiceStatus';
import { MODES, useAssistantMode } from './assistantMode';
import type { ReplyEntry, ThreadEntry } from './assistantThread';
import { clipEnd, clipStart, timecode } from './composition';
import { IconButton, LiveText, MenuButton } from './controls';
import { type PlaybackClock, useAtPlayhead } from './playback';
import type { AssistantRequest } from './useAssistant';

const NO_APPROVALS: AgentApprovalView[] = [];
const FETCH_LATEST = 'Get my latest video and make it good';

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
  'Add a transition at every cut',
  'Add the Cinema filter to every clip',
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
    'Add a transition at every cut': !selected && ordered.some((clip, i) => i > 0 && Math.abs(clipStart(clip) - clipEnd(ordered[i - 1]!)) < 0.02),
    'Add the Cinema filter to every clip': !selected && ordered.length > 0,
  };
  return SUGGESTIONS.filter((text) => fits[text]);
}

/** Plain words for what will answer. Built-in rules must never pass for AI. */
export function describeDirector(status: LocalDirectorStatus | undefined): { note: string; ai: boolean } {
  if (!status) return { note: '', ai: false };
  const ai = !status.problem && status.mode !== 'mock' && status.credentialsConfigured;
  if (ai) return { note: 'The AI sees your request, the timeline and a few small pictures from your clips. Your files stay on this computer.', ai };
  const rules = 'Simple edits are done by built-in rules, which are not AI.';
  return { note: status.problem ? `${status.problem} ${rules}` : `AI is not on. ${rules}`, ai };
}

/** What the assistant starts elsewhere in the editor. */
export interface AssistantStarts {
  /** There is a video that a first cut can be made of. */
  ready: boolean;
  /** Hands the whole job to the agent. False when it did not start. */
  withAgent: (text: string, withoutAsking: boolean) => Promise<boolean>;
  open: (request: AssistantRequest | null) => void;
  captions: (request: AssistantRequest) => void;
}

export function AssistantPanel({
  projectId,
  projectName,
  composition,
  selected,
  clock,
  fps,
  thread,
  working,
  revision,
  agents,
  starts,
  onSend,
  onStop,
  onApply,
  onReject,
  onUndo,
  onClear,
  onClose,
}: {
  projectId: string;
  projectName: string;
  composition: CompositionView;
  selected: SelectedClipContext | null;
  clock: PlaybackClock;
  fps: number;
  thread: ThreadEntry[];
  working: boolean;
  revision: number;
  agents: AgentsState;
  starts: AssistantStarts;
  onSend: (request: AssistantRequest) => void;
  onStop: () => void;
  onApply: () => void;
  onReject: () => void;
  onUndo: () => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const { platform } = useSession();
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: ['local-director-status'],
    queryFn: () => platform.getLocalDirectorStatus!(),
    enabled: Boolean(platform.getLocalDirectorStatus),
  });
  const licence = useQuery({
    queryKey: LICENCE_QUERY,
    queryFn: () => platform.licence!.get(),
    enabled: Boolean(platform.licence),
  });
  const { overview, run } = agents;
  // A used-up plan changes nothing here. The pop-up says so when something is sent.
  const hasAgents = overview !== null && (overview.setup.ready || Boolean(licence.data?.limit));
  const mode = useAssistantMode(hasAgents);
  const canFetch = hasAgents && mode.mode !== 'edit';
  const tasks = useMemo(() => (overview?.tasks ?? []).filter((task) => task.projectId === projectId), [overview, projectId]);
  const approvals = overview?.approvals ?? NO_APPROVALS;
  const mine = approvals.filter((approval) => tasks.some((task) => task.id === approval.taskId));
  const elsewhere = approvals.filter((approval) => !mine.includes(approval));
  const openTasks = tasks.filter(isOpenTask);

  const hasClips = composition.tracks.some((track) => track.clips.length > 0);
  const empty = thread.length === 0 && tasks.length === 0;
  // Joined to a string so the panel renders only when the list itself changes, not on every playhead move.
  const suggestions = useAtPlayhead(clock, (seconds) =>
    empty ? suggestionsFor(composition, selected, seconds).join('\n') : '',
  )
    .split('\n')
    .filter(Boolean);
  const director = status.isError || licence.data?.limit ? { note: '', ai: false } : describeDirector(status.data);
  const log = useRef<HTMLDivElement>(null);
  const last = thread[thread.length - 1];
  const lastReply = last?.kind === 'reply' ? last : null;
  const lastStatus = lastReply?.status ?? null;
  const question = mine.find((approval) => approval.kind !== 'delete');
  const canUndo = lastReply?.status === 'applied' && lastReply.appliedRevision === revision;
  const seen = `${thread.length} ${lastStatus} ${approvals.length} ${tasks.map((task) => `${task.status}${task.steps.length}`).join(' ')}`;

  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [seen]);

  // Full auto: the edit is applied as soon as it is ready. One undo takes it back.
  const applyNext = useRef(false);
  useEffect(() => {
    if (lastStatus !== 'proposed' || !applyNext.current) return;
    applyNext.current = false;
    onApply();
  }, [lastStatus, onApply]);

  const [limitShown, setLimitShown] = useState<LicenceView | null>(null);
  const checkLimit = useCallback(async (): Promise<boolean> => {
    const view = await platform.licence?.get().catch(() => null);
    if (!view) return false;
    queryClient.setQueryData(LICENCE_QUERY, view);
    if (view.limit) setLimitShown(view);
    return view.limit !== null;
  }, [platform, queryClient]);
  // The limit can also be reached in the middle of a job.
  const asked = useRef(false);
  const failedTask = tasks.find((task) => task.status === 'failed')?.id;
  const trouble = lastReply && (lastStatus === 'failed' || lastReply.proposal?.fallbackReason) ? lastReply.id : failedTask;
  useEffect(() => {
    if (trouble && asked.current) void checkLimit();
  }, [trouble, checkLimit]);

  const speechFirst = useSpeechFirst();
  /** False keeps the words in the field, because nothing was sent. */
  const send = async (request: AssistantRequest): Promise<boolean> => {
    // These two work without AI, so a used-up plan does not stop them.
    const agentAnswers = overview?.setup.ready === true && mode.mode !== 'edit';
    if (wantsFirstCut(request.text) && starts.ready) {
      if (agentAnswers) return (await speechFirst.ask()) && starts.withAgent(request.text, mode.mode === 'auto');
      starts.open(request);
      return true;
    }
    if (wantsCaptions(request.text) && !agentAnswers) {
      starts.captions(request);
      return true;
    }
    if (await checkLimit()) return false;
    asked.current = true;
    if (!hasAgents || mode.mode === 'edit') {
      applyNext.current = mode.mode === 'auto';
      onSend(request);
      return true;
    }
    if (!(await speechFirst.ask())) return false;
    const { range } = request;
    return run((api) =>
      api.start({
        projectId,
        instruction: request.text,
        folderIds: overview.folders.map((folder) => folder.id),
        withoutAsking: mode.mode === 'auto',
        focus: range
          ? {
              playheadSeconds: range.playheadSeconds,
              selection:
                range.selectionStartSeconds !== undefined && range.selectionEndSeconds !== undefined
                  ? { start: range.selectionStartSeconds, end: range.selectionEndSeconds }
                  : null,
            }
          : null,
      }),
    );
  };
  const stop = () => {
    applyNext.current = false;
    if (working) onStop();
    for (const task of openTasks) void run((api) => api.control(task.id, 'cancel'));
  };
  const clear = () => {
    onClear();
    for (const task of tasks) if (!isOpenTask(task)) void run((api) => api.control(task.id, 'remove'));
  };
  const answer = (decision: 'once' | 'deny', edit: () => void) => {
    if (question) void run((api) => api.decide(question.id, decision));
    else edit();
  };

  // Edits and jobs are kept apart, but the user sees one conversation in the order it happened.
  const turns = [
    ...thread.flatMap((entry, i) =>
      entry.kind === 'reply'
        ? [
            {
              at: entry.startedAt,
              id: entry.id,
              node: (
                <Fragment key={entry.id}>
                  <Request entry={thread[i - 1]} />
                  <Reply entry={entry} revision={revision} onApply={onApply} onReject={onReject} onUndo={onUndo} />
                </Fragment>
              ),
            },
          ]
        : [],
    ),
    ...tasks.map((task) => ({
      at: Date.parse(task.createdAt) || 0,
      id: task.id,
      node: <AgentTurn key={task.id} task={task} approvals={mine.filter((approval) => approval.taskId === task.id)} run={run} />,
    })),
  ].sort((a, b) => a.at - b.at);

  return (
    <section className="ed-panel ed-assistant" aria-label="Assistant">
      <header className="ed-panel-head">
        <h2>Assistant</h2>
        {overview?.setup.scripted ? <Badge tone="warning">Test model, not AI</Badge> : null}
        <div className="ed-panel-actions">
          <IconButton icon="trash" size={14} label="Clear conversation" disabled={empty} onClick={clear} />
          <IconButton icon="close" size={14} label="Close assistant" onClick={onClose} />
        </div>
      </header>
      <div className="as-log" ref={log} role="log" aria-label="Conversation" aria-live="polite">
        {empty ? (
          <div className="as-empty">
            <p>Say or type what you want done.</p>
            {canFetch && overview.folders.length === 0 ? (
              <div className="as-folder" role="group" aria-label="Where do you keep your videos?">
                <strong>Where do you keep your videos?</strong>
                <span>Choose the folder once and the assistant can find and add videos for you. It sees only the folders you choose.</span>
                <Button variant="secondary" onClick={() => void run((api) => api.addFolder())}>
                  Choose folder
                </Button>
              </div>
            ) : canFetch && !hasClips && !starts.ready ? (
              <Button variant="secondary" onClick={() => void send(requestFor(FETCH_LATEST, selected, clock, fps, projectName))}>
                {FETCH_LATEST}
              </Button>
            ) : null}
            {starts.ready ? (
              <Button variant="secondary" onClick={() => starts.open(null)}>
                Make my first cut
              </Button>
            ) : null}
            {hasClips ? (
              <ul>
                {suggestions.map((text) => (
                  <li key={text}>
                    <button
                      type="button"
                      onClick={() => void send(requestFor(text, selected, clock, fps, projectName))}
                    >
                      {text}
                    </button>
                  </li>
                ))}
              </ul>
            ) : hasAgents || starts.ready ? null : (
              <p className="ed-hint">Add a clip to the timeline first, so there is something to edit.</p>
            )}
          </div>
        ) : (
          turns.map((turn) => turn.node)
        )}
        {elsewhere.map((approval) => (
          <ApprovalCard key={approval.id} approval={approval} run={run} about="From another project" />
        ))}
        {agents.error ? (
          <Notice
            tone="error"
            action={
              <Button variant="ghost" onClick={agents.clearError}>
                Dismiss
              </Button>
            }
          >
            {agents.error}
          </Notice>
        ) : null}
      </div>
      <Composer
        projectName={projectName}
        selected={selected}
        clock={clock}
        fps={fps}
        working={working || openTasks.length > 0}
        proposalOpen={lastStatus === 'proposed' || question !== undefined}
        canUndo={canUndo}
        choose={
          <MenuButton
            label={`How it works: ${MODES[mode.mode].label}`}
            className="as-mode"
            items={mode.modes.map((item) => ({
              label: MODES[item].label,
              hint: MODES[item].hint,
              checked: item === mode.mode,
              onSelect: () => mode.choose(item),
            }))}
          >
            {MODES[mode.mode].label}
            <Icon name="chevronDown" size={12} />
          </MenuButton>
        }
        folders={
          hasAgents && mode.mode !== 'edit'
            ? { chips: [...overview.folders.map((folder) => <FolderChip key={folder.id} folder={folder} learning={Boolean(overview.learning)} run={run} />), ...(overview.learning || overview.style?.length ? [<StyleChip key="style" style={overview.style ?? []} learning={overview.learning ?? null} run={run} />] : []), ...(overview.notes?.length ? [<NotesChip key="notes" notes={overview.notes} run={run} />] : [])], onAdd: () => void run((api) => api.addFolder()) }
            : null
        }
        onSend={send}
        onStop={stop}
        onApply={() => answer('once', onApply)}
        onReject={() => answer('deny', onReject)}
        onUndo={onUndo}
      />
      {director.note && !overview?.setup.scripted ? <p className="as-model">{director.note}</p> : null}
      {speechFirst.dialog}
      {mode.asking ? (
        <Modal
          title="Turn on Full auto?"
          onClose={() => mode.answer(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => mode.answer(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => mode.answer(true)}>
                Turn on
              </Button>
            </>
          }
        >
          {hasAgents ? (
            <>
              <p>The assistant edits, reads, imports and exports without asking. What is said in your clips and the text of files in your folders can be sent to the AI.</p>
              <p>It reaches only the folders you give it, and changes files only where you allow that. Replaced and deleted files go to the recycle bin. Undo takes back edits on the timeline.</p>
            </>
          ) : (
            <p>Each edit is applied at once, without showing it to you first. Undo takes it back.</p>
          )}
        </Modal>
      ) : null}
      {limitShown?.limit && platform.licence ? (
        <LimitDialog api={platform.licence} limit={limitShown.limit} credits={limitShown.credits} onClose={() => setLimitShown(null)} />
      ) : null}
    </section>
  );
}

function Request({ entry }: { entry: ThreadEntry | undefined }) {
  if (entry?.kind !== 'request') return null;
  return (
    <div className="as-request">
      <p>{entry.text}</p>
      {entry.context.length > 1 ? <span>{entry.context.slice(1).join(', ')}</span> : null}
    </div>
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

const SHOWN_LINES = 8;

export function Reply({
  entry,
  revision,
  onApply,
  onReject,
  onUndo,
}: {
  entry: ReplyEntry;
  revision: number;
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
        <span>Working on it</span>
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
            <p className="as-warning" title={proposal.fallbackReason}>
              <Icon name="warning" size={13} />
              <span>The AI did not answer, so built-in rules made these edits.</span>
            </p>
          ) : null}
          <div className="as-changes">
            <header>
              <strong>{`${proposal.lines.length} ${proposal.lines.length === 1 ? 'change' : 'changes'}`}</strong>
              {proposal.isMock ? <span>Built-in rules, not AI</span> : null}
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
        </>
      ) : null}
      {status === 'answered' ? (
        <p>{entry.answer}</p>
      ) : status === 'applied' ? (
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
  choose,
  folders,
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
  choose: ReactNode;
  folders: { chips: ReactNode[]; onAdd: () => void } | null;
  onSend: (request: AssistantRequest) => Promise<boolean>;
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

  const [sending, setSending] = useState(false);
  const send = async () => {
    const text = draft.trim();
    if (!text || working || sending) return;
    if (speech.isListening) speech.abort();
    setSending(true);
    const sent = await onSend(requestFor(text, useClip ? selected : null, clock, fps, projectName, usePlayhead));
    setSending(false);
    // Words typed while it was sending stay.
    if (sent) setDraft((current) => (current.trim() === text ? '' : current));
    else endTalk();
  };

  /** A spoken conversation: after each answer it listens again, until nobody speaks or the user ends it. */
  const [talking, setTalking] = useState(false);
  const autoSend = useAutoSend(() => void send());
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
    // While it works there is nothing to say, except the answer to a question.
    if (!talking || sending || (working && !proposalOpen) || !quiet) return;
    // A moment for the last answer to arrive, so that the microphone does not open and close again.
    const timer = setTimeout(
      () =>
        void listen(heardOnce.current).then((heard) =>
          heard ? (heardOnce.current = true) : setTalking(false),
        ),
      heardOnce.current ? 500 : 0,
    );
    return () => clearTimeout(timer);
  }, [talking, sending, working, proposalOpen, quiet, listen]);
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
        void send();
      }}
    >
      <div className="as-chips" role="group" aria-label="Context sent with the request">
        {folders?.chips}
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
        placeholder="What should be done?"
        rows={2}
        maxLength={2000}
        value={draft}
        onChange={(e) => write(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void send();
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
        {choose}
        {folders ? <IconButton icon="bin" label="Give it a folder" onClick={folders.onAdd} /> : null}
        <span className="ed-spacer" />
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
            disabled={!draft.trim() || sending}
          >
            <Icon name="arrowUp" size={16} />
          </button>
        )}
      </div>
    </form>
  );
}
