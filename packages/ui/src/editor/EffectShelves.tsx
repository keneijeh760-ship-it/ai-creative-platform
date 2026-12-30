import { type CSSProperties, memo, type ReactNode, useId, useMemo } from 'react';
import { TEXT_FONTS, textFont } from '../../../media-local/src/frame-layout';
import {
  dipAt,
  FILTERS,
  isKey,
  lookMatrix,
  type Motion,
  motionAt,
  MOTIONS,
  type Placement,
  placeAt,
  svgMatrix,
  type Transition,
  TRANSITIONS,
  VIDEO_EFFECTS,
} from '../../../media-local/src/visual-effects';
import { Button } from '../components/primitives';
import type { LocalMediaAsset } from '../platform';
import { frameAt, useFilmFrames } from './mediaArtwork';
import { TEMPLATES } from './templates';
import { TITLE_PRESETS } from './textPresets';
import { useFontsInView } from './TextStyleFields';
import type { Visuals } from './useVisuals';
import { rationalToSeconds } from '@acp/contracts';

export type EffectShelf = 'templates' | 'text' | 'filters' | 'transitions' | 'effects';

export const EffectShelves = memo(function EffectShelves({ shelf, visuals, assets }: { shelf: EffectShelf; visuals: Visuals; assets: LocalMediaAsset[] }) {
  if (shelf === 'text') return <TextShelf visuals={visuals} />;
  if (shelf === 'templates') return <TemplateShelf visuals={visuals} />;
  return <PictureShelf shelf={shelf} visuals={visuals} assets={assets} />;
});

function TextShelf({ visuals }: { visuals: Visuals }) {
  const samples = useFontsInView<HTMLUListElement>();
  return (
    <div className="ed-media-scroll ed-shelf">
      <p className="ed-hint">Select a style to put text at the playhead. Change its words, font and color on the right.</p>
      <ul ref={samples} className="ed-text-list">
        {TITLE_PRESETS.map(({ id, label, text, style }) => {
          const font = textFont(style.font);
          return (
            <li key={id}>
              <button type="button" data-family={font.family} aria-label={`Add ${label}`} onClick={() => void visuals.addTitle(text, style)}>
                <span
                  className="ed-text-sample"
                  style={
                    {
                      fontFamily: `"${font.family}"`,
                      fontWeight: font.weight,
                      color: style.cutout ? '#111' : (style.color ?? '#fff'),
                      textTransform: style.upperCase ? 'uppercase' : undefined,
                      '--edge': style.box ? 'transparent' : (style.outline?.color ?? '#000'),
                      '--box': style.box?.color ?? 'transparent',
                    } as CSSProperties
                  }
                >
                  <span>{text}</span>
                </span>
                <span>{label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {visuals.titles.length > 0 ? (
        <section aria-label="Text on the video">
          <h3>On the video</h3>
          <ul className="ed-title-list">
            {[...visuals.titles]
              .sort((a, b) => a.startSeconds - b.startSeconds)
              .map((title) => (
                <li key={title.id}>
                  <button type="button" aria-pressed={visuals.title?.id === title.id} onClick={() => visuals.selectTitle(title.id)}>
                    {title.text}
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ) : null}
      <p className="ed-hint">There are {TEXT_FONTS.length} fonts to choose from. A letter that a font lacks comes from one that looks like it.</p>
    </div>
  );
}

function TemplateShelf({ visuals }: { visuals: Visuals }) {
  const samples = useFontsInView<HTMLUListElement>();
  return (
    <div className="ed-media-scroll ed-shelf">
      <p className="ed-hint">Gives your whole video one style: colors, movement, cuts and words. Your clips, sound and own text stay. Change any part afterwards.</p>
      <ul ref={samples} className="ed-template-list">
        {TEMPLATES.map((template) => {
          const { text, style } = template.texts[0]!;
          const font = textFont(style.font);
          return (
            <li key={template.id}>
              <button type="button" data-family={font.family} aria-label={`Use ${template.label}`} onClick={() => void visuals.applyTemplate(template)}>
                <span
                  className="ed-text-sample"
                  style={
                    {
                      fontFamily: `"${font.family}"`,
                      fontWeight: font.weight,
                      color: style.color ?? '#fff',
                      textTransform: style.upperCase ? 'uppercase' : undefined,
                      '--edge': style.box ? 'transparent' : (style.outline?.color ?? '#000'),
                      '--box': style.box?.color ?? 'transparent',
                    } as CSSProperties
                  }
                >
                  <span>{text}</span>
                </span>
                <strong>{template.label}</strong>
                <span>{template.about}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PictureShelf({ shelf, visuals, assets }: { shelf: Exclude<EffectShelf, 'text' | 'templates'>; visuals: Visuals; assets: LocalMediaAsset[] }) {
  const id = useId();
  const clip = visuals.shown;
  const asset = assets.find((item) => item.id === clip?.assetId) ?? assets.find((item) => item.kind !== 'AUDIO' && item.bindingStatus === 'available') ?? null;
  const { frames } = useFilmFrames(asset);
  const picture = asset?.kind === 'IMAGE' ? asset.previewUrl : (frameAt(frames, (clip ? rationalToSeconds(clip.inPoint) : 0) + 1)?.url ?? null);
  const effects = clip?.effects;
  const image = picture ? <img src={picture} alt="" draggable={false} /> : null;

  if (shelf === 'filters') {
    const current = effects?.look?.id ?? null;
    return (
      <div className="ed-media-scroll ed-shelf">
        <p className="ed-hint">Goes on the selected clip, or on the one at the playhead. Set its strength on the right.</p>
        <svg width="0" height="0" aria-hidden="true" className="ed-looks">
          {FILTERS.map((item) => (
            <filter key={item.id} id={`${id}-${item.id}`} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
              <feColorMatrix type="matrix" values={svgMatrix(lookMatrix({ id: item.id })!)} />
            </filter>
          ))}
        </svg>
        <Group title="Filter">
          <Tile label="No filter" pressed={clip !== null && !current} onClick={() => void visuals.setFilter(null, 'chosen')}>
            {image}
          </Tile>
        </Group>
        {[...new Set(FILTERS.map((item) => item.group))].map((group) => (
          <Group key={group} title={group}>
            {FILTERS.filter((item) => item.group === group).map((item) => (
              <Tile key={item.id} label={item.label} pressed={current === item.id} style={{ filter: `url("#${id}-${item.id}")` }} onClick={() => void visuals.setFilter(item.id, 'chosen')}>
                {image}
              </Tile>
            ))}
          </Group>
        ))}
        <Button variant="secondary" disabled={!clip} onClick={() => void visuals.setFilter(current, 'all')}>
          Use this filter on every clip
        </Button>
      </div>
    );
  }
  if (shelf === 'transitions') {
    const current = effects?.transitionIn?.id ?? null;
    return (
      <div className="ed-media-scroll ed-shelf">
        <p className="ed-hint">Goes at the start of the selected clip, or on the cut nearest to the playhead.</p>
        <Group title="Transition">
          <Tile label="Plain cut" pressed={clip !== null && !current} onClick={() => void visuals.setTransition(null, 'chosen')} />
        </Group>
        {[...new Set(TRANSITIONS.map((item) => item.group))].map((group) => (
          <Group key={group} title={group}>
            {TRANSITIONS.filter((item) => item.group === group).map((item) => (
              <TransitionTile key={item.id} transition={item} pressed={current === item.id} onClick={() => void visuals.setTransition(item.id, 'chosen')} />
            ))}
          </Group>
        ))}
        <Button variant="secondary" disabled={!clip} onClick={() => void visuals.setTransition(current, 'all')}>
          Use this one on every cut
        </Button>
      </div>
    );
  }
  return (
    <div className="ed-media-scroll ed-shelf">
      <p className="ed-hint">Goes on the selected clip, or on the one at the playhead.</p>
      <Group title="Picture">
        {VIDEO_EFFECTS.map((item) => (
          <Tile key={item.id} label={item.label} pressed={effects?.videoEffects?.some((used) => used.id === item.id) ?? false} sample={item.id} onClick={() => void visuals.toggleEffect(item.id)}>
            {isKey(item.id) ? null : image}
          </Tile>
        ))}
      </Group>
      <Group title="Movement">
        <Tile label="Still" pressed={clip !== null && !effects?.motion} onClick={() => void visuals.setMotion(null, 'chosen')}>
          {image}
        </Tile>
        {MOTIONS.map((motion) => (
          <MotionTile key={motion.id} motion={motion} pressed={effects?.motion === motion.id} onClick={() => void visuals.setMotion(motion.id, 'chosen')}>
            {image}
          </MotionTile>
        ))}
      </Group>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3>{title}</h3>
      <div className="ed-look-list">{children}</div>
    </section>
  );
}

function Tile({
  label,
  pressed,
  style,
  sample,
  onClick,
  onPlay,
  children,
}: {
  label: string;
  pressed: boolean;
  style?: CSSProperties;
  sample?: string;
  onClick: () => void;
  onPlay?: (frame: Element) => void;
  children?: ReactNode;
}) {
  const play = (e: { currentTarget: Element }) => {
    const frame = e.currentTarget.querySelector('.ed-look-frame');
    if (frame && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) onPlay?.(frame);
  };
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick} onPointerEnter={play} onFocus={play}>
      <span className="ed-look-frame" data-sample={sample} style={style}>
        {children}
      </span>
      <span>{label}</span>
    </button>
  );
}

const STEPS = Array.from({ length: 21 }, (_, i) => i / 20);
const transformOf = ({ x, y, scale }: Pick<Placement, 'x' | 'y' | 'scale'>) => `translate(${x * 100}%, ${y * 100}%) scale(${scale})`;

function keyframes(places: Placement[]): Keyframe[] {
  return places.map((place) => ({
    transform: transformOf(place),
    opacity: place.opacity,
    clipPath: place.hidden ? `inset(${[place.hidden.top, place.hidden.right, place.hidden.bottom, place.hidden.left].map((share) => `${share * 100}%`).join(' ')})` : 'none',
  }));
}

/** A small picture of the middle of the transition. It plays under the pointer, with the numbers of the real one. */
function TransitionTile({ transition, pressed, onClick }: { transition: Transition; pressed: boolean; onClick: () => void }) {
  const parts = useMemo(() => {
    const { incoming, outgoing = {}, dip } = transition;
    const now = keyframes(STEPS.map((p) => (dip ? { ...placeAt({}, p), opacity: dipAt(p).switched ? 1 : 0 } : placeAt(incoming, p))));
    return { before: keyframes(STEPS.map((p) => placeAt(outgoing, p))), now, dip: STEPS.map((p) => ({ opacity: dip ? dipAt(p).opacity : 0 })) };
  }, [transition]);
  const rest = 9;
  const still = (frames: Keyframe[]) => frames[rest] as CSSProperties;
  return (
    <Tile
      label={transition.label}
      pressed={pressed}
      onClick={onClick}
      onPlay={(frame) => {
        const timing = { duration: 900, easing: 'linear' };
        [parts.before, parts.now, parts.dip].forEach((frames, i) => frame.children[i]?.animate(frames, timing));
      }}
    >
      <i className="is-before" style={still(parts.before)} />
      <i className="is-now" style={still(parts.now)} />
      <i style={{ ...still(parts.dip), background: transition.dip }} />
    </Tile>
  );
}

function MotionTile({ motion, pressed, onClick, children }: { motion: Motion; pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Tile
      label={motion.label}
      pressed={pressed}
      onClick={onClick}
      onPlay={(frame) =>
        frame.firstElementChild?.animate(
          Array.from({ length: 61 }, (_, i) => ({ transform: transformOf(motionAt(motion, i / 30, 2)) })),
          { duration: 2000, easing: 'linear' },
        )
      }
    >
      {children}
    </Tile>
  );
}
