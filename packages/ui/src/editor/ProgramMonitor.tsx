import type { ClipEffects, CompositionView } from '@acp/contracts';
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { loadCaptionFonts } from '../captionFonts';
import { Icon } from '../components/icons';
import { captionLayout, type CaptionStyle, wrapCaption } from '../../../media-local/src/frame-layout';
import { connectGain, disconnectGain, setElementGain, wakeAudio } from './audioOutput';
import {
  colorMatrix,
  covers,
  entryGain,
  framesPerSecond,
  isNeutralColor,
  type PlaybackPlan,
  type PlanEntry,
  timecode,
  transformStyle,
  visibleEntry,
} from './composition';
import { IconButton, LiveText, MenuButton } from './controls';
import { correctDrift, type LiveValue, type PlaybackClock, useTransport } from './playback';

export type LiveEffects = { clipId: string; effects: ClipEffects | null } | null;

/** Clips this close to the playhead are loaded and parked on their first frame, so cuts do not flash black. */
const PREROLL_SECONDS = 2.5;
const STALL_LIMIT_MS = 4000;

type Problem = { kind: 'offline' | 'failed'; assetId: string; fileName: string } | null;

function near(entry: PlanEntry, seconds: number): boolean {
  return seconds >= entry.start - PREROLL_SECONDS && seconds < entry.end + 0.1;
}

/** A video that has not decoded its first frame would show its backdrop, which a colour change turns grey. */
function hasPicture(node: HTMLElement): boolean {
  if (node instanceof HTMLVideoElement && node.readyState >= 2) node.dataset.shown = 'true';
  return !(node instanceof HTMLVideoElement) || node.dataset.shown === 'true';
}

const MEASURE_SIZE = 100;
let ruler: CanvasRenderingContext2D | null = null;

/** Draws a caption with the size, place and line breaks the export uses, scaled to the width of the stage. */
function paintCaption(node: HTMLElement, preset: CaptionStyle, text: string, frame: CompositionView): void {
  const layout = captionLayout(preset, frame);
  const font = `"${layout.family}", Arial, sans-serif`;
  const at = (length: number) => `${(length / layout.frameWidth) * 100}cqw`;
  ruler ??= document.createElement('canvas').getContext('2d');
  const measure = (line: string) => {
    if (!ruler) return 0;
    ruler.font = `${layout.weight} ${MEASURE_SIZE}px ${font}`;
    ruler.fontKerning = 'none';
    return (ruler.measureText(line).width * layout.fontSize) / MEASURE_SIZE;
  };
  node.textContent = wrapCaption(text, layout.frameWidth - 2 * layout.side, measure).join('\n');
  Object.assign(node.style, {
    bottom: at(layout.bottom),
    fontFamily: font,
    fontWeight: String(layout.weight),
    fontSize: at(layout.fontSize),
    lineHeight: at(layout.lineHeight),
    // Half of the stroke is hidden behind the letters.
    webkitTextStroke: `${at(layout.outline * 2)} #000`,
    textShadow: `${at(layout.shadow)} ${at(layout.shadow)} 0 rgb(0 0 0 / ${layout.shadowOpacity})`,
  });
}

function mountedAt(plan: PlaybackPlan, seconds: number): PlanEntry[] {
  return plan.entries.filter(
    (entry) => entry.media !== 'offline' && (entry.hasPicture || entry.hasSound) && near(entry, seconds),
  );
}

export function ProgramMonitor({
  composition,
  plan,
  clock,
  live,
  volume,
  muted,
  zoom,
  onRelink,
}: {
  composition: CompositionView;
  plan: PlaybackPlan;
  clock: PlaybackClock;
  live: LiveValue<LiveEffects>;
  volume: number;
  muted: boolean;
  zoom: number | null;
  onRelink: (assetId: string) => void;
}) {
  const [mounted, setMounted] = useState<PlanEntry[]>(() => mountedAt(plan, clock.getTime()));
  const [problem, setProblem] = useState<Problem>(null);
  const layers = useRef(new Map<string, HTMLElement>());
  const matrices = useRef(new Map<string, SVGFEColorMatrixElement>());
  const failed = useRef(new Set<string>());
  const caption = useRef<HTMLDivElement>(null);
  const shownCaption = useRef('');
  const stalledSince = useRef<number | null>(null);
  const latest = useRef({ composition, plan, volume, muted, mounted });
  latest.current = { composition, plan, volume, muted, mounted };

  const effectsOf = useCallback(
    (entry: PlanEntry) => {
      const draft = live.get();
      return draft?.clipId === entry.clip.id ? draft.effects : entry.clip.effects;
    },
    [live],
  );

  const sync = useCallback(() => {
    const { plan: current, volume: level, muted: silent, mounted: shown } = latest.current;
    const seconds = clock.getTime();
    const { playing, rate } = clock.getState();
    const visible = visibleEntry(current, seconds);

    const wanted = mountedAt(current, seconds);
    if (wanted.length !== shown.length || wanted.some((entry, i) => entry !== shown[i])) setMounted(wanted);

    let nextProblem: Problem = null;
    if (visible && (visible.media === 'offline' || failed.current.has(visible.clip.assetId))) {
      nextProblem = {
        kind: visible.media === 'offline' ? 'offline' : 'failed',
        assetId: visible.clip.assetId,
        fileName: visible.asset?.fileName ?? visible.clip.label ?? 'This file',
      };
    }
    setProblem((before) =>
      before?.kind === nextProblem?.kind && before?.assetId === nextProblem?.assetId ? before : nextProblem,
    );

    for (const entry of shown) {
      const node = layers.current.get(entry.clip.id);
      if (!node) continue;
      const active = covers(entry, seconds);
      if (entry.hasPicture)
        node.parentElement!.style.visibility =
          entry.clip.id === visible?.clip.id && hasPicture(node) ? 'visible' : 'hidden';
      if (!(node instanceof HTMLMediaElement)) continue;

      const target = entry.inPoint + Math.max(0, seconds - entry.start);
      const length = Number.isFinite(node.duration) ? node.duration : Number.POSITIVE_INFINITY;
      const holding = target >= length - 0.02;
      setElementGain(node, silent ? 0 : level * entryGain(entry, effectsOf(entry), current, seconds));

      if (active && playing && !holding) {
        const fix = correctDrift(node.currentTime, target, rate);
        if (fix.seekTo !== null && !node.seeking) node.currentTime = fix.seekTo;
        if (node.playbackRate !== fix.rate) node.playbackRate = fix.rate;
        if (node.paused) void node.play().catch(() => undefined);
      } else {
        if (!node.paused) node.pause();
        const rest = Math.min(holding ? Math.max(0, length - 0.02) : target, length);
        // A hair past the frame boundary, so rounding never lands on the frame before.
        if (!node.seeking && node.readyState > 0 && Math.abs(node.currentTime - (rest + 0.001)) > 0.004)
          node.currentTime = rest + 0.001;
      }
    }

    const captions = visible ? effectsOf(visible)?.captions : undefined;
    const cue = captions?.cues.find((item) =>
      covers({ start: item.startSeconds, end: item.endSeconds }, seconds - visible!.start),
    );
    const { composition: frame } = latest.current;
    const wantedCaption = cue ? `${captions!.preset} ${frame.width}x${frame.height} ${cue.text}` : '';
    if (caption.current && shownCaption.current !== wantedCaption) {
      shownCaption.current = wantedCaption;
      if (cue) paintCaption(caption.current, captions!.preset, cue.text, frame);
      else caption.current.textContent = '';
    }
  }, [clock, effectsOf]);

  // A caption drawn before its font arrived has the wrong width and line breaks.
  const captioned = plan.entries.some((entry) => entry.clip.effects?.captions);
  useEffect(() => {
    if (!captioned) return;
    let open = true;
    loadCaptionFonts(document.fonts)
      .then(() => {
        if (!open) return;
        shownCaption.current = '';
        sync();
      })
      .catch(() => undefined);
    return () => {
      open = false;
    };
  }, [captioned, sync]);

  const paintLooks = useCallback(() => {
    for (const entry of latest.current.mounted) {
      const node = layers.current.get(entry.clip.id);
      if (!node || !entry.hasPicture) continue;
      const effects = effectsOf(entry);
      const frame = node.parentElement!;
      const style = transformStyle(effects?.transform);
      node.style.transform = style?.transform ?? '';
      node.style.transformOrigin = style?.transformOrigin ?? '';
      const neutral = isNeutralColor(effects?.color);
      if (!neutral)
        matrices.current.get(entry.clip.id)?.setAttribute('values', colorMatrix(effects!.color!).join(' '));
      const filter = neutral ? '' : `url("#look-${entry.clip.id}")`;
      if (frame.style.filter !== filter) frame.style.filter = filter;
    }
  }, [effectsOf]);

  useLayoutEffect(() => {
    paintLooks();
    sync();
  }, [composition, mounted, plan, volume, muted, paintLooks, sync]);

  useEffect(() => clock.subscribeTime(sync), [clock, sync]);
  useEffect(
    () =>
      clock.subscribeState(() => {
        if (clock.getState().playing) wakeAudio();
        sync();
      }),
    [clock, sync],
  );
  useEffect(
    () =>
      live.subscribe(() => {
        paintLooks();
        sync();
      }),
    [live, paintLooks, sync],
  );

  useEffect(() => {
    clock.isBuffering = () => {
      const seconds = clock.getTime();
      const waiting = latest.current.mounted.some((entry) => {
        const node = layers.current.get(entry.clip.id);
        return (
          node instanceof HTMLMediaElement &&
          covers(entry, seconds) &&
          !failed.current.has(entry.clip.assetId) &&
          !node.ended &&
          (node.seeking || node.readyState < 3)
        );
      });
      if (!waiting) {
        stalledSince.current = null;
        return false;
      }
      stalledSince.current ??= performance.now();
      return performance.now() - stalledSince.current < STALL_LIMIT_MS;
    };
    return () => {
      clock.isBuffering = () => false;
    };
  }, [clock]);

  const attach = (entry: PlanEntry) => (node: HTMLElement | null) => {
    if (!node) return;
    layers.current.set(entry.clip.id, node);
    if (node instanceof HTMLMediaElement) {
      if (!node.getAttribute('src')) node.src = entry.asset!.previewUrl;
      connectGain(node);
    }
    return () => {
      layers.current.delete(entry.clip.id);
      if (node instanceof HTMLMediaElement) {
        node.pause();
        disconnectGain(node);
        // Releases the decoder now instead of at the next garbage collection.
        node.removeAttribute('src');
        node.load();
      }
    };
  };
  const onError = (entry: PlanEntry) => () => {
    failed.current.add(entry.clip.assetId);
    sync();
  };

  const ratio = composition.width / composition.height;
  const stageStyle = {
    '--ratio': ratio,
    ...(zoom ? { width: composition.width * zoom, height: composition.height * zoom } : {}),
  } as CSSProperties;
  const empty = plan.entries.length === 0 && plan.duration === 0;

  return (
    <div className={`ed-monitor${zoom ? ' is-zoomed' : ''}`}>
      <div className="ed-stage" style={stageStyle} data-testid="program-stage">
        <svg width="0" height="0" aria-hidden="true" className="ed-looks">
          {mounted.map((entry) =>
            entry.hasPicture ? (
              <filter
                key={entry.clip.id}
                id={`look-${entry.clip.id}`}
                colorInterpolationFilters="sRGB"
                x="0"
                y="0"
                width="100%"
                height="100%"
              >
                <feColorMatrix
                  ref={(node) => {
                    if (node) matrices.current.set(entry.clip.id, node);
                    else matrices.current.delete(entry.clip.id);
                  }}
                  type="matrix"
                />
              </filter>
            ) : null,
          )}
        </svg>
        {mounted.map((entry) => (
          <ClipMedia
            key={entry.clip.id}
            entry={entry}
            attach={attach}
            onReady={sync}
            onError={onError(entry)}
          />
        ))}
        <div ref={caption} className="ed-caption" />
        {problem ? (
          <div className="ed-stage-message">
            <Icon name="warning" size={20} />
            <strong>{problem.kind === 'offline' ? 'Media offline' : 'Cannot preview this file'}</strong>
            <p>
              {problem.kind === 'offline'
                ? `${problem.fileName} has moved or been deleted.`
                : `The preview player cannot decode ${problem.fileName}. Convert it to H.264 MP4 to see it here.`}
            </p>
            {problem.kind === 'offline' ? (
              <button type="button" className="btn btn-secondary" onClick={() => onRelink(problem.assetId)}>
                Locate file
              </button>
            ) : null}
          </div>
        ) : empty ? (
          <div className="ed-stage-message is-quiet">
            <p>Add media to the timeline to see it here.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ClipMedia({
  entry,
  attach,
  onReady,
  onError,
}: {
  entry: PlanEntry;
  attach: (entry: PlanEntry) => (node: HTMLElement | null) => (() => void) | undefined;
  onReady: () => void;
  onError: () => void;
}) {
  const initial = useRef(entry);
  initial.current = entry;
  const src = entry.asset!.previewUrl;
  // The ref callback must stay stable, or React would reload the element on every render.
  const ref = useMemo(() => attach(initial.current), [entry.clip.id, src]); // eslint-disable-line react-hooks/exhaustive-deps
  if (entry.media === 'audio') {
    return (
      <audio
        ref={ref}
        crossOrigin="anonymous"
        src={src}
        preload="auto"
        onLoadedMetadata={onReady}
        onSeeked={onReady}
        onError={onError}
      />
    );
  }
  return (
    <div className="ed-picture" style={{ visibility: 'hidden' }}>
      {entry.media === 'image' ? (
        <img ref={ref} src={src} alt="" onError={onError} />
      ) : (
        <video
          ref={ref}
          crossOrigin="anonymous"
          src={src}
          preload="auto"
          playsInline
          disablePictureInPicture
          onLoadedData={onReady}
          onLoadedMetadata={onReady}
          onSeeked={onReady}
          onError={onError}
        />
      )}
    </div>
  );
}

const ZOOMS: { label: string; value: number | null }[] = [
  { label: 'Fit', value: null },
  { label: '25%', value: 0.25 },
  { label: '50%', value: 0.5 },
  { label: '100%', value: 1 },
];

export function ProgramTransport({
  composition,
  clock,
  volume,
  muted,
  zoom,
  onVolume,
  onMuted,
  onZoom,
}: {
  composition: CompositionView;
  clock: PlaybackClock;
  volume: number;
  muted: boolean;
  zoom: number | null;
  onVolume: (value: number) => void;
  onMuted: (value: boolean) => void;
  onZoom: (value: number | null) => void;
}) {
  const { playing, rate } = useTransport(clock);
  const fps = framesPerSecond(composition);
  const scrub = useRef<HTMLInputElement>(null);
  const duration = clock.getDuration();
  const disabled = duration <= 0;

  useLayoutEffect(() => {
    const write = () => {
      const node = scrub.current;
      if (!node) return;
      node.value = String(clock.getTime());
      node.style.setProperty(
        '--fill',
        `${duration > 0 ? Math.min(100, (clock.getTime() / duration) * 100) : 0}%`,
      );
    };
    write();
    return clock.subscribeTime(write);
  });

  return (
    <div className="ed-transport">
      <input
        ref={scrub}
        type="range"
        className="ed-scrub"
        aria-label="Playhead position"
        min={0}
        max={Math.max(duration, 0.001)}
        step={1 / fps}
        defaultValue={0}
        disabled={disabled}
        onInput={(e) => {
          clock.pause();
          clock.seek(Number(e.currentTarget.value));
        }}
        aria-valuetext={timecode(clock.getTime(), fps)}
      />
      <div className="ed-transport-row">
        <div className="ed-transport-time">
          <LiveText
            className="ed-timecode"
            label="Playhead"
            subscribe={clock.subscribeTime}
            read={() => timecode(clock.getTime(), fps)}
          />
          <span className="ed-timecode is-dim">{timecode(duration, fps)}</span>
        </div>
        <div className="ed-transport-buttons">
          <IconButton
            icon="toStart"
            label="Go to start"
            shortcut="Home"
            disabled={disabled}
            onClick={() => (clock.pause(), clock.seek(0))}
          />
          <IconButton
            icon="stepBack"
            label="Previous frame"
            shortcut="Left"
            disabled={disabled}
            onClick={() => clock.step(-1)}
          />
          <IconButton
            className="ed-play"
            icon={playing ? 'pause' : 'play'}
            size={18}
            label={playing ? 'Pause' : 'Play'}
            shortcut="Space"
            disabled={disabled}
            onClick={clock.toggle}
          />
          <IconButton
            icon="stepForward"
            label="Next frame"
            shortcut="Right"
            disabled={disabled}
            onClick={() => clock.step(1)}
          />
          <IconButton
            icon="toEnd"
            label="Go to end"
            shortcut="End"
            disabled={disabled}
            onClick={() => (clock.pause(), clock.seek(duration))}
          />
        </div>
        <div className="ed-transport-side">
          {rate !== 1 ? <span className="ed-rate">{rate}x</span> : null}
          <IconButton
            icon={muted || volume === 0 ? 'mute' : 'volume'}
            label={muted ? 'Unmute preview' : 'Mute preview'}
            onClick={() => onMuted(!muted)}
          />
          <input
            type="range"
            className="ed-range ed-volume"
            aria-label="Preview volume"
            min={0}
            max={1}
            step={0.02}
            value={muted ? 0 : volume}
            style={{ '--fill': `${(muted ? 0 : volume) * 100}%` } as CSSProperties}
            onChange={(e) => {
              onVolume(Number(e.target.value));
              onMuted(false);
            }}
          />
          <MenuButton
            label="Preview size"
            className="ed-select"
            align="end"
            items={ZOOMS.map((item) => ({
              label: item.label,
              checked: item.value === zoom,
              onSelect: () => onZoom(item.value),
            }))}
          >
            {ZOOMS.find((item) => item.value === zoom)?.label ?? 'Fit'}
            <Icon name="chevronDown" size={12} />
          </MenuButton>
        </div>
      </div>
    </div>
  );
}
