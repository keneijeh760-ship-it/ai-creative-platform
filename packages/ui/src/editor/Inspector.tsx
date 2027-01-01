import type { ClipAudioEffects, ClipEffects, ClipView, CompositionView, TrackView } from '@acp/contracts';
import { clipSpeed, rationalToSeconds } from '@acp/contracts';
import {
  createContext,
  type CSSProperties,
  memo,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Icon } from '../components/icons';
import { settingsOf, soundSettings } from '../../../media-local/src/voice';
import { cropBox } from '../../../media-local/src/crop';
import { fillScale } from '../../../media-local/src/frame-layout';
import { Button, formatDate } from '../components/primitives';
import type { LocalMediaAsset } from '../platform';
import { useSession } from '../session';
import {
  clipEnd,
  clipStart,
  DEFAULT_COLOR,
  DEFAULT_TRANSFORM,
  fileSize,
  frameRateLabel,
  framesPerSecond,
  kindLabel,
  longestFrom,
  neighbourLimits,
  normaliseEffects,
  parseTimecode,
  shortDuration,
  sourceLimit,
  timecode,
  toTime,
  trackSpans,
} from './composition';
import { betaState, slug } from './beta';
import { IconButton, Tabs } from './controls';
import { saveOpen, savedOpen, useEditorView, useEverySectionOpen } from './simpleView';
import { EffectFields, LayoutFields, LookFields } from './ClipEffectFields';
import { ColorFix, CurveFields, LightFields } from './ColorFix';
import { SpeedSection } from './SpeedSection';
import { CleanSound } from './CleanSound';
import { EvenOut } from './EvenOut';
import { LineUpSound } from './LineUpSound';
import { VolumePointFields } from './VolumePoints';
import type { Visuals } from './useVisuals';
import { LookPicker } from './LookPicker';
import type { LiveValue } from './playback';
import type { LiveEffects } from './ProgramMonitor';
import { BackgroundFields, CropFields } from './CropFields';
import { HideFields } from './HideFields';
import { KeepFace } from './KeepFace';
import { PersonFields } from './PersonFields';
import type { LocalEditorCommands } from './useLocalEditor';

const DUCK_DB = -12;
/** Stays as it was chosen while other clips are looked at. */
let changeAll = false;
let showRest = false;

type InspectorTab = 'video' | 'effects' | 'audio' | 'info';

export const Inspector = memo(function Inspector({
  composition,
  project,
  assets,
  clip,
  track,
  selectedCount,
  linkedCount,
  mediaAsset,
  live,
  visuals,
  commands,
  onRelink,
}: {
  composition: CompositionView;
  project: { name: string; createdAt: string };
  assets: LocalMediaAsset[];
  clip: ClipView | null;
  track: TrackView | null;
  selectedCount: number;
  linkedCount: number;
  mediaAsset: LocalMediaAsset | null;
  live: LiveValue<LiveEffects>;
  visuals: Visuals;
  commands: LocalEditorCommands;
  onRelink: (assetId: string) => void;
}) {
  const asset = clip ? (assets.find((item) => item.id === clip.assetId) ?? null) : mediaAsset;
  return (
    <section className="ed-panel ed-inspector" aria-label="Inspector">
      {clip && track ? null : (
        <header className="ed-panel-head">
          <h2>{asset ? 'Media file' : 'Sequence'}</h2>
        </header>
      )}
      {clip && track ? (
        <ClipInspector
          key={clip.id}
          composition={composition}
          assets={assets}
          clip={clip}
          track={track}
          asset={asset}
          selectedCount={selectedCount}
          linkedCount={linkedCount}
          live={live}
          visuals={visuals}
          commands={commands}
          onRelink={onRelink}
        />
      ) : asset ? (
        <div className="ed-inspector-body">
          <InspectorTitle asset={asset} name={asset.fileName} />
          <MediaFacts asset={asset} onRelink={onRelink} />
        </div>
      ) : (
        <ProjectFacts composition={composition} project={project} assets={assets} />
      )}
    </section>
  );
});

function InspectorTitle({ asset, name }: { asset: LocalMediaAsset | null; name: string }) {
  return (
    <div className="ed-inspector-title">
      <Icon name={asset?.kind === 'AUDIO' ? 'audio' : asset?.kind === 'IMAGE' ? 'image' : 'film'} />
      <h3 title={name}>{name}</h3>
    </div>
  );
}

function ClipInspector({
  composition,
  assets,
  clip,
  track,
  asset,
  selectedCount,
  linkedCount,
  live,
  visuals,
  commands,
  onRelink,
}: {
  composition: CompositionView;
  assets: LocalMediaAsset[];
  clip: ClipView;
  track: TrackView;
  asset: LocalMediaAsset | null;
  selectedCount: number;
  linkedCount: number;
  live: LiveValue<LiveEffects>;
  visuals: Visuals;
  commands: LocalEditorCommands;
  onRelink: (assetId: string) => void;
}) {
  const picture = track.kind === 'VIDEO';
  const sound = asset?.kind !== 'IMAGE';
  const tabs: { id: InspectorTab; label: string }[] = [
    ...(picture
      ? [
          { id: 'video' as const, label: 'Video' },
          { id: 'effects' as const, label: 'Effects' },
        ]
      : []),
    ...(sound ? [{ id: 'audio' as const, label: 'Audio' }] : []),
    { id: 'info', label: 'Info' },
  ];
  const [tab, setTab] = useState<InspectorTab>(tabs[0]!.id);
  const [draft, setDraft] = useState<ClipEffects | null>(null);
  const draftRef = useRef<ClipEffects | null>(null);
  const [together, setTogether] = useState(changeAll);
  const togetherRef = useRef(together);
  togetherRef.current = together;
  const effects = draft ?? clip.effects ?? {};
  const locked = track.locked;
  const simple = useEditorView() === 'simple';
  const [rest, setRest] = useState(showRest);
  /** The simple view starts with the few settings that most clips need, in one column without tabs. */
  const compact = simple && !rest;
  const [left, setLeft] = useState<readonly string[]>([]);
  const sections = useMemo(
    () => ({
      compact,
      leaveOut: (title: string) => {
        setLeft((now) => [...now, title]);
        return () => setLeft((now) => now.filter((item) => item !== title));
      },
    }),
    [compact],
  );
  const body = useRef<HTMLDivElement>(null);
  const chooseRest = (on: boolean) => {
    setRest((showRest = on));
    body.current?.scrollTo({ top: 0 });
    body.current?.focus();
  };
  const { platform } = useSession();

  const preview = useCallback(
    (next: ClipEffects) => {
      draftRef.current = next;
      setDraft(next);
      live.set({ clipId: clip.id, effects: next });
    },
    [clip.id, live],
  );

  /** One journal entry per gesture: the draft is stored when the control is released. */
  const commit = useCallback(
    async (next: ClipEffects | null = draftRef.current) => {
      if (!next) return;
      const stored = normaliseEffects(next);
      if (JSON.stringify(stored) !== JSON.stringify(normaliseEffects(clip.effects ?? {})))
        await ((togetherRef.current && visuals.changeTogether(clip.id, clip.effects ?? {}, stored ?? {})) || commands.setEffects(clip.id, stored));
      if (draftRef.current !== next && draftRef.current !== null) return;
      draftRef.current = null;
      setDraft(null);
      live.set(null);
    },
    [clip.effects, clip.id, commands, live, visuals],
  );

  useEffect(() => () => live.set(null), [live]);

  const base = () => draftRef.current ?? clip.effects ?? {};
  const setTransform = (part: Partial<typeof DEFAULT_TRANSFORM>) => {
    const current = base();
    preview({ ...current, transform: { ...DEFAULT_TRANSFORM, ...current.transform, ...part } });
  };
  const setColor = (part: Partial<typeof DEFAULT_COLOR>) => {
    const current = base();
    preview({ ...current, color: { ...DEFAULT_COLOR, ...current.color, ...part } });
  };
  const setAudio = (part: ClipAudioEffects) => {
    const current = base();
    preview({ ...current, audio: { ...current.audio, ...part } });
  };
  const resetSection = (section: 'transform' | 'color' | 'audio') => {
    const next = { ...base() };
    delete next[section];
    const { audio } = base();
    if (section === 'audio' && audio?.cleanAssetId) {
      const { even, ...rest } = settingsOf(audio)!;
      if (even) {
        draftRef.current = null;
        setDraft(null);
        live.set(null);
        return void commands.setSound(clip.id, clip.assetId, soundSettings(rest), true);
      }
      // What was done to the voice belongs to the voice, not to the level.
      next.audio = { cleanAssetId: audio.cleanAssetId, ...(audio.cleanWith ? { cleanWith: audio.cleanWith } : {}) };
    }
    preview(next);
    void commit(next);
  };
  const release = () => void commit();
  const previewChange = (change: (now: ClipEffects) => ClipEffects) => preview(change(base()));

  const transform = effects.transform ?? DEFAULT_TRANSFORM;
  const color = effects.color ?? DEFAULT_COLOR;
  const gain = effects.audio?.gainDb ?? 0;
  const duck = effects.audio?.duckUnderBrollDb;
  const zoomed = transform.scale > 1;
  const fill =
    asset?.width && asset.height ? fillScale(cropBox({ width: asset.width, height: asset.height }, effects.crop), composition) : 1;
  const setFraming = (scale: number) => {
    setTransform({ scale });
    release();
  };
  const name = asset?.fileName ?? clip.label ?? 'Clip';

  return (
    <ClipSections.Provider value={sections}>
      {compact ? null : <Tabs label="Clip properties" value={tab} tabs={tabs} onChange={setTab} controls="inspector-tab" />}
      <div
        ref={body}
        className="ed-inspector-body"
        id="inspector-tab"
        tabIndex={-1}
        {...(compact ? { role: 'group', 'aria-label': 'Clip settings' } : { role: 'tabpanel', 'aria-labelledby': `inspector-tab-tab-${tab}` })}
      >
        <InspectorTitle asset={asset} name={name} />
        {selectedCount > 1 ? (
          <>
            <label className="ed-check">
              <input type="checkbox" checked={together} onChange={(e) => setTogether((changeAll = e.target.checked))} />
              Change all {selectedCount} selected clips
            </label>
            <p className="ed-hint">{together ? 'Color, effects, fades and movement change on all of them. The rest changes on this one only.' : 'Changes here apply to this one only.'}</p>
          </>
        ) : null}
        {locked ? (
          <p className="ed-hint">
            <Icon name="lock" size={12} /> {track.name} is locked. Unlock the track to edit this clip.
          </p>
        ) : null}
        {(compact ? picture : tab === 'video') ? (
          <fieldset disabled={locked} className="ed-fieldset">
            {effects.layout ? null : (
              <Section title="Transform" onReset={effects.transform ? () => resetSection('transform') : null}>
                {fill > 1 ? (
                  <div className="ed-row">
                    <span>Framing</span>
                    <span className="ed-choice" role="group" aria-label="Framing">
                      <button type="button" aria-pressed={!zoomed} onClick={() => setFraming(1)}>
                        Fit
                      </button>
                      <button
                        type="button"
                        aria-pressed={Math.abs(transform.scale - fill) < 0.006}
                        onClick={() => setFraming(fill)}
                      >
                        Fill
                      </button>
                    </span>
                  </div>
                ) : null}
                <SliderField
                  label="Zoom"
                  unit="%"
                  min={100}
                  max={400}
                  step={1}
                  value={Math.round(transform.scale * 100)}
                  origin={100}
                  onPreview={(value) => setTransform({ scale: value / 100 })}
                  onCommit={release}
                />
                <SliderField
                  label="Position X"
                  min={-100}
                  max={100}
                  step={1}
                  value={Math.round((transform.x - 0.5) * 200)}
                  origin={0}
                  disabled={!zoomed}
                  onPreview={(value) => setTransform({ x: value / 200 + 0.5 })}
                  onCommit={release}
                />
                <SliderField
                  label="Position Y"
                  min={-100}
                  max={100}
                  step={1}
                  value={Math.round((transform.y - 0.5) * 200)}
                  origin={0}
                  disabled={!zoomed}
                  onPreview={(value) => setTransform({ y: value / 200 + 0.5 })}
                  onCommit={release}
                />
                {asset && asset.width && asset.kind !== 'AUDIO' && asset.bindingStatus === 'available' && !effects.crop && (fill > 1 || zoomed) ? (
                  <KeepFace
                    key={clip.id}
                    clip={clip}
                    asset={asset}
                    frame={composition}
                    hasTransitionOut={track.clips.some((next) => next.effects?.transitionIn && Math.abs(clipStart(next) - clipEnd(clip)) < 0.002)}
                    onApply={commit}
                  />
                ) : null}
                {!zoomed ? (
                  <p className="ed-hint">
                    {fill > 1
                      ? 'Fit shows the whole picture on black. Fill crops it to cover the frame.'
                      : 'Zoom in to choose which part of the picture to show.'}
                  </p>
                ) : null}
              </Section>
            )}
            {asset ? <CropFields key={`crop-${clip.id}`} clip={clip} asset={asset} effects={effects} onPreview={previewChange} onCommit={release} /> : null}
            {effects.layout ? null : <BackgroundFields assets={assets} effects={effects} onPreview={previewChange} onCommit={release} />}
            <LayoutFields effects={effects} onPreview={previewChange} onCommit={release} clock={visuals.clock} start={clipStart(clip)} length={clipEnd(clip) - clipStart(clip)} />
            {asset ? <PersonFields key={`person-${clip.id}`} projectId={visuals.projectId} clip={clip} track={track} tracks={composition.tracks} asset={asset} commands={commands} /> : null}
            {asset ? <HideFields key={`hide-${clip.id}`} clip={clip} asset={asset} effects={effects} onPreview={previewChange} onCommit={release} /> : null}
            <ColorFix composition={composition} assets={assets} clip={clip} asset={asset} effects={effects} onPreview={previewChange} onCommit={release} />
            <LightFields effects={effects} onPreview={previewChange} onCommit={release} />
            <CurveFields effects={effects} onPreview={previewChange} onCommit={release} />
            <LookFields effects={effects} onPreview={previewChange} onCommit={release} />
            <Section title="Color" onReset={effects.color ? () => resetSection('color') : null}>
              <LookPicker
                asset={asset}
                color={color}
                seconds={rationalToSeconds(clip.inPoint)}
                onChoose={(look) => {
                  setColor(look);
                  release();
                }}
              />
              <SliderField
                label="Brightness"
                min={-100}
                max={100}
                step={1}
                value={Math.round(color.brightness * 100)}
                origin={0}
                onPreview={(value) => setColor({ brightness: value / 100 })}
                onCommit={release}
              />
              <SliderField
                label="Contrast"
                unit="%"
                min={50}
                max={200}
                step={1}
                value={Math.round(color.contrast * 100)}
                origin={100}
                onPreview={(value) => setColor({ contrast: value / 100 })}
                onCommit={release}
              />
              <SliderField
                label="Saturation"
                unit="%"
                min={0}
                max={300}
                step={1}
                value={Math.round(color.saturation * 100)}
                origin={100}
                onPreview={(value) => setColor({ saturation: value / 100 })}
                onCommit={release}
              />
            </Section>
          </fieldset>
        ) : null}
        {(compact ? picture : tab === 'effects') ? (
          <fieldset disabled={locked} className="ed-fieldset">
            <EffectFields
              effects={effects}
              onPreview={previewChange}
              onCommit={release}
              length={rationalToSeconds(clip.duration)}
              onCopy={() => visuals.copyEffects(effects)}
              onPaste={visuals.canPaste ? visuals.pasteEffects : null}
              afterClip={track.clips.some(
                (other) => other.id !== clip.id && Math.abs(clipEnd(other) - clipStart(clip)) < 0.02,
              )}
            />
          </fieldset>
        ) : null}
        {(compact ? sound : tab === 'audio') ? (
          <fieldset disabled={locked} className="ed-fieldset">
            <Section title="Level" onReset={effects.audio ? () => resetSection('audio') : null}>
              <SliderField
                label="Volume"
                unit="dB"
                min={-40}
                max={12}
                step={0.5}
                value={gain}
                origin={0}
                onPreview={(value) => setAudio({ gainDb: value })}
                onCommit={release}
              />
              {(
                [
                  ['fadeInSeconds', 'Fade in'],
                  ['fadeOutSeconds', 'Fade out'],
                ] as const
              ).map(([key, label]) => (
                <SliderField
                  key={key}
                  label={label}
                  unit="s"
                  min={0}
                  max={Math.max(0.1, Math.min(10, Number(rationalToSeconds(clip.duration).toFixed(1))))}
                  step={0.1}
                  value={Number((effects.audio?.[key] ?? 0).toFixed(1))}
                  origin={0}
                  onPreview={(value) => {
                    const audio = { ...base().audio };
                    if (value > 0) audio[key] = value;
                    else delete audio[key];
                    preview({ ...base(), audio });
                  }}
                  onCommit={release}
                />
              ))}
              {track.kind === 'AUDIO' ? (
                <>
                  {platform.findLocalPauses ? (
                    <DuckField
                      label="Lower while someone speaks"
                      value={effects.audio?.duckUnderVoiceDb}
                      onSwitch={(value) => {
                        const { duckUnderVoiceDb: _before, ...audio } = base().audio ?? {};
                        const next = { ...base(), audio: value === undefined ? audio : { ...audio, duckUnderVoiceDb: value } };
                        preview(next);
                        void commit(next);
                      }}
                      onPreview={(value) => setAudio({ duckUnderVoiceDb: value })}
                      onCommit={release}
                    />
                  ) : null}
                  <DuckField
                    label="Lower while B-roll is on screen"
                    value={duck}
                    onSwitch={(value) => {
                      const { duckUnderBrollDb: _before, ...audio } = base().audio ?? {};
                      const next = { ...base(), audio: value === undefined ? audio : { ...audio, duckUnderBrollDb: value } };
                      preview(next);
                      void commit(next);
                    }}
                    onPreview={(value) => setAudio({ duckUnderBrollDb: value })}
                    onCommit={release}
                  />
                </>
              ) : null}
            </Section>
            <VolumePointFields
              clip={clip}
              points={effects.audio?.points ?? []}
              clock={visuals.clock}
              onPreview={(points) => {
                const { points: _before, ...audio } = base().audio ?? {};
                preview({ ...base(), audio: points.length > 0 ? { ...audio, points } : audio });
              }}
              onCommit={release}
            />
            {track.kind === 'AUDIO' ? <LineUpSound key={`line-up-${clip.id}`} composition={composition} assets={assets} clip={clip} linked={linkedCount > 1} commands={commands} /> : null}
            <EvenOut key={clip.id} clipId={clip.id} commands={commands} />
            <CleanSound clip={clip} asset={asset} commands={commands} />
          </fieldset>
        ) : null}
        {tab === 'info' && !compact ? (
          asset ? (
            <MediaFacts asset={asset} onRelink={onRelink} />
          ) : (
            <p className="ed-hint">The source file is no longer in this project.</p>
          )
        ) : (
          <>
            {asset?.kind === 'IMAGE' ? null : <SpeedSection clip={clip} picture={picture} locked={locked} visuals={visuals} commands={commands} />}
            <TimingSection
              composition={composition}
              clip={clip}
              track={track}
              asset={asset}
              linkedCount={linkedCount}
              commands={commands}
            />
          </>
        )}
        {simple ? (
          <div className="ed-more-settings">
            <button type="button" className="btn btn-secondary" onClick={() => chooseRest(compact)}>
              {compact ? 'More settings' : 'Fewer settings'}
            </button>
            {compact ? <p className="ed-hint">{[...new Set(left)].join(', ')}</p> : null}
          </div>
        ) : null}
      </div>
    </ClipSections.Provider>
  );
}

/** A tick that turns it on, and how much quieter once it is. */
function DuckField({
  label,
  value,
  onSwitch,
  onPreview,
  onCommit,
}: {
  label: string;
  value: number | undefined;
  onSwitch: (value: number | undefined) => void;
  onPreview: (value: number) => void;
  onCommit: () => void;
}) {
  return (
    <>
      <label className="ed-check">
        <input type="checkbox" checked={value !== undefined} onChange={(e) => onSwitch(e.target.checked ? DUCK_DB : undefined)} />
        {label}
      </label>
      {value !== undefined ? (
        <SliderField label="Lower by" unit="dB" min={-40} max={-1} step={1} value={value} origin={-1} onPreview={onPreview} onCommit={onCommit} />
      ) : null}
    </>
  );
}

function TimingSection({
  composition,
  clip,
  track,
  asset,
  linkedCount,
  commands,
}: {
  composition: CompositionView;
  clip: ClipView;
  track: TrackView;
  asset: LocalMediaAsset | null;
  linkedCount: number;
  commands: LocalEditorCommands;
}) {
  const fps = framesPerSecond(composition);
  const start = clipStart(clip);
  const end = clipEnd(clip);
  const duration = end - start;
  const inPoint = rationalToSeconds(clip.inPoint);
  const speed = clipSpeed(clip);
  const still = asset?.kind === 'IMAGE';
  const limits = neighbourLimits(trackSpans(track, new Set([clip.id])), start, end);
  const longest = Math.min(limits.max - start, longestFrom(asset, inPoint, speed));

  return (
    <Section title="Timing">
      <fieldset disabled={track.locked} className="ed-fieldset ed-times">
        <TimeField
          label="Start"
          value={start}
          fps={fps}
          onCommit={(value) => {
            if (value + duration > limits.max + 1e-4 || value < limits.min - 1e-4)
              return 'Another clip is in the way.';
            void commands.moveClip(clip.id, toTime(value, fps));
            return null;
          }}
        />
        <TimeField
          label="Duration"
          value={duration}
          fps={fps}
          onCommit={(value) => {
            if (value < 1 / fps) return 'Use at least one frame.';
            if (value > longest + 0.5 / fps) return `Longest possible here is ${timecode(longest, fps)}.`;
            void commands.trimClip({ clipId: clip.id, duration: toTime(Math.min(value, longest), fps) });
            return null;
          }}
        />
        {!still ? (
          <TimeField
            label="Source in"
            value={inPoint}
            fps={fps}
            onCommit={(value) => {
              if (value + duration * speed > sourceLimit(asset) + 1e-4)
                return 'The source ends before this clip would.';
              void commands.trimClip({
                clipId: clip.id,
                inPoint: toTime(value, fps),
                duration: toTime(duration, fps),
              });
              return null;
            }}
          />
        ) : null}
        <div className="ed-row">
          <span>End</span>
          <output className="ed-timecode">{timecode(end, fps)}</output>
        </div>
      </fieldset>
      {linkedCount > 1 ? (
        <p className="ed-hint">
          Linked with {linkedCount - 1} other {linkedCount === 2 ? 'clip' : 'clips'}. They move and trim
          together.
        </p>
      ) : null}
    </Section>
  );
}

/** Open until someone folds them. A section that is in use is open as well. */
const COMMON = new Set(['transform', 'correct-color', 'level', 'speed']);
/** The same for text and cards, where most are open. */
const FOLDED = new Set(['single-words', 'come-in-and-go-out', 'timing']);
const ClipSections = createContext<{ compact: boolean; leaveOut: (title: string) => () => void } | null>(null);

/** What belongs to no section and is not among the first settings. */
export function Rest({ used = false, children }: { used?: boolean; children: ReactNode }) {
  return useContext(ClipSections)?.compact && !used ? null : children;
}

export function Section({
  title,
  used,
  onReset,
  children,
}: {
  title: string;
  /** Something is set here. Without it, a section that can be reset is in use. */ used?: boolean;
  /** Null while there is nothing to reset. */ onReset?: (() => void) | null;
  children: ReactNode;
}) {
  const id = slug(title);
  const clipSections = useContext(ClipSections);
  const simple = useEditorView() === 'simple';
  const every = useEverySectionOpen();
  const inUse = used ?? Boolean(onReset);
  const standard = clipSections ? COMMON.has(id) : !FOLDED.has(id);
  const [open, setOpen] = useState(() => inUse || every || (savedOpen(id) ?? standard));
  // Once in use it stays where it is, so that nothing goes away under the pointer when it is taken off again.
  const [wasUsed, setWasUsed] = useState(inUse);
  useEffect(() => {
    if (inUse) setWasUsed(true);
    if (inUse || every) setOpen(true);
  }, [every, inUse]);
  const kept = useRef(every);
  useEffect(() => {
    if (kept.current && !every && !inUse) setOpen(savedOpen(id) ?? standard);
    kept.current = every;
  }, [every, id, inUse, standard]);
  const state = betaState(`section:${id}`);
  const missing = !inUse && !wasUsed && state === 'hidden';
  const leftOut = !missing && !inUse && !wasUsed && clipSections?.compact === true && !COMMON.has(id);
  const leaveOut = clipSections?.leaveOut;
  useEffect(() => (leftOut ? leaveOut?.(title) : undefined), [leaveOut, leftOut, title]);
  if (missing || leftOut) return null;
  return (
    <section className={`ed-section${open ? '' : ' is-folded'}`}>
      <header>
        <h4>
          <button
            type="button"
            className="ed-fold"
            aria-expanded={open}
            onClick={() => {
              setOpen(!open);
              saveOpen(id, !open);
            }}
          >
            <Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} />
            {title}
          </button>
        </h4>
        {state === 'experimental' ? <span className="ed-section-note">Experimental</span> : null}
        {inUse ? <span className="ed-section-note is-used">In use</span> : null}
        {onReset === undefined || (!onReset && (simple || !open)) ? null : (
          <IconButton
            icon="reset"
            size={14}
            label={`Reset ${title.toLowerCase()}`}
            disabled={!onReset}
            onClick={onReset ?? undefined}
          />
        )}
      </header>
      {open ? children : null}
    </section>
  );
}

const KEY_COMMIT_DELAY = 400;

/** Slider with a matching number box. Previews on every change; commits once when released, blurred or idle. */
export function SliderField({
  label,
  unit,
  min,
  max,
  step,
  value,
  origin,
  disabled,
  onPreview,
  onCommit,
}: {
  label: string;
  unit?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  /** Where the filled part of the track begins: the neutral value. */
  origin: number;
  disabled?: boolean;
  onPreview: (value: number) => void;
  onCommit: () => void;
}) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const held = useRef(false);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  const flush = useCallback(() => {
    if (timer.current === null) return;
    window.clearTimeout(timer.current);
    timer.current = null;
    commit.current();
  }, []);
  const later = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, KEY_COMMIT_DELAY);
  };
  useEffect(() => flush, [flush]);

  const at = (point: number) => ((point - min) / (max - min)) * 100;
  const clamped = Math.min(max, Math.max(min, value));
  const style = {
    '--from': `${Math.min(at(origin), at(clamped))}%`,
    '--to': `${Math.max(at(origin), at(clamped))}%`,
  } as CSSProperties;

  const acceptText = () => {
    if (text === null) return;
    const parsed = Number(text.replace(',', '.').replace(/[^\d.+-]/g, ''));
    setText(null);
    if (!text.trim() || !Number.isFinite(parsed) || parsed === value) return;
    onPreview(Math.min(max, Math.max(min, parsed)));
    commit.current();
  };

  return (
    <div className={`ed-slider${disabled ? ' is-disabled' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        className="ed-range is-centred"
        min={min}
        max={max}
        step={step}
        value={clamped}
        disabled={disabled}
        style={style}
        onPointerDown={() => (held.current = true)}
        onPointerUp={() => {
          held.current = false;
          flush();
        }}
        onChange={(e) => {
          onPreview(Number(e.target.value));
          if (held.current) {
            // Released outside the window still has to commit; the pointer is captured, so blur covers the rest.
            if (timer.current !== null) window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => !held.current && flush(), KEY_COMMIT_DELAY);
          } else later();
        }}
        onLostPointerCapture={() => {
          held.current = false;
          flush();
        }}
        onBlur={flush}
        onDoubleClick={() => {
          onPreview(origin);
          commit.current();
        }}
      />
      <span className="ed-number">
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={`${label} value${unit ? ` in ${unit === '%' ? 'percent' : unit}` : ''}`}
          value={text ?? String(value)}
          disabled={disabled}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setText(e.target.value)}
          onBlur={acceptText}
          onKeyDown={(e) => {
            if (e.key === 'Enter') acceptText();
            else if (e.key === 'Escape') setText(null);
            else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              const change = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
              setText(null);
              onPreview(Math.min(max, Math.max(min, value + change)));
              later();
            }
          }}
        />
        {unit ? <span aria-hidden="true">{unit}</span> : null}
      </span>
    </div>
  );
}

export function TimeField({
  label,
  value,
  fps,
  onCommit,
}: {
  label: string;
  value: number;
  fps: number;
  onCommit: (seconds: number) => string | null;
}) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const shown = timecode(value, fps);
  const accept = () => {
    if (text === null) return;
    if (text.trim() === shown) {
      setText(null);
      setProblem(null);
      return;
    }
    const seconds = parseTimecode(text, fps);
    const issue = seconds === null ? 'Use hours:minutes:seconds:frames, or seconds.' : onCommit(seconds);
    setProblem(issue);
    if (!issue) setText(null);
  };
  return (
    <div className="ed-row">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="ed-time-input ed-timecode"
        type="text"
        autoComplete="off"
        spellCheck={false}
        value={text ?? shown}
        aria-invalid={problem !== null}
        aria-describedby={problem ? `${id}-problem` : undefined}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setText(e.target.value)}
        onBlur={accept}
        onKeyDown={(e) => {
          if (e.key === 'Enter') accept();
          if (e.key === 'Escape') {
            setText(null);
            setProblem(null);
          }
        }}
      />
      {problem ? (
        <p className="ed-field-problem" id={`${id}-problem`} role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="ed-facts">
      {rows
        .filter(([, value]) => value !== null && value !== undefined && value !== '')
        .map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}

function MediaFacts({ asset, onRelink }: { asset: LocalMediaAsset; onRelink: (assetId: string) => void }) {
  const { platform } = useSession();
  const offline = asset.bindingStatus !== 'available';
  return (
    <>
      <Facts
        rows={[
          ['Type', kindLabel(asset.kind)],
          ['Resolution', asset.width && asset.height ? `${asset.width} x ${asset.height}` : null],
          ['Frame rate', asset.kind === 'VIDEO' ? frameRateLabel(asset.frameRate) : null],
          [
            'Duration',
            asset.kind !== 'IMAGE' && asset.durationSeconds ? shortDuration(asset.durationSeconds) : null,
          ],
          ['Codec', asset.codec],
          ['File size', fileSize(asset.sizeBytes)],
          ['Location', platform.kind === 'web' ? 'In this browser' : 'On this computer'],
          ['Status', offline ? 'File not found' : 'Available'],
        ]}
      />
      {offline ? (
        <Button variant="secondary" onClick={() => onRelink(asset.id)}>
          Locate file
        </Button>
      ) : null}
      {asset.indexError ? <p className="ed-hint">Thumbnails could not be read: {asset.indexError}</p> : null}
    </>
  );
}

function ProjectFacts({
  composition,
  project,
  assets,
}: {
  composition: CompositionView;
  project: { name: string; createdAt: string };
  assets: LocalMediaAsset[];
}) {
  const clips = composition.tracks.flatMap((track) => track.clips);
  const fps = framesPerSecond(composition);
  return (
    <div className="ed-inspector-body">
      <Facts
        rows={[
          ['Resolution', `${composition.width} x ${composition.height}`],
          ['Frame rate', `${Number(fps.toFixed(2))} fps`],
          [
            'Duration',
            timecode(
              clips.reduce((end, clip) => Math.max(end, clipEnd(clip)), 0),
              fps,
            ),
          ],
          ['Clips', clips.length],
          ['Media files', assets.length],
          ['Created', formatDate(project.createdAt)],
        ]}
      />
      <p className="ed-hint">Select a clip in the timeline to change its picture, sound and timing.</p>
    </div>
  );
}
