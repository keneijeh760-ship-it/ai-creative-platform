import type { TextStyle } from '@acp/contracts';
import { type CSSProperties, useEffect, useId, useRef } from 'react';
import { canCutOut,captionLayout, type CaptionStyle, drawnLook, TEXT_ANIMATIONS, textFont } from '../../../media-local/src/frame-layout';
import { loadCaptionFonts } from '../captionFonts';
import { FreeFonts } from '../project/FreeFonts';
import { useBrandColors, useBrandFonts } from '../project/useStyle';
import { SliderField } from './Inspector';
import { SWATCHES } from './textPresets';

/** Loads the font of a sample when the sample comes into view, because all of them together are several megabytes. */
export function useFontsInView<T extends HTMLElement>(count = 0): React.RefObject<T | null> {
  const list = useRef<T>(null);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      const families = entries.filter((entry) => entry.isIntersecting).map((entry) => (entry.target as HTMLElement).dataset.family!);
      if (families.length > 0) void loadCaptionFonts(document.fonts, families).catch(() => undefined);
    });
    for (const node of list.current?.querySelectorAll('[data-family]') ?? []) observer.observe(node);
    return () => observer.disconnect();
    // A font that is added gets a row of its own.
  }, [count]);
  return list;
}

const COMMIT_DELAY = 400;

export function ColorField({ label, value, onPreview, onCommit }: { label: string; value: string; onPreview: (color: string) => void; onCommit: () => void }) {
  const id = useId();
  const swatches = useBrandColors(SWATCHES);
  const timer = useRef<number | null>(null);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  const flush = () => {
    if (timer.current === null) return;
    window.clearTimeout(timer.current);
    timer.current = null;
    commit.current();
  };
  const last = useRef(flush);
  last.current = flush;
  useEffect(() => () => last.current(), []);
  return (
    <div className="ed-color">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="color"
        value={value}
        onChange={(e) => {
          // The colour window of the system has no moment of release.
          onPreview(e.target.value);
          if (timer.current !== null) window.clearTimeout(timer.current);
          timer.current = window.setTimeout(flush, COMMIT_DELAY);
        }}
        onBlur={flush}
      />
      <span role="group" aria-label={`${label} choices`}>
        {swatches.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={`${label} ${color}`}
            aria-pressed={value.toLowerCase() === color}
            style={{ '--swatch': color } as CSSProperties}
            onClick={() => {
              onPreview(color);
              commit.current();
            }}
          />
        ))}
      </span>
    </div>
  );
}

const FRAME = { width: 1920, height: 1080 };

/** Font, colours, size and movement of text. Used for titles and for captions. */
export function TextStyleFields({
  style,
  preset,
  timed = false,
  onPreview,
  onCommit,
  children,
}: {
  style: TextStyle;
  preset: CaptionStyle;
  /** The text is what somebody says. */
  timed?: boolean;
  onPreview: (style: TextStyle) => void;
  onCommit: () => void;
  children?: React.ReactNode;
}) {
  const choices = useBrandFonts();
  const fonts = useFontsInView<HTMLDivElement>(choices.length);
  const id = useId();
  const layout = captionLayout(preset, FRAME, style);
  /** A control for something that is not drawn together with the rest is not shown. */
  const drawn = drawnLook(style);
  const plain = !drawn.cutout && !style.curve;
  const set = (part: Partial<TextStyle>) => {
    const next: TextStyle = { ...style, ...part };
    for (const key of Object.keys(next) as (keyof TextStyle)[]) if (next[key] === undefined) delete next[key];
    onPreview(next);
  };
  const setNow = (part: Partial<TextStyle>) => {
    set(part);
    onCommit();
  };
  return (
    <>
      <div ref={fonts} className="ed-fonts" role="group" aria-label="Font">
        {choices.map((font) => (
          <button
            key={font.id}
            type="button"
            data-family={font.family}
            aria-pressed={textFont(style.font, preset).id === font.id}
            style={{ fontFamily: `"${font.family}"`, fontWeight: font.weight }}
            onClick={() => setNow({ font: font.id })}
          >
            {font.label}
          </button>
        ))}
      </div>
      <FreeFonts onPick={(font) => setNow({ font })} />
      <SliderField label="Size" unit="%" min={40} max={400} step={5} value={Math.round((style.size ?? 1) * 100)} origin={100} onPreview={(value) => set({ size: value / 100 })} onCommit={onCommit} />
      {style.cutout ? null : <ColorField label="Text color" value={layout.color} onPreview={(color) => set({ color })} onCommit={onCommit} />}
      {plain ? (
        <label className="ed-check">
          <input type="checkbox" checked={style.gradient !== undefined} onChange={(e) => setNow({ gradient: e.target.checked ? '#e0218a' : undefined })} />
          Change to a second color
        </label>
      ) : null}
      {plain && style.gradient ? <ColorField label="Second color" value={style.gradient} onPreview={(gradient) => set({ gradient })} onCommit={onCommit} /> : null}
      {layout.box ? null : (
        <>
          <ColorField label="Outline color" value={layout.outlineColor} onPreview={(color) => set({ outline: { width: style.outline?.width ?? 1, color } })} onCommit={onCommit} />
          <SliderField
            label="Outline"
            unit="%"
            min={0}
            max={400}
            step={10}
            value={Math.round((style.outline?.width ?? 1) * 100)}
            origin={100}
            onPreview={(value) => set({ outline: { color: layout.outlineColor, width: value / 100 } })}
            onCommit={onCommit}
          />
        </>
      )}
      {plain && !layout.box ? (
        <label className="ed-check">
          <input type="checkbox" checked={style.glow !== undefined} onChange={(e) => setNow({ glow: e.target.checked ? '#e0218a' : undefined })} />
          Glow
        </label>
      ) : null}
      {plain && !layout.box && style.glow ? <ColorField label="Glow color" value={style.glow} onPreview={(glow) => set({ glow })} onCommit={onCommit} /> : null}
      <SliderField
        label="Letter spacing"
        unit="%"
        min={-10}
        max={100}
        step={1}
        value={Math.round((style.spacing ?? 0) * 100)}
        origin={0}
        onPreview={(value) => set({ spacing: value === 0 ? undefined : value / 100 })}
        onCommit={onCommit}
      />
      {drawn.curve ? null : (
        <SliderField label="Tilt" unit="°" min={-180} max={180} step={1} value={Math.round(style.angle ?? 0)} origin={0} onPreview={(value) => set({ angle: value === 0 ? undefined : value })} onCommit={onCommit} />
      )}
      {style.cutout ? null : (
        <SliderField label="Bend" unit="°" min={-180} max={180} step={5} value={Math.round(style.curve ?? 0)} origin={0} onPreview={(value) => set({ curve: value === 0 ? undefined : value })} onCommit={onCommit} />
      )}
      {style.cutout || canCutOut(style.font) ? (
        <label className="ed-check">
          <input
            type="checkbox"
            checked={style.cutout ?? false}
            onChange={(e) => setNow({ cutout: e.target.checked || undefined, curve: undefined, ...(e.target.checked && !style.box ? { box: { color: '#ffffff', opacity: 1 } } : {}) })}
          />
          Show the video through the letters
        </label>
      ) : null}
      {plain ? (
        <label className="ed-check">
          <input type="checkbox" checked={layout.box !== null} onChange={(e) => setNow({ box: e.target.checked ? { color: '#111111', opacity: 0.85 } : undefined })} />
          Box behind the text
        </label>
      ) : null}
      {style.box && !drawn.curve ? (
        <>
          <ColorField label="Box color" value={style.box.color} onPreview={(color) => set({ box: { opacity: style.box!.opacity, color } })} onCommit={onCommit} />
          <SliderField
            label="Box strength"
            unit="%"
            min={0}
            max={100}
            step={5}
            value={Math.round(style.box.opacity * 100)}
            origin={0}
            onPreview={(value) => set({ box: { color: style.box!.color, opacity: value / 100 } })}
            onCommit={onCommit}
          />
        </>
      ) : null}
      {style.cutout ? null : (
        <label className="ed-check">
          <input type="checkbox" checked={style.highlight !== undefined} onChange={(e) => setNow({ highlight: e.target.checked ? '#ffe14d' : undefined })} />
          Color each word as it is said
        </label>
      )}
      {style.highlight && !style.cutout ? <ColorField label="Word color" value={style.highlight} onPreview={(highlight) => set({ highlight })} onCommit={onCommit} /> : null}
      {plain ? (
        <label className="ed-check">
          <input type="checkbox" checked={style.highlightBox !== undefined} onChange={(e) => setNow({ highlightBox: e.target.checked ? '#e0218a' : undefined })} />
          Put a box behind each word as it is said
        </label>
      ) : null}
      {plain && style.highlightBox ? <ColorField label="Word box color" value={style.highlightBox} onPreview={(highlightBox) => set({ highlightBox })} onCommit={onCommit} /> : null}
      {timed ? (
        <div className="ed-row">
          <label htmlFor={`${id}-shown`}>Words at a time</label>
          <select id={`${id}-shown`} className="ed-select" value={style.wordsShown ?? ''} onChange={(e) => setNow({ wordsShown: Number(e.target.value) || undefined })}>
            <option value="">Whole caption</option>
            {[1, 2, 3, 4].map((count) => (
              <option key={count} value={count}>
                {count === 1 ? 'One word' : `${count} words`}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <label className="ed-check">
        <input type="checkbox" checked={style.upperCase ?? false} onChange={(e) => setNow({ upperCase: e.target.checked || undefined })} />
        All capitals
      </label>
      <div className="ed-row">
        <label htmlFor={`${id}-animation`}>Animation</label>
        <select id={`${id}-animation`} className="ed-select" value={drawn.animation ?? ''} onChange={(e) => setNow({ animation: e.target.value || undefined })}>
          <option value="">None</option>
          {TEXT_ANIMATIONS.filter((item) => plain || item.id === 'fade').map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      {children}
    </>
  );
}

export function PositionFields({ style, onPreview, onCommit }: { style: TextStyle; onPreview: (style: TextStyle) => void; onCommit: () => void }) {
  const at = style.position ?? { x: 0.5, y: 0.5 };
  const set = (part: Partial<typeof at>) => onPreview({ ...style, position: { ...at, ...part } });
  return (
    <>
      <div className="ed-row">
        <span>Place</span>
        <span className="ed-choice" role="group" aria-label="Place">
          {(
            [
              ['Top', 0.15],
              ['Middle', 0.5],
              ['Bottom', 0.8],
            ] as const
          ).map(([label, y]) => (
            <button
              key={label}
              type="button"
              aria-pressed={at.x === 0.5 && at.y === y}
              onClick={() => {
                set({ x: 0.5, y });
                onCommit();
              }}
            >
              {label}
            </button>
          ))}
        </span>
      </div>
      <SliderField label="Across" unit="%" min={0} max={100} step={1} value={Math.round(at.x * 100)} origin={50} onPreview={(value) => set({ x: value / 100 })} onCommit={onCommit} />
      <SliderField label="Down" unit="%" min={0} max={100} step={1} value={Math.round(at.y * 100)} origin={50} onPreview={(value) => set({ y: value / 100 })} onCommit={onCommit} />
    </>
  );
}
