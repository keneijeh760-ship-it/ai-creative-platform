import type { ClipCrop, ClipEffects, ClipView } from '@acp/contracts';
import { rationalToSeconds } from '@acp/contracts';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { cropToShape, dragCrop } from '../../../media-local/src/crop';
import type { LocalMediaAsset } from '../platform';
import { PictureChoice } from './CardShelf';
import { Section, SliderField } from './Inspector';
import { ColorField } from './TextStyleFields';

type Change = (change: (effects: ClipEffects) => ClipEffects) => void;
type Side = keyof ClipCrop;

const NONE: ClipCrop = { left: 0, top: 0, right: 0, bottom: 0 };
const ALL: Side[] = ['left', 'top', 'right', 'bottom'];
const HANDLES: Side[][] = [['left', 'top'], ['top'], ['top', 'right'], ['right'], ['right', 'bottom'], ['bottom'], ['left', 'bottom'], ['left']];
const SHAPES = [
  { label: 'Square', shape: 1 },
  { label: '9:16', shape: 9 / 16 },
  { label: '4:5', shape: 4 / 5 },
  { label: '16:9', shape: 16 / 9 },
];
const SIDES: { side: Side; label: string }[] = [
  { side: 'left', label: 'Cut from the left' },
  { side: 'right', label: 'Cut from the right' },
  { side: 'top', label: 'Cut from the top' },
  { side: 'bottom', label: 'Cut from the bottom' },
];

/** The whole picture with a box that can be dragged. The sliders do the same without a mouse. */
export function CropFields({ clip, asset, effects, onPreview, onCommit }: { clip: ClipView; asset: LocalMediaAsset; effects: ClipEffects; onPreview: Change; onCommit: () => void }) {
  const [open, setOpen] = useState(Boolean(effects.crop));
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const drag = useRef<{ x: number; y: number; crop: ClipCrop; sides: Side[] } | null>(null);
  const crop = effects.crop ?? NONE;
  const seconds = rationalToSeconds(clip.inPoint);
  useEffect(() => {
    if (video.current) video.current.currentTime = seconds + 0.05;
  }, [seconds, open]);

  const { width, height, previewUrl } = asset;
  if (!width || !height || !previewUrl) return null;
  const set = (next: ClipCrop) => onPreview((now) => ({ ...now, crop: next }));
  const choose = (next: ClipCrop) => {
    set(next);
    onCommit();
  };
  const grab = (sides: Side[]) => (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, crop, sides };
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const from = drag.current;
    if (!from) return;
    const { width: wide, height: high } = box.current!.getBoundingClientRect();
    set(dragCrop(from.crop, from.sides, (event.clientX - from.x) / wide, (event.clientY - from.y) / high));
  };
  const drop = () => {
    if (!drag.current) return;
    drag.current = null;
    onCommit();
  };
  const events = (sides: Side[]) => ({ onPointerDown: grab(sides), onPointerMove: move, onPointerUp: drop, onPointerCancel: drop });
  const percent = (value: number) => `${value * 100}%`;

  return (
    <Section title="Crop" onReset={effects.crop ? () => choose(NONE) : null}>
      {open ? (
        <>
          <div className="ed-crop" ref={box} style={{ aspectRatio: `${width} / ${height}`, width: `min(100%, ${(220 * width) / height}px)` }}>
            {asset.kind === 'IMAGE' ? (
              <img src={previewUrl} alt="" draggable={false} />
            ) : (
              <video ref={video} src={previewUrl} muted playsInline preload="auto" onLoadedMetadata={(event) => (event.currentTarget.currentTime = seconds + 0.05)} />
            )}
            <div className="ed-crop-box" data-testid="crop-box" style={{ left: percent(crop.left), top: percent(crop.top), right: percent(crop.right), bottom: percent(crop.bottom) }} {...events(ALL)}>
              {HANDLES.map((sides) => (
                <i key={sides.join('-')} data-handle={sides.join('-')} {...events(sides)} />
              ))}
            </div>
          </div>
          <p className="ed-hint">Drag the corners or sides. What is dark is left out.</p>
          <span className="ed-choice" role="group" aria-label="Crop to a shape">
            {SHAPES.map(({ label, shape }) => (
              <button key={label} type="button" onClick={() => choose(cropToShape({ width, height }, shape, { x: (1 + crop.left - crop.right) / 2, y: (1 + crop.top - crop.bottom) / 2 }))}>
                {label}
              </button>
            ))}
          </span>
          {SIDES.map(({ side, label }) => (
            <SliderField key={side} label={label} unit="%" min={0} max={95} step={1} value={Math.round(crop[side] * 100)} origin={0} onPreview={(value) => set(dragCrop({ ...crop, [side]: 0 }, [side], side === 'right' ? -value / 100 : value / 100, side === 'bottom' ? -value / 100 : value / 100))} onCommit={onCommit} />
          ))}
        </>
      ) : (
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
          Crop the picture
        </button>
      )}
    </Section>
  );
}

const DEFAULT_COLOR = '#ffffff';

/** What shows around a clip that does not fill the frame: nothing, itself but blurred, a color or a picture. */
export function BackgroundFields({ assets, effects, onPreview, onCommit }: { assets: LocalMediaAsset[]; effects: ClipEffects; onPreview: Change; onCommit: () => void }) {
  const { background } = effects;
  const blurred = effects.videoEffects?.some((effect) => effect.id === 'backdrop' && effect.amount > 0);
  const chosen = blurred ? 'blur' : !background ? 'black' : 'color' in background ? 'color' : 'picture';
  const pictures = assets.filter((asset) => asset.kind === 'IMAGE' && asset.bindingStatus === 'available');
  const save = (next: ClipEffects['background'], blur = false) => {
    onPreview(({ background: _background, videoEffects, ...rest }) => {
      const others = (videoEffects ?? []).filter((effect) => effect.id !== 'backdrop');
      return { ...rest, videoEffects: blur ? [...others, { id: 'backdrop', amount: 0.5 }] : others, ...(next ? { background: next } : {}) };
    });
  };
  const choose = (...change: Parameters<typeof save>) => {
    save(...change);
    onCommit();
  };
  return (
    <Section title="Background" onReset={chosen === 'black' ? null : () => choose(undefined)}>
      <div className="ed-row">
        <span>Around the picture</span>
        <select
          className="ed-select"
          aria-label="Around the picture"
          value={chosen}
          onChange={(event) => {
            const kind = event.target.value;
            choose(kind === 'color' ? { color: DEFAULT_COLOR } : kind === 'picture' && pictures[0] ? { assetId: pictures[0].id } : undefined, kind === 'blur');
          }}
        >
          <option value="black">Black</option>
          <option value="blur">The clip, blurred</option>
          <option value="color">A color</option>
          <option value="picture" disabled={pictures.length === 0}>
            {pictures.length === 0 ? 'A picture (import one first)' : 'A picture'}
          </option>
        </select>
      </div>
      {chosen === 'color' && background && 'color' in background ? (
        <ColorField label="Background color" value={background.color} onPreview={(color) => save({ color })} onCommit={onCommit} />
      ) : null}
      {chosen === 'picture' && background && 'assetId' in background ? (
        <div className="ed-stickers ed-grid-choice">
          {pictures.map((asset) => (
            <PictureChoice key={asset.id} asset={asset} where="background" place={asset.id === background.assetId ? 1 : 0} onToggle={() => choose({ assetId: asset.id })} />
          ))}
        </div>
      ) : null}
      <p className="ed-hint">This shows wherever the clip does not fill the frame.</p>
    </Section>
  );
}
