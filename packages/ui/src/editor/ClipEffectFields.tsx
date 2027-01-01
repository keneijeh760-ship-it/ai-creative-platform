import type { ClipEffects, ClipLayout } from '@acp/contracts';
import { BLENDS, FILTERS, isKey, layoutAt, MASKS, MOTIONS, TRANSITIONS, VIDEO_EFFECTS, worksOnTop } from '../../../media-local/src/visual-effects';
import { Button } from '../components/primitives';
import { clipLook } from '../project/savedLooks';
import { SaveLook } from '../project/SaveLook';
import { Rest, Section, SliderField } from './Inspector';
import { MoveFields } from './MoveFields';
import { keyNear, MOST_KEYS, withKey, withoutKey, withoutKeys } from './keyframes';
import { type PlaybackClock, useAtPlayhead } from './playback';
import { ColorField } from './TextStyleFields';

interface Fields {
  effects: ClipEffects;
  /** Shows a change without saving it. `onCommit` saves what is shown. */
  onPreview: (change: (effects: ClipEffects) => ClipEffects) => void;
  onCommit: () => void;
}

const percent = (value: number) => Math.round(value * 100);

export function LookFields({ effects, onPreview, onCommit }: Fields) {
  const { look } = effects;
  const filter = FILTERS.find((item) => item.id === look?.id);
  const set = (part: NonNullable<ClipEffects['look']>) => onPreview((now) => ({ ...now, look: { ...now.look, ...part } }));
  return (
    <Section
      title="Filter"
      onReset={
        look?.id || look?.temperature || look?.tint
          ? () => {
              onPreview(({ look: { id: _id, strength: _strength, temperature: _warmth, tint: _tint, ...light } = {}, ...rest }) => ({ ...rest, look: light }));
              onCommit();
            }
          : null
      }
    >
      <div className="ed-row">
        <span>Filter</span>
        <select
          className="ed-select"
          aria-label="Filter"
          value={filter?.id ?? ''}
          onChange={(e) => {
            onPreview((now) => {
              const next = { ...now.look };
              if (e.target.value) next.id = e.target.value;
              else delete next.id;
              return { ...now, look: next };
            });
            onCommit();
          }}
        >
          <option value="">None</option>
          {FILTERS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      {filter ? <SliderField label="Strength" unit="%" min={0} max={100} step={1} value={percent(look?.strength ?? 1)} origin={0} onPreview={(value) => set({ strength: value / 100 })} onCommit={onCommit} /> : null}
      <SliderField label="Warmth" min={-100} max={100} step={1} value={percent(look?.temperature ?? 0)} origin={0} onPreview={(value) => set({ temperature: value / 100 })} onCommit={onCommit} />
      <SliderField label="Tint" min={-100} max={100} step={1} value={percent(look?.tint ?? 0)} origin={0} onPreview={(value) => set({ tint: value / 100 })} onCommit={onCommit} />
    </Section>
  );
}

const DEFAULT_LAYOUT: ClipLayout = { x: 0.75, y: 0.25, scale: 0.4 };

export function LayoutFields({ effects, onPreview, onCommit, clock, start, length }: Fields & { clock: PlaybackClock; /** Of the clip on the timeline. */ start: number; length: number }) {
  const keyed = Boolean(effects.layout && effects.keyframes?.length);
  /** Seconds since the start of the clip, or null when the playhead is somewhere else. */
  const moment = useAtPlayhead(clock, (seconds) => (seconds < start - 1e-6 || seconds >= start + length - 1e-6 ? null : keyed ? Math.max(0, Math.round((seconds - start) * 1e4) / 1e4) : 0));
  const now = () => Math.max(0, clock.getTime() - start);
  const layout = effects.layout && layoutAt(effects.layout, effects.keyframes, moment ?? 0);
  const set = (part: Partial<ClipLayout>) => onPreview((before) => ({ ...before, layout: { ...(before.layout ?? DEFAULT_LAYOUT), ...part } }));
  /** With keyframes, a change belongs to the moment under the playhead. */
  const place = (part: Partial<Pick<ClipLayout, 'x' | 'y' | 'scale' | 'opacity'>>) => (keyed ? onPreview((before) => withKey(before, now(), part)) : set(part));
  const shape = (part: Partial<NonNullable<ClipEffects['mask']>>) => onPreview((all) => (all.mask ? { ...all, mask: { ...all.mask, ...part } } : all));
  const around = (part: Partial<NonNullable<ClipEffects['frame']>>) => onPreview((all) => ({ ...all, frame: { ...all.frame, ...part } }));
  const line = effects.frame?.border;
  const away = keyed && moment === null;
  const choose = (change: (before: ClipEffects) => ClipEffects) => {
    onPreview(change);
    onCommit();
  };
  const keys = effects.keyframes ?? [];
  const here = keyed && moment !== null ? keyNear(keys, moment) : undefined;
  const before = keys.filter((key) => key !== here && key.at < (moment ?? 0)).at(-1);
  const after = keys.find((key) => key !== here && key.at > (moment ?? 0));
  return (
    <>
    <Section title="Picture on top" used={layout !== undefined}>
      <label className="ed-check">
        <input
          type="checkbox"
          checked={layout !== undefined}
          onChange={(e) => {
            if (e.target.checked) set({});
            else onPreview(({ layout: _layout, ...rest }) => rest);
            onCommit();
          }}
        />
        Show over the tracks below
      </label>
      {layout ? (
        <>
          <SliderField label="Size" unit="%" min={5} max={400} step={1} value={percent(layout.scale)} origin={100} disabled={away} onPreview={(value) => place({ scale: value / 100 })} onCommit={onCommit} />
          <SliderField label="Across" unit="%" min={-100} max={200} step={1} value={percent(layout.x)} origin={50} disabled={away} onPreview={(value) => place({ x: value / 100 })} onCommit={onCommit} />
          <SliderField label="Down" unit="%" min={-100} max={200} step={1} value={percent(layout.y)} origin={50} disabled={away} onPreview={(value) => place({ y: value / 100 })} onCommit={onCommit} />
          <SliderField label="Turn" unit="°" min={-180} max={180} step={1} value={Math.round(layout.rotation ?? 0)} origin={0} onPreview={(rotation) => set({ rotation })} onCommit={onCommit} />
          <SliderField label="Opacity" unit="%" min={0} max={100} step={1} value={percent(layout.opacity ?? 1)} origin={0} disabled={away} onPreview={(value) => place({ opacity: value / 100 })} onCommit={onCommit} />
          {([['flipX', 'Mirror left to right'], ['flipY', 'Upside down']] as const).map(([key, label]) => (
            <label key={key} className="ed-check">
              <input
                type="checkbox"
                checked={layout[key] ?? false}
                onChange={(e) => {
                  set({ [key]: e.target.checked });
                  onCommit();
                }}
              />
              {label}
            </label>
          ))}
        </>
      ) : (
        <p className="ed-hint">Use this for a small picture, a logo or a second video on an upper track.</p>
      )}
    </Section>
    {layout ? (
      <Section title="Shape and mixing" used={Boolean(effects.mask || effects.frame || effects.blend)}>
        <div className="ed-row">
          <span>Shape</span>
          <select
            className="ed-select"
            aria-label="Shape"
            value={MASKS.some((item) => item.id === effects.mask?.id) ? effects.mask!.id : ''}
            onChange={(e) =>
              choose(({ mask, ...all }) => (e.target.value ? { ...all, mask: { x: 0.5, y: 0.5, size: 0.9, ...mask, id: e.target.value } } : all))
            }
          >
            <option value="">Whole picture</option>
            {MASKS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
        {effects.mask ? (
          <>
            {effects.mask.id === 'half' ? null : (
              <SliderField label="Shape size" unit="%" min={5} max={200} step={1} value={percent(effects.mask.size)} origin={90} onPreview={(value) => shape({ size: value / 100 })} onCommit={onCommit} />
            )}
            <SliderField label="Shape across" unit="%" min={0} max={100} step={1} value={percent(effects.mask.x)} origin={50} onPreview={(value) => shape({ x: value / 100 })} onCommit={onCommit} />
            <SliderField label="Shape down" unit="%" min={0} max={100} step={1} value={percent(effects.mask.y)} origin={50} onPreview={(value) => shape({ y: value / 100 })} onCommit={onCommit} />
            <SliderField label="Soft edge" unit="%" min={0} max={100} step={1} value={percent(effects.mask.feather ?? 0)} origin={0} onPreview={(value) => shape({ feather: value / 100 })} onCommit={onCommit} />
            <label className="ed-check">
              <input
                type="checkbox"
                checked={effects.mask.invert ?? false}
                onChange={(e) => {
                  shape({ invert: e.target.checked });
                  onCommit();
                }}
              />
              Show what is outside the shape
            </label>
          </>
        ) : null}
        {effects.mask || effects.cutout ? null : (
          <SliderField label="Round corners" unit="%" min={0} max={100} step={1} value={percent(effects.frame?.corners ?? 0)} origin={0} onPreview={(value) => around({ corners: value / 100 })} onCommit={onCommit} />
        )}
        {/* The edge of the picture is not there any more when a person is cut out of it. */}
        {effects.cutout ? null : <SliderField label="Border" unit="%" min={0} max={20} step={1} value={percent(line?.width ?? 0)} origin={0} onPreview={(value) => around({ border: { color: line?.color ?? '#ffffff', width: value / 100 } })} onCommit={onCommit} />}
        {!effects.cutout && line && line.width > 0 ? <ColorField label="Border color" value={line.color} onPreview={(color) => around({ border: { ...line, color } })} onCommit={onCommit} /> : null}
        {effects.cutout ? null : <SliderField label="Shadow" unit="%" min={0} max={100} step={1} value={percent(effects.frame?.shadow ?? 0)} origin={0} onPreview={(value) => around({ shadow: value / 100 })} onCommit={onCommit} />}
        <div className="ed-row">
          <span>Mixing</span>
          <select
            className="ed-select"
            aria-label="Mixing"
            value={BLENDS.some((item) => item.id === effects.blend) ? effects.blend : ''}
            onChange={(e) => choose(({ blend: _blend, ...all }) => (e.target.value ? { ...all, blend: e.target.value } : all))}
          >
            <option value="">Normal</option>
            {BLENDS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      </Section>
    ) : null}
    <Section title="Keyframes" onReset={keyed ? () => choose((all) => withoutKeys(all, Math.min(now(), length))) : null}>
      <div className="cp-actions">
        <Button variant="secondary" disabled={moment === null || (!here && keys.length >= MOST_KEYS)} onClick={() => choose((all) => (here ? withoutKey(all, now()) : withKey(all, now())))}>
          {here ? 'Remove keyframe' : 'Add keyframe'}
        </Button>
        {keyed ? (
          <>
            <Button variant="secondary" disabled={!before} onClick={() => before && clock.seek(start + before.at)}>
              Previous
            </Button>
            <Button variant="secondary" disabled={!after} onClick={() => after && clock.seek(start + after.at)}>
              Next
            </Button>
          </>
        ) : null}
      </div>
      <p className="ed-hint">
        {moment === null
          ? 'Move the playhead onto this clip.'
          : keyed
            ? 'Move the playhead, then change the size, place or opacity above. The picture moves between the keyframes.'
            : effects.layout
              ? 'Add one here, move the playhead, then change the size, place or opacity.'
              : 'Makes the size, place and opacity change over time. The clip becomes a picture on top, without movement, blur or dark edges.'}
      </p>
    </Section>
    </>
  );
}

const seconds = (value: number) => Number(value.toFixed(1));

export function EffectFields({ effects, onPreview, onCommit, length, afterClip, onCopy, onPaste }: Fields & { onCopy: () => void; /** Null when nothing was copied. */ onPaste: (() => void) | null; length: number; /** Another clip ends where this one starts. */ afterClip: boolean }) {
  const { transitionIn, motion, layout } = effects;
  const longest = Math.min(5, seconds(length));
  const saved = clipLook(effects);
  const choose = (change: (now: ClipEffects) => ClipEffects) => {
    onPreview(change);
    onCommit();
  };
  const fade = (key: 'fadeInSeconds' | 'fadeOutSeconds') => (value: number) =>
    onPreview((now) => {
      const next = { ...now };
      if (value > 0) next[key] = value;
      else delete next[key];
      return next;
    });
  return (
    <>
      <Section title="Transition" used={transitionIn !== undefined}>
        <div className="ed-row">
          <span>At the start</span>
          <select
            className="ed-select"
            aria-label="Transition"
            value={transitionIn?.id ?? ''}
            onChange={(e) =>
              choose(({ transitionIn: before, ...now }) => (e.target.value ? { ...now, transitionIn: { id: e.target.value, seconds: before?.seconds ?? Math.min(0.5, longest) } } : now))
            }
          >
            <option value="">Plain cut</option>
            {TRANSITIONS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
        {transitionIn ? (
          <SliderField label="Length" unit="s" min={0.1} max={Math.max(0.2, longest)} step={0.1} value={seconds(transitionIn.seconds)} origin={0.1} onPreview={(value) => onPreview((now) => ({ ...now, transitionIn: { ...now.transitionIn!, seconds: value } }))} onCommit={onCommit} />
        ) : null}
        {transitionIn && !afterClip ? <p className="ed-hint">No clip touches the start of this one, so it comes in over black or the track below.</p> : null}
      </Section>
      <Section title="Fade" used={Boolean(effects.fadeInSeconds || effects.fadeOutSeconds)}>
        <SliderField label="Fade in" unit="s" min={0} max={longest} step={0.1} value={seconds(effects.fadeInSeconds ?? 0)} origin={0} onPreview={fade('fadeInSeconds')} onCommit={onCommit} />
        <SliderField label="Fade out" unit="s" min={0} max={longest} step={0.1} value={seconds(effects.fadeOutSeconds ?? 0)} origin={0} onPreview={fade('fadeOutSeconds')} onCommit={onCommit} />
      </Section>
      {layout ? (
        <Rest><p className="ed-hint">Zooms, pans and most picture effects are for clips that fill the frame, not for a picture on top.</p></Rest>
      ) : (
        <Section title="Movement" used={Boolean(motion)}>
          <div className="ed-row">
            <span>Movement</span>
            <select className="ed-select" aria-label="Movement" value={motion ?? ''} onChange={(e) => choose(({ motion: _motion, ...now }) => (e.target.value ? { ...now, motion: e.target.value } : now))}>
              <option value="">None</option>
              {MOTIONS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </Section>
      )}
      <MoveFields effects={effects} longest={longest} onPreview={onPreview} onCommit={onCommit} />
      <Section title="Picture effects" used={Boolean(effects.videoEffects?.some((item) => item.amount > 0))}>
        {VIDEO_EFFECTS.filter((item) => (layout ? worksOnTop(item.id) : !isKey(item.id))).map((item) => (
          <SliderField
            key={item.id}
            label={item.label}
            unit="%"
            min={0}
            max={100}
            step={1}
            value={percent(effects.videoEffects?.find((used) => used.id === item.id)?.amount ?? 0)}
            origin={0}
            onPreview={(value) => onPreview((now) => ({ ...now, videoEffects: [...(now.videoEffects?.filter((used) => used.id !== item.id) ?? []), { id: item.id, amount: value / 100 }] }))}
            onCommit={onCommit}
          />
        ))}
        {layout ? null : <p className="ed-hint">Green and blue screen are in the Effects shelf on the left. They turn the clip into a picture on top.</p>}
      </Section>
      <Rest>
      <div className="cp-actions">
        <Button variant="secondary" onClick={onCopy}>
          Copy look and effects
        </Button>
        <Button variant="secondary" disabled={!onPaste} onClick={() => onPaste?.()}>
          Paste
        </Button>
      </div>
      <SaveLook label="Save this look" look={saved && { kind: 'clip', effects: saved }} />
      </Rest>
    </>
  );
}
