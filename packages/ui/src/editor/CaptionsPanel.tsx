import type { CaptionPreset, CompositionView, TextStyle } from '@acp/contracts';
import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { describeError } from '../errors';
import { Button } from '../components/primitives';
import { queryKeys } from '../queryKeys';
import { useSession } from '../session';
import { SpeechSetupDialog } from '../setup/SpeechSetupDialog';
import {
  CAPTION_STYLES,
  joinCues,
  listCaptions,
  MAX_CAPTION_CHARACTERS,
  moveCueEdge,
  removeCue,
  setCueMarks,
  setCueText,
  splitCue,
  type TimelineCaption,
  toSrt,
} from './captions';
import { framesPerSecond, timecode } from './composition';
import { IconButton } from './controls';
import { TimeField } from './Inspector';
import type { LiveValue, PlaybackClock } from './playback';
import type { LiveEffects } from './ProgramMonitor';
import { CAPTION_LOOKS } from './textPresets';
import { ColorField, TextStyleFields } from './TextStyleFields';
import type { CaptionTools } from './useCaptions';
import { colorKeyWords, keyColorOf, recolorWords } from './wordMarks';
import { WordStyler } from './WordStyler';

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

export function CaptionsPanel({
  projectId,
  composition,
  targetClipId,
  hasVideo,
  clock,
  tools,
  live,
  onJump,
  onClose,
}: {
  projectId: string;
  composition: CompositionView;
  /** The clip that "Selected clip" means, or null when the selection has no picture. */
  targetClipId: string | null;
  hasVideo: boolean;
  clock: PlaybackClock;
  tools: CaptionTools;
  live: LiveValue<LiveEffects>;
  onJump: () => void;
  onClose: () => void;
}) {
  const { platform } = useSession();
  const captionsApi = platform.captions!;
  const fps = framesPerSecond(composition);
  const captions = useMemo(() => listCaptions(composition), [composition]);
  const first = composition.tracks.flatMap((track) => track.clips).find((clip) => clip.effects?.captions)?.effects?.captions;
  const stored = first?.preset;
  const [picked, setPicked] = useState<CaptionPreset>('hormozi_pop');
  const style = stored ?? picked;
  const [draft, setDraft] = useState<TextStyle | null>(null);
  const latest = useRef<TextStyle | null>(null);
  useEffect(() => () => live.set(null), [live]);
  const { setStyle } = tools;
  const preview = (next: TextStyle) => {
    latest.current = next;
    setDraft(next);
    live.set({ captionStyle: next });
  };
  const keep = async (next: TextStyle | null = latest.current) => {
    if (!next && latest.current) return;
    await setStyle({ style: next && Object.keys(next).length > 0 ? next : null });
    if (latest.current !== null && latest.current !== next) return;
    latest.current = null;
    setDraft(null);
    live.set(null);
  };
  const [said, setSaid] = useState('');
  const [failed, setFailed] = useState<string | null>(null);
  const styleId = useId();
  const list = useRef<HTMLOListElement>(null);
  const panel = useRef<HTMLElement>(null);

  const [current, setCurrent] = useState(-1);
  useEffect(() => {
    const update = () => {
      const time = clock.getTime();
      setCurrent(captions.findIndex((caption) => time >= caption.start - 1e-6 && time < caption.end - 1e-6));
    };
    update();
    return clock.subscribeTime(update);
  }, [captions, clock]);

  /** Buttons disappear with the caption they belong to, so the keyboard is taken to the text that is left. */
  const [focus, setFocus] = useState<{ position: number } | null>(null);
  useEffect(() => {
    if (!focus) return;
    const fields = list.current?.querySelectorAll('textarea');
    const field = fields?.[Math.min(focus.position, fields.length - 1)];
    (field ?? panel.current)?.focus();
  }, [focus]);

  const { edit } = tools;
  const act = useCallback(
    async (caption: TimelineCaption, position: number, action: 'split' | 'join' | 'delete', cursor: number | null) => {
      const changed = await edit(caption.clipId, (cues) =>
        action === 'split' ? splitCue(cues, caption.index, cursor) : action === 'join' ? joinCues(cues, caption.index) : removeCue(cues, caption.index),
      );
      if (!changed) {
        if (action === 'split') setSaid('This caption is too short to split.');
        return;
      }
      setSaid({ split: 'Caption split in two.', join: 'Captions joined.', delete: 'Caption deleted.' }[action]);
      setFocus({ position: action === 'split' ? position + 1 : position });
    },
    [edit],
  );
  const jump = useCallback(
    (caption: TimelineCaption) => {
      onJump();
      // The first whole frame inside the caption, because the playhead rests on frames.
      clock.seek(Math.ceil(caption.start * fps - 1e-3) / fps);
    },
    [clock, fps, onJump],
  );

  const picker = useRef<HTMLInputElement>(null);
  const open = async (file: File) => {
    setFailed(null);
    const placed = file.size > 5_000_000 ? 0 : await tools.importSrt(await file.text(), style);
    if (placed > 0) setSaid(`${plural(placed, 'caption')} added.`);
    else setFailed('No captions in that file fall on your clips. It needs times like 00:00:01,000 --> 00:00:03,000.');
  };

  const save = async () => {
    setFailed(null);
    try {
      const { saved } = await captionsApi.saveSrt(projectId, toSrt(listCaptions(composition, 'shown')));
      if (saved) setSaid('Caption file saved.');
    } catch (error) {
      setFailed(describeError(error));
    }
  };

  return (
    <section ref={panel} className="ed-panel ed-inspector ed-captions" aria-label="Captions" tabIndex={-1}>
      <header className="ed-panel-head">
        <h2>Captions</h2>
        <IconButton icon="close" label="Close captions" onClick={onClose} />
      </header>
      <div className="ed-inspector-body">
        <div className="ed-row">
          <label htmlFor={styleId}>Style</label>
          <select
            id={styleId}
            className="ed-select"
            value={style}
            onChange={(e) => {
              const next = e.target.value as CaptionPreset;
              setPicked(next);
              void setStyle({ preset: next });
            }}
          >
            {CAPTION_STYLES.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {first ? (
          <section className="ed-section" aria-label="Caption look">
            <header>
              <h4>Look</h4>
            </header>
            <div className="ed-chips" role="group" aria-label="Ready looks">
              {CAPTION_LOOKS.map((look) => (
                <button
                  key={look.id}
                  type="button"
                  aria-pressed={JSON.stringify(first.style ?? {}) === JSON.stringify(look.style ?? {})}
                  onClick={() => {
                    latest.current = null;
                    void keep(look.style ?? null);
                  }}
                >
                  {look.label}
                </button>
              ))}
            </div>
            <details className="ed-more">
              <summary>Font, colors and animation</summary>
              <TextStyleFields style={draft ?? first.style ?? {}} preset={style} timed onPreview={preview} onCommit={() => void keep()} />
            </details>
            <KeyWords captions={captions} tools={tools} />
          </section>
        ) : null}
        {captionsApi.speech ? (
          <FromSpeech tools={tools} preset={style} targetClipId={targetClipId} hasVideo={hasVideo} hasCaptions={captions.length > 0} />
        ) : null}
        <section className="ed-section">
          <header>
            <h4>{captions.length > 0 ? plural(captions.length, 'caption') : 'No captions yet'}</h4>
          </header>
          <div className="cp-actions">
            <Button variant="secondary" disabled={!hasVideo} onClick={() => picker.current?.click()}>
              Open SRT file
            </Button>
            <input
              ref={picker}
              type="file"
              accept=".srt,.vtt"
              hidden
              aria-label="Caption file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void open(file);
              }}
            />
            <Button variant="secondary" disabled={captions.length === 0} onClick={() => void save()}>
              Save SRT file
            </Button>
          </div>
          {failed ? (
            <p className="ed-field-problem" role="alert">
              {failed}
            </p>
          ) : null}
          <p className={said ? 'ed-hint' : 'sr-only'} role="status">
            {said}
          </p>
          {captions.length > 0 ? (
            <ol ref={list} className="cp-list" aria-label="Caption list">
              {captions.map((caption, position) => (
                <CaptionRow
                  key={`${caption.clipId}:${caption.index}`}
                  caption={caption}
                  position={position}
                  current={position === current}
                  fps={fps}
                  color={first?.style?.color ?? '#ffffff'}
                  edit={edit}
                  onAct={act}
                  onJump={jump}
                />
              ))}
            </ol>
          ) : captionsApi.speech ? null : (
            <p className="ed-hint">Captions are made from speech in the Windows app. Here you can open an SRT file, or correct the captions a project already has.</p>
          )}
        </section>
      </div>
    </section>
  );
}

/** One accent color for the words that carry a caption. Single words are changed below, at their caption. */
function KeyWords({ captions, tools }: { captions: TimelineCaption[]; tools: CaptionTools }) {
  const now = useMemo(() => keyColorOf(captions), [captions]);
  const [picking, setPicking] = useState<string | null>(null);
  const picked = useRef<string | null>(null);
  const [accent, setAccent] = useState('#5cf08a');
  const [said, setSaid] = useState('');
  const color = picking ?? now ?? accent;
  return (
    <div role="group" aria-label="Key words">
      <ColorField
        label="Color of key words"
        value={color}
        onPreview={(next) => setPicking((picked.current = next))}
        onCommit={() => {
          const next = picked.current;
          picked.current = null;
          setPicking(null);
          if (!next) return;
          setAccent(next);
          if (now) void tools.editAll((cues) => recolorWords(cues, now, next));
        }}
      />
      <div className="cp-actions">
        <Button
          variant="secondary"
          onClick={() =>
            void tools
              .editAll((cues) => colorKeyWords(cues, color))
              .then((changed) => setSaid(changed ? 'Key words are colored. To change one, use "Style words" at its caption.' : 'No more key words were found.'))
          }
        >
          Color key words
        </Button>
        {now ? (
          <Button variant="secondary" onClick={() => void tools.editAll((cues) => recolorWords(cues, now, null)).then((changed) => setSaid(changed ? 'These words are plain again.' : ''))}>
            Take color away
          </Button>
        ) : null}
      </div>
      <p className="ed-hint" role="status">
        {said || 'Finds numbers, prices, names and strong words.'}
      </p>
    </div>
  );
}

function FromSpeech({
  tools,
  preset,
  targetClipId,
  hasVideo,
  hasCaptions,
}: {
  tools: CaptionTools;
  preset: CaptionPreset;
  targetClipId: string | null;
  hasVideo: boolean;
  hasCaptions: boolean;
}) {
  const { platform } = useSession();
  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [settingUp, setSettingUp] = useState(false);
  // Asked again whenever the panel opens or the window comes back, because the speech files can arrive in between.
  const status = useQuery({
    queryKey: queryKeys.speechStatus,
    queryFn: () => platform.captions!.speech!.status(),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });
  const { job } = tools;
  const running = tools.starting || job?.status === 'RUNNING';
  const chosen = scope === 'selected' && targetClipId ? 'selected' : 'all';
  const progress = Math.round(job?.progress ?? 0);
  const problem = tools.problem ?? job?.error ?? (status.error ? describeError(status.error) : null);

  return (
    <section className="ed-section">
      <header>
        <h4>Make from speech</h4>
      </header>
      {settingUp ? (
        <SpeechSetupDialog
          onClose={() => {
            setSettingUp(false);
            void status.refetch();
          }}
          onReady={() => {
            setSettingUp(false);
            void status.refetch();
          }}
        />
      ) : null}
      {status.data?.ready === false ? (
        <>
          <p className="ed-hint" role="status">
            Speech recognition is not set up on this computer, so captions cannot be made from speech yet.
            {hasCaptions ? ' You can still correct the captions below.' : ''}
          </p>
          {platform.speech ? (
            <div className="cp-actions">
              <Button variant="primary" onClick={() => setSettingUp(true)}>
                Set up speech recognition
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <fieldset className="ed-fieldset cp-scope" disabled={running}>
            <legend className="sr-only">Clips to listen to</legend>
            {(['all', 'selected'] as const).map((value) => (
              <label key={value} className="ed-check">
                <input
                  type="radio"
                  name="caption-scope"
                  checked={chosen === value}
                  disabled={value === 'selected' && !targetClipId}
                  onChange={() => setScope(value)}
                />
                {value === 'all' ? 'All clips' : 'Selected clip'}
              </label>
            ))}
          </fieldset>
          {running ? (
            <div className="ex-progress">
              <div
                role="progressbar"
                aria-label="Making captions"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
                style={{ '--progress': progress / 100 } as CSSProperties}
              />
              <span className="cp-file">{job?.fileName ? `Listening to ${job.fileName}` : 'Starting'}</span>
              <span className="ed-timecode">{progress}%</span>
            </div>
          ) : null}
          <div className="cp-actions">
            {running ? (
              <Button variant="secondary" disabled={!job} onClick={tools.cancel}>
                Cancel
              </Button>
            ) : (
              <Button
                variant="primary"
                disabled={!hasVideo || !status.data}
                onClick={() => void tools.make({ clipIds: chosen === 'selected' ? [targetClipId!] : null, preset })}
              >
                Make captions
              </Button>
            )}
          </div>
          <p className="ed-hint">
            {hasVideo
              ? `Works on this computer, in English. ${hasCaptions ? 'New captions replace the ones on the same clip.' : ''}`
              : 'Put a video on the timeline first.'}
          </p>
        </>
      )}
      <p className="ed-hint" role="status">
        {running || !job
          ? ''
          : job.status === 'CANCELLED'
            ? 'Cancelled. Nothing was changed.'
            : job.status === 'SUCCEEDED'
              ? job.captions > 0
                ? `Added ${plural(job.captions, 'caption')} to ${plural(job.clips, 'clip')}. Check the words before you share the video.`
                : 'No speech was found, so nothing was changed.'
              : ''}
      </p>
      {problem && !running ? (
        <p className="ed-field-problem" role="alert">
          {problem}
        </p>
      ) : null}
    </section>
  );
}

const CaptionRow = memo(function CaptionRow({
  caption,
  position,
  current,
  fps,
  color,
  edit,
  onAct,
  onJump,
}: {
  caption: TimelineCaption;
  position: number;
  current: boolean;
  fps: number;
  /** Of the words that have no color of their own. */
  color: string;
  edit: CaptionTools['edit'];
  onAct: (caption: TimelineCaption, position: number, action: 'split' | 'join' | 'delete', cursor: number | null) => Promise<void>;
  onJump: (caption: TimelineCaption) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [styling, setStyling] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  /** The cursor when the text was last left. A caption nobody has clicked in is split in the middle. */
  const cursor = useRef<number | null>(null);
  const name = `caption ${position + 1}`;
  const problemId = useId();
  const { clipId, index, locked } = caption;

  const accept = async () => {
    if (draft === null) return;
    if (!draft.trim()) {
      setProblem('A caption needs text. Delete it if you do not want it.');
      setDraft(null);
      return;
    }
    setProblem(null);
    await edit(clipId, (cues) => setCueText(cues, index, draft));
    // Typing may have gone on while this was saved.
    setDraft((now) => (now === draft ? null : now));
  };
  const act = (action: 'split' | 'join' | 'delete') => {
    const at = cursor.current;
    cursor.current = null;
    setProblem(null);
    void onAct(caption, position, action, at);
  };
  const setEdge = async (edge: 'start' | 'end', seconds: number): Promise<void> => {
    let refused: string | null = null;
    await edit(clipId, (cues, length) => {
      const cue = cues[index];
      if (!cue) return null;
      const next = moveCueEdge(cues, index, edge, seconds - (caption.start - cue.startSeconds), length);
      if (typeof next !== 'string') return next;
      refused = next;
      return null;
    });
    setProblem(refused);
  };

  return (
    <li className={`cp-item${current ? ' is-current' : ''}`} aria-current={current || undefined}>
      <div className="cp-head">
        <button type="button" className="cp-jump ed-timecode" aria-label={`Go to ${name}, ${timecode(caption.start, fps)}`} data-tip="Go to this caption" onClick={() => onJump(caption)}>
          {position + 1}
        </button>
        <span>
          <IconButton icon="text" size={14} label={`Style words of ${name}`} tip="Color, font and size of single words" pressed={styling} disabled={locked} onClick={() => setStyling((now) => !now)} />
          <IconButton icon="split" size={14} label={`Split ${name}`} tip="Split at the text cursor" disabled={locked || !/\S\s+\S/.test(draft ?? caption.text)} onClick={() => act('split')} />
          <IconButton icon="link" size={14} label={`Join ${name} with the next`} tip="Join with the next caption" disabled={locked || !caption.joinsNext} onClick={() => act('join')} />
          <IconButton icon="trash" size={14} label={`Delete ${name}`} tip="Delete" disabled={locked} onClick={() => act('delete')} />
        </span>
      </div>
      <textarea
        ref={field}
        className="cp-text"
        rows={2}
        maxLength={MAX_CAPTION_CHARACTERS}
        aria-label={`Text of ${name}`}
        aria-invalid={problem !== null}
        aria-describedby={problem ? problemId : undefined}
        readOnly={locked}
        value={draft ?? caption.text}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => {
          cursor.current = e.target.selectionStart;
          void accept();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (e.ctrlKey || e.metaKey) {
              if (locked) return;
              cursor.current = e.currentTarget.selectionStart;
              void accept();
              act('split');
            } else void accept();
          } else if (e.key === 'Escape') {
            setDraft(null);
            setProblem(null);
          }
        }}
      />
      {styling && !locked ? (
        <WordStyler text={caption.text} marks={caption.marks} color={color} onChange={(marks) => void edit(clipId, (cues) => setCueMarks(cues, index, marks))} />
      ) : null}
      <fieldset className="ed-fieldset cp-times" disabled={locked}>
        <legend className="sr-only">Times of {name}</legend>
        {(['start', 'end'] as const).map((edge) => (
          <TimeField
            key={edge}
            label={edge === 'start' ? 'Start' : 'End'}
            value={caption[edge]}
            fps={fps}
            onCommit={(seconds) => {
              void setEdge(edge, seconds);
              return null;
            }}
          />
        ))}
      </fieldset>
      {problem ? (
        <p className="ed-field-problem" id={problemId} role="alert">
          {problem}
        </p>
      ) : null}
    </li>
  );
});
