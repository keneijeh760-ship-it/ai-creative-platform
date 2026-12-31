import type { CompositionView } from '@acp/contracts';
import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, type KeyboardEvent, memo, type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cutsForPauses, cutsForWords, cutsToCheck, findPauses, findRepeats, isFiller, searchWords, type TimelineWord } from '../../../media-local/src/speech-edit';
import { type ShortIdea, suggestShorts } from '../../../media-local/src/speech-shorts';
import { Icon } from '../components/icons';
import { Button } from '../components/primitives';
import { describeError } from '../errors';
import type { LocalMediaAsset } from '../platform';
import { queryKeys } from '../queryKeys';
import { useSession } from '../session';
import { SpeechSetupDialog } from '../setup/SpeechSetupDialog';
import { framesPerSecond, shortDuration, timecode } from './composition';
import { IconButton } from './controls';
import type { PlaybackClock } from './playback';
import type { TranscriptTools } from './useTranscript';

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
const MAX_FOUND = 60;
const MAX_CHECKED = 4;

/** Paragraphs end with a sentence or a pause. Long ones are cut, so that a change draws only a little again. */
function paragraphsOf(words: readonly TimelineWord[]): { from: number; to: number }[] {
  const parts: { from: number; to: number }[] = [];
  words.forEach((word, i) => {
    const last = parts.at(-1);
    const before = words[i - 1];
    const goesOn = last && before && before.clipId === word.clipId && word.start - before.end < 1.2 && i - last.from < 60 && !(i - last.from >= 25 && /[.!?]["')]?$/.test(before.text));
    if (goesOn) last.to = i;
    else parts.push({ from: i, to: i });
  });
  return parts;
}

export function TranscriptPanel({
  projectId,
  composition,
  assets,
  clock,
  tools,
  onJump,
  onShowFile,
  onClose,
}: {
  projectId: string;
  composition: CompositionView;
  assets: LocalMediaAsset[];
  clock: PlaybackClock;
  tools: TranscriptTools;
  onJump: () => void;
  onShowFile: (assetId: string, seconds: number) => void;
  onClose: () => void;
}) {
  const fps = framesPerSecond(composition);
  const { words, cut } = tools;
  const [said, setSaid] = useState('');
  const jump = useCallback(
    (seconds: number) => {
      onJump();
      // The first whole frame inside the word, because the playhead rests on frames.
      clock.seek(Math.ceil(seconds * fps - 1e-3) / fps);
    },
    [clock, fps, onJump],
  );
  const remove = useCallback(
    async (chosen: ReadonlySet<string>) => {
      const spans = cutsForWords(words, chosen, fps);
      if (spans.length === 0) return setSaid('These words are said at the same time as others, so they cannot be cut out.');
      clock.pause();
      const check = cutsToCheck(spans, words);
      const places = check.slice(0, MAX_CHECKED).map((at) => timecode(at, fps)).join(', ');
      const warning = check.length === 0 ? '' : ` Listen at ${places}${check.length > MAX_CHECKED ? ` and ${check.length - MAX_CHECKED} more` : ''}: the words there were hard to hear, so the cut may not be exact.`;
      if (await cut(spans)) setSaid(`${plural(chosen.size, 'word')} cut out. Undo brings ${chosen.size === 1 ? 'it' : 'them'} back.${warning}`);
    },
    [clock, cut, fps, words],
  );
  const shorten = async (pauses: Parameters<typeof cutsForPauses>[0]) => {
    clock.pause();
    if (await cut(cutsForPauses(pauses, fps))) setSaid(`${plural(pauses.length, 'pause')} shortened. Undo brings ${pauses.length === 1 ? 'it' : 'them'} back.`);
  };

  return (
    <section className="ed-panel ed-inspector" aria-label="Transcript" tabIndex={-1}>
      <header className="ed-panel-head">
        <h2>Transcript</h2>
        <IconButton icon="close" label="Close transcript" onClick={onClose} />
      </header>
      <div className="ed-inspector-body">
        <Listen tools={tools} />
        {words.length > 0 || tools.heard.size > 0 ? <Search tools={tools} assets={assets} fps={fps} onJump={jump} onShowFile={onShowFile} /> : null}
        {words.length > 0 ? (
          <>
            <section className="ed-section">
              <header>
                <h4>{plural(words.length, 'word')}</h4>
              </header>
              <Words words={words} clock={clock} onJump={jump} onRemove={remove} />
            </section>
            <p className={said ? 'ed-hint' : 'sr-only'} role="status">
              {said}
            </p>
            <Tidy words={words} fps={fps} onJump={jump} onRemove={remove} onShorten={shorten} />
            <Shorts projectId={projectId} words={words} fps={fps} wide={composition.width > composition.height} onJump={jump} />
          </>
        ) : null}
      </div>
    </section>
  );
}

function Listen({ tools }: { tools: TranscriptTools }) {
  const { platform } = useSession();
  const [settingUp, setSettingUp] = useState(false);
  const status = useQuery({ queryKey: queryKeys.speechStatus, queryFn: () => platform.captions!.speech!.status(), staleTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: 'always' });
  const { job, busy, problem, unheard, words } = tools;
  const progress = Math.round(job?.progress ?? 0);
  const done = () => {
    setSettingUp(false);
    void status.refetch();
  };
  return (
    <>
      {settingUp ? <SpeechSetupDialog onClose={done} onReady={done} /> : null}
      {busy ? (
        <section className="ed-section">
          <div className="ex-progress">
            <div role="progressbar" aria-label="Writing down speech" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} style={{ '--progress': progress / 100 } as CSSProperties} />
            <span className="cp-file">{job?.fileName ? `Listening to ${job.fileName}` : 'Starting'}</span>
            <span className="ed-timecode">{progress}%</span>
          </div>
          <div className="cp-actions">
            <Button variant="secondary" disabled={!job} onClick={tools.cancel}>
              Cancel
            </Button>
          </div>
        </section>
      ) : unheard.timeline.length > 0 ? (
        <section className="ed-section">
          {status.data?.ready === false ? (
            <>
              <p className="ed-hint">Speech recognition is not set up on this computer, so words cannot be written down yet.</p>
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
              <p className="ed-hint">{words.length > 0 ? 'Some clips have no words yet.' : 'See what is said as text. Delete words, and that part of the video goes too.'}</p>
              <div className="cp-actions">
                <Button variant="primary" disabled={!status.data} onClick={() => void tools.listen(unheard.timeline)}>
                  Write down what is said
                </Button>
              </div>
              <p className="ed-hint">Works on this computer, in English.</p>
            </>
          )}
        </section>
      ) : tools.ready && words.length === 0 ? (
        <p className="ed-hint">{tools.heard.size > 0 ? 'No speech was found on the timeline.' : 'Put a video with speech on the timeline first.'}</p>
      ) : null}
      {problem && !busy ? (
        <p className="ed-field-problem" role="alert">
          {problem}
        </p>
      ) : null}
    </>
  );
}

/** The words as running text. One stop for the keyboard: arrows move, Shift selects, Delete cuts. */
function Words({ words, clock, onJump, onRemove }: { words: TimelineWord[]; clock: PlaybackClock; onJump: (seconds: number) => void; onRemove: (chosen: ReadonlySet<string>) => Promise<void> }) {
  const box = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState<{ from: number; to: number } | null>(null);
  const [saidNow, setSaidNow] = useState(-1);
  const dragging = useRef(false);
  const paragraphs = useMemo(() => paragraphsOf(words), [words]);
  // Other words mean that the numbers no longer fit.
  useEffect(() => setRange(null), [words]);
  useEffect(() => {
    const update = () => {
      const time = clock.getTime();
      // The words are in order, and there can be thousands of them.
      let [low, high] = [0, words.length];
      while (low < high) {
        const middle = (low + high) >> 1;
        if (words[middle]!.start <= time + 1e-6) low = middle + 1;
        else high = middle;
      }
      setSaidNow(low > 0 && time < words[low - 1]!.end ? low - 1 : -1);
    };
    update();
    return clock.subscribeTime(update);
  }, [clock, words]);
  useEffect(() => {
    const stop = () => {
      dragging.current = false;
    };
    window.addEventListener('pointerup', stop);
    return () => window.removeEventListener('pointerup', stop);
  }, []);

  const [first, last] = range ? [Math.min(range.from, range.to), Math.max(range.from, range.to)] : [-1, -2];
  const count = last - first + 1;
  const wordAt = (e: PointerEvent) => {
    const at = (e.target as Element).closest<HTMLElement>('[data-word]')?.dataset.word;
    return at === undefined ? null : Number(at);
  };
  const removeChosen = () => {
    if (count > 0) void onRemove(new Set(words.slice(first, last + 1).map((word) => word.key)));
    box.current?.focus();
  };
  const move = (to: number, extend: boolean) => {
    const next = Math.max(0, Math.min(words.length - 1, to));
    setRange((now) => ({ from: extend && now ? now.from : next, to: next }));
    if (!extend) onJump(words[next]!.start);
    box.current?.querySelector(`[data-word="${next}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const onKey = (e: KeyboardEvent) => {
    const at = range?.to ?? Math.max(0, saidNow);
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 8, ArrowUp: -8 }[e.key];
    if (step) move(range ? at + step : at, e.shiftKey);
    else if (e.key === 'Home') move(0, e.shiftKey);
    else if (e.key === 'End') move(words.length - 1, e.shiftKey);
    else if (e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey)) setRange({ from: 0, to: words.length - 1 });
    else if ((e.key === 'Delete' || e.key === 'Backspace') && count > 0) removeChosen();
    else if (e.key === 'Enter' && count > 0) onJump(words[first]!.start);
    else if (e.key === 'Escape' && range) setRange(null);
    else return;
    e.preventDefault();
  };

  return (
    <>
      <div
        ref={box}
        className="tr-text"
        role="listbox"
        aria-label="Words"
        aria-multiselectable
        aria-describedby="tr-help"
        aria-activedescendant={range ? `tr-word-${range.to}` : undefined}
        tabIndex={0}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          const at = wordAt(e);
          if (at === null || e.button !== 0) return;
          dragging.current = true;
          if (e.shiftKey && range) setRange({ from: range.from, to: at });
          else {
            setRange({ from: at, to: at });
            onJump(words[at]!.start);
          }
        }}
        onPointerMove={(e) => {
          const at = dragging.current ? wordAt(e) : null;
          if (at !== null && range && at !== range.to) setRange({ from: range.from, to: at });
        }}
      >
        {paragraphs.map(({ from, to }) => (
          <Paragraph
            key={words[from]!.key}
            words={words}
            from={from}
            to={to}
            first={first <= to && last >= from ? Math.max(first, from) : -1}
            last={first <= to && last >= from ? Math.min(last, to) : -2}
            said={saidNow >= from && saidNow <= to ? saidNow : -1}
          />
        ))}
      </div>
      <p id="tr-help" className="ed-hint">
        Click a word to go there. Drag over words to select them.
      </p>
      <div className="cp-actions">
        <Button variant="secondary" disabled={count < 1} onClick={removeChosen}>
          {count > 0 ? `Cut out ${plural(count, 'word')}` : 'Cut out words'}
        </Button>
      </div>
    </>
  );
}

const Paragraph = memo(function Paragraph({ words, from, to, first, last, said }: { words: TimelineWord[]; from: number; to: number; first: number; last: number; said: number }) {
  return (
    <p role="presentation">
      {words.slice(from, to + 1).map((word, k) => {
        const i = from + k;
        return (
          <span key={word.key} role="presentation">
            <span id={`tr-word-${i}`} role="option" aria-selected={i >= first && i <= last} className={i === said ? 'is-said' : undefined} data-word={i}>
              {word.text}
            </span>{' '}
          </span>
        );
      })}
    </p>
  );
});

function Search({ tools, assets, fps, onJump, onShowFile }: { tools: TranscriptTools; assets: LocalMediaAsset[]; fps: number; onJump: (seconds: number) => void; onShowFile: (assetId: string, seconds: number) => void }) {
  const { words, heard, unheard } = tools;
  const [query, setQuery] = useState('');
  const found = useMemo(() => {
    if (query.trim().length < 2) return [];
    const around = (list: readonly { text: string }[], from: number, to: number) =>
      `${from > 4 ? '... ' : ''}${list.slice(Math.max(0, from - 4), to + 6).map((word) => word.text).join(' ')}${to + 6 < list.length ? ' ...' : ''}`;
    const onTimeline = searchWords(words, query).map(({ from, to }) => ({ key: words[from]!.key, text: around(words, from, to), place: `On the timeline, ${timecode(words[from]!.start, fps)}`, go: () => onJump(words[from]!.start) }));
    const used = new Set(words.map((word) => `${word.assetId}:${word.index}`));
    const elsewhere = [...heard].flatMap(([assetId, list]) => {
      const file = assets.find((asset) => asset.id === assetId);
      return file
        ? searchWords(list, query)
            .filter(({ from }) => !used.has(`${assetId}:${from}`))
            .map(({ from, to }) => ({ key: `${assetId}:${from}`, text: around(list, from, to), place: `${file.fileName}, ${shortDuration(list[from]!.startSeconds)}`, go: () => onShowFile(assetId, list[from]!.startSeconds) }))
        : [];
    });
    return [...onTimeline, ...elsewhere];
  }, [assets, fps, heard, onJump, onShowFile, query, words]);
  return (
    <section className="ed-section">
      <label className="ed-search">
        <Icon name="search" size={14} />
        <input type="search" name="speech-search" autoComplete="off" aria-label="Find what was said" placeholder="Find what was said" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {query.trim().length >= 2 ? (
        <>
          <p className="ed-hint" role="status">
            {found.length === 0 ? 'Nobody says that in the files that were listened to.' : `${plural(found.length, 'place')} found${found.length > MAX_FOUND ? `, the first ${MAX_FOUND} are shown` : ''}.`}
          </p>
          <ul className="tr-found" aria-label="Places where it is said">
            {found.slice(0, MAX_FOUND).map(({ key, text, place, go }) => (
              <li key={key}>
                <button type="button" onClick={go}>
                  {text}
                  <small>{place}</small>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {unheard.others.length > 0 && !tools.busy ? (
        <div className="tr-tidy">
          <span className="ed-hint">{plural(unheard.others.length, 'more file')} in Media can be searched too.</span>
          <Button variant="secondary" onClick={() => void tools.listen(unheard.others)}>
            Listen to {unheard.others.length === 1 ? 'it' : 'them'}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

const PAUSES = [0.5, 0.8, 1.5, 3] as const;

function Tidy({ words, fps, onJump, onRemove, onShorten }: { words: TimelineWord[]; fps: number; onJump: (seconds: number) => void; onRemove: (chosen: ReadonlySet<string>) => Promise<void>; onShorten: (pauses: ReturnType<typeof findPauses>) => Promise<void> }) {
  const [longest, setLongest] = useState<number>(0.8);
  const pauses = useMemo(() => findPauses(words, longest), [longest, words]);
  const fillers = useMemo(() => words.filter((word) => isFiller(word.text)).map((word) => [word.key]), [words]);
  const repeats = useMemo(() => findRepeats(words), [words]);
  const same = { words, fps, onJump, onRemove };
  return (
    <section className="ed-section" aria-label="Clean up">
      <header>
        <h4>Clean up</h4>
      </header>
      <div className="tr-tidy">
        <label>
          Pauses longer than{' '}
          <select className="ed-select" value={longest} onChange={(e) => setLongest(Number(e.target.value))}>
            {PAUSES.map((seconds) => (
              <option key={seconds} value={seconds}>
                {seconds} s
              </option>
            ))}
          </select>
        </label>
        <Button variant="secondary" disabled={pauses.length === 0} onClick={() => void onShorten(pauses)}>
          {pauses.length === 0 ? 'None found' : `Shorten ${plural(pauses.length, 'pause')}`}
        </Button>
      </div>
      <Unwanted label="Um, uh and the like" found={fillers} {...same} />
      <Unwanted label="Words said twice in a row" found={repeats} {...same} />
      <p className="ed-hint">Some are missed or heard wrong. Listen before you share the video.</p>
    </section>
  );
}

/** Words that can go, each with a tick, because some of them are meant. */
function Unwanted({ label, found, words, fps, onJump, onRemove }: { label: string; found: string[][]; words: TimelineWord[]; fps: number; onJump: (seconds: number) => void; onRemove: (chosen: ReadonlySet<string>) => Promise<void> }) {
  /** The ones the user wants to keep. */
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const places = useMemo(() => new Map(words.map((word, i) => [word.key, i])), [words]);
  const chosen = found.filter((keys) => !kept.has(keys[0]!));
  return (
    <>
      <div className="tr-tidy">
        <span>{label}</span>
        <Button variant="secondary" aria-label={`Cut out: ${label}`} disabled={chosen.length === 0} onClick={() => void onRemove(new Set(chosen.flat()))}>
          {found.length === 0 ? 'None found' : `Cut out ${chosen.length}`}
        </Button>
      </div>
      {found.length > 0 ? (
        <ul className="tr-found" aria-label={label}>
          {found.map((keys) => {
            const key = keys[0]!;
            const at = places.get(key)!;
            const text = words.slice(at, at + keys.length).map((word) => word.text).join(' ');
            // A lone "um" says little without the words next to it.
            const next = words[at + keys.length];
            return (
              <li key={key} className="tr-tidy">
                <label className="ed-check">
                  <input
                    type="checkbox"
                    checked={!kept.has(key)}
                    onChange={(e) => {
                      const now = new Set(kept);
                      if (e.target.checked) now.delete(key);
                      else now.add(key);
                      setKept(now);
                    }}
                  />
                  <span>
                    <b>{text}</b> {next?.text}
                  </span>
                </label>
                <IconButton icon="play" size={14} label={`Go to "${text}" at ${timecode(words[at]!.start, fps)}`} tip="Go there" onClick={() => onJump(words[at]!.start)} />
              </li>
            );
          })}
        </ul>
      ) : null}
    </>
  );
}

function Shorts({ projectId, words, fps, wide, onJump }: { projectId: string; words: TimelineWord[]; fps: number; wide: boolean; onJump: (seconds: number) => void }) {
  const speech = useSession().platform.captions!.speech!;
  const [ideas, setIdeas] = useState<ShortIdea[] | null>(null);
  const [left, setLeft] = useState<ReadonlySet<number>>(new Set());
  const [tall, setTall] = useState(true);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const [failed, setFailed] = useState<string | null>(null);
  // An edit moves the words, so older ideas no longer fit.
  useEffect(() => setIdeas(null), [words]);
  const chosen = (ideas ?? []).filter((_, i) => !left.has(i));
  const make = async () => {
    setBusy(true);
    setFailed(null);
    try {
      const made = await speech.makeShorts(projectId, { parts: chosen.map(({ name, start, end }) => ({ name, start, end })), tall: wide && tall });
      setIdeas(null);
      setSaid(`${plural(made.length, 'new project')} made. Find ${made.length === 1 ? 'it' : 'them'} in Local projects. This one is unchanged.`);
    } catch (error) {
      setFailed(describeError(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="ed-section" aria-label="Short videos">
      <header>
        <h4>Short videos</h4>
      </header>
      <p className="ed-hint">Finds parts of 15 to 60 seconds that can stand alone, by sentences and pauses. Read them before you choose.</p>
      <div className="cp-actions">
        <Button
          variant="secondary"
          onClick={() => {
            const found = suggestShorts(words);
            setIdeas(found);
            setLeft(new Set());
            setFailed(null);
            setSaid(found.length === 0 ? 'No such part was found. The talk may be too short.' : `${plural(found.length, 'part')} found.`);
          }}
        >
          Find parts
        </Button>
      </div>
      <p className={said ? 'ed-hint' : 'sr-only'} role="status">
        {said}
      </p>
      {ideas && ideas.length > 0 ? (
        <>
          <ol className="tr-parts" aria-label="Parts found">
            {ideas.map((idea, i) => (
              <li key={idea.start}>
                <div className="cp-head">
                  <label className="ed-check">
                    <input
                      type="checkbox"
                      checked={!left.has(i)}
                      onChange={(e) => {
                        const next = new Set(left);
                        if (e.target.checked) next.delete(i);
                        else next.add(i);
                        setLeft(next);
                      }}
                    />
                    <span className="ed-timecode">
                      {timecode(idea.start, fps)} to {timecode(idea.end, fps)}
                    </span>
                    , {Math.round(idea.end - idea.start)} s
                  </label>
                  <IconButton icon="play" size={14} label={`Go to part ${i + 1}`} tip="Go there" onClick={() => onJump(idea.start)} />
                </div>
                <p>{idea.text}</p>
              </li>
            ))}
          </ol>
          {wide ? (
            <label className="ed-check">
              <input type="checkbox" checked={tall} onChange={(e) => setTall(e.target.checked)} />
              Make them vertical (9:16)
            </label>
          ) : null}
          <div className="cp-actions">
            <Button variant="primary" disabled={busy || chosen.length === 0} onClick={() => void make()}>
              {busy ? 'Making projects' : `Make ${plural(chosen.length, 'project')}`}
            </Button>
          </div>
        </>
      ) : null}
      {failed ? (
        <p className="ed-field-problem" role="alert">
          {failed}
        </p>
      ) : null}
    </section>
  );
}
