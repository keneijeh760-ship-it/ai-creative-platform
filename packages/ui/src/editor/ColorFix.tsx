import { type ClipEffects, clipSpeed, type ClipView, rationalToSeconds } from '@acp/contracts';
import { type PointerEvent as ReactPointerEvent, useId, useState } from 'react';
import { curveAt, CURVE_POINTS, type CurveId, CURVES, PLAIN_CURVE } from '../../../media-local/src/tone';
import { Button } from '../components/primitives';
import type { LocalMediaAsset } from '../platform';
import { clipStart, type CompositionView } from './composition';
import { Section, SliderField } from './Inspector';
import { corrected, graded, matched, withColors } from './matchColor';
import { frameAt, type FilmFrame, useFilmFrames } from './mediaArtwork';

const percent = (value: number) => Math.round(value * 100);
const WIDTH = 240;
const HEIGHT = 120;

interface Fields {
  effects: ClipEffects;
  onPreview: (change: (effects: ClipEffects) => ClipEffects) => void;
  onCommit: () => void;
}

/** Three small pictures of a clip, from its start, middle and end. */
function picturesOf(clip: ClipView | null, asset: LocalMediaAsset | null, frames: FilmFrame[]): string[] {
  if (!clip || !asset) return [];
  if (asset.kind === 'IMAGE') return [asset.previewUrl];
  const [from, seconds] = [rationalToSeconds(clip.inPoint), rationalToSeconds(clip.duration) * clipSpeed(clip)];
  return [...new Set([0.15, 0.5, 0.85].flatMap((share) => frameAt(frames, from + seconds * share)?.url ?? []))];
}

async function pixelsOf(urls: string[]): Promise<number[]> {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: 16, height: 9 });
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  const found: number[] = [];
  for (const url of urls) {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = url;
    await image.decode();
    pen.clearRect(0, 0, 16, 9);
    pen.drawImage(image, 0, 0, 16, 9);
    const { data } = pen.getImageData(0, 0, 16, 9);
    // What is see-through says nothing about the color.
    for (let at = 0; at < data.length; at += 4) if (data[at + 3]! > 200) found.push(data[at]! / 255, data[at + 1]! / 255, data[at + 2]! / 255);
  }
  return found;
}

export function ColorFix({ composition, assets, clip, asset, effects, onPreview, onCommit }: Fields & { composition: CompositionView; assets: LocalMediaAsset[]; clip: ClipView; asset: LocalMediaAsset | null }) {
  const [otherId, setOtherId] = useState('');
  const [note, setNote] = useState('');
  const others = composition.tracks
    .filter((track) => track.kind === 'VIDEO')
    .flatMap((track) => track.clips)
    .filter((item) => item.id !== clip.id)
    .sort((a, b) => clipStart(a) - clipStart(b));
  const other = others.find((item) => item.id === otherId) ?? null;
  const otherAsset = assets.find((item) => item.id === other?.assetId) ?? null;
  const own = useFilmFrames(asset);
  const theirs = useFilmFrames(otherAsset);
  const nameOf = (item: ClipView) => assets.find((found) => found.id === item.assetId)?.fileName ?? item.label ?? 'Clip';

  const run = async (match: boolean) => {
    setNote('');
    try {
      const pixels = await pixelsOf(picturesOf(clip, asset, own.frames));
      const wanted = match ? await pixelsOf(picturesOf(other, otherAsset, theirs.frames)) : [];
      if (pixels.length === 0 || (match && wanted.length === 0)) return setNote('The pictures of this clip are not ready yet. Try again in a moment.');
      const made = match ? matched(pixels, graded(wanted, other!.effects ?? {})) : corrected(pixels);
      if (!made.color && !made.look) return setNote('This clip looks fine as it is.');
      onPreview((now) => withColors(now, made, !match));
      onCommit();
      setNote(match ? `Matched to ${nameOf(other!)}. Fine-tune it below.` : 'Corrected. Fine-tune it below.');
    } catch {
      setNote('The pictures of this clip could not be read.');
    }
  };

  return (
    <Section title="Correct color">
      <div className="cp-actions">
        <Button variant="secondary" disabled={!asset || own.loading} onClick={() => void run(false)}>
          Correct automatically
        </Button>
      </div>
      {others.length > 0 ? (
        <>
          <div className="ed-row">
            <span>Match a clip</span>
            <select className="ed-select" aria-label="Clip to match" value={other?.id ?? ''} onChange={(e) => setOtherId(e.target.value)}>
              <option value="">Choose a clip</option>
              {others.map((item) => (
                <option key={item.id} value={item.id}>
                  {nameOf(item)} ({clipStart(item).toFixed(1)} s)
                </option>
              ))}
            </select>
          </div>
          {other ? (
            <div className="cp-actions">
              <Button variant="secondary" disabled={!asset || own.loading || theirs.loading} onClick={() => void run(true)}>
                Match its color
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
      <p className="ed-hint" role="status">
        {note}
      </p>
    </Section>
  );
}

type Look = NonNullable<ClipEffects['look']>;
const without = (now: ClipEffects, ...keys: (keyof Look)[]): ClipEffects => ({ ...now, look: Object.fromEntries(Object.entries(now.look ?? {}).filter(([key]) => !keys.includes(key as keyof Look))) });

export function LightFields({ effects, onPreview, onCommit }: Fields) {
  const { look } = effects;
  const changed = Boolean(look?.exposure || look?.highlights || look?.shadows);
  return (
    <Section
      title="Light"
      onReset={
        changed
          ? () => {
              onPreview((now) => without(now, 'exposure', 'highlights', 'shadows'));
              onCommit();
            }
          : null
      }
    >
      {([['exposure', 'Exposure'], ['highlights', 'Highlights'], ['shadows', 'Shadows']] as const).map(([key, label]) => (
        <SliderField key={key} label={label} min={-100} max={100} step={1} value={percent(look?.[key] ?? 0)} origin={0} onPreview={(value) => onPreview((now) => ({ ...now, look: { ...now.look, [key]: value / 100 } }))} onCommit={onCommit} />
      ))}
    </Section>
  );
}

export function CurveFields({ effects, onPreview, onCommit }: Fields) {
  const id = useId();
  const [channel, setChannel] = useState<CurveId>('all');
  const [index, setIndex] = useState(2);
  const curves = effects.look?.curves;
  const curve = curves?.[channel] ?? PLAIN_CURVE;
  const set = (at: number, value: number) =>
    onPreview((now) => {
      const next = [...(now.look?.curves?.[channel] ?? PLAIN_CURVE)];
      next[at] = Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;
      const { [channel]: _old, ...rest } = now.look?.curves ?? {};
      const plain = next.every((y, i) => y === PLAIN_CURVE[i]);
      const all = plain ? rest : { ...rest, [channel]: next };
      return Object.keys(all).length > 0 ? { ...now, look: { ...now.look, curves: all } } : without(now, 'curves');
    });
  const placeOf = (event: ReactPointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width, y: 1 - (event.clientY - box.top) / box.height };
  };
  const path = Array.from({ length: 41 }, (_, i) => `${i ? 'L' : 'M'}${(i / 40) * WIDTH} ${(1 - curveAt(curve, i / 40)) * HEIGHT}`).join(' ');
  return (
    <Section
      title="Curves"
      onReset={
        curves
          ? () => {
              onPreview((now) => without(now, 'curves'));
              onCommit();
            }
          : null
      }
    >
      <div className="ed-curve">
        <span className="ed-choice" role="group" aria-label="Colors of the curve">
          {CURVES.map((item) => (
            <button key={item.id} type="button" aria-pressed={item.id === channel} onClick={() => setChannel(item.id)}>
              {item.label}
            </button>
          ))}
        </span>
        <svg
          className="ed-curve-graph"
          data-testid="color-curve"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          aria-hidden="true"
          onPointerDown={(event) => {
            // The inspector turns everything off for a locked track, but not a drawing.
            if (event.currentTarget.closest('fieldset:disabled')) return;
            const { x, y } = placeOf(event);
            const at = Math.min(CURVE_POINTS - 1, Math.max(0, Math.round(x * (CURVE_POINTS - 1))));
            event.currentTarget.setPointerCapture(event.pointerId);
            setIndex(at);
            set(at, y);
          }}
          onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && set(index, placeOf(event).y)}
          onLostPointerCapture={onCommit}
        >
          <line x1={0} y1={HEIGHT} x2={WIDTH} y2={0} />
          <path d={path} />
          {curve.map((y, i) => (
            <circle key={i} className={i === index ? 'on' : undefined} cx={(i / (CURVE_POINTS - 1)) * WIDTH} cy={(1 - y) * HEIGHT} r={i === index ? 6 : 4.5} />
          ))}
        </svg>
        <div className="ed-row">
          <span id={id}>Part</span>
          <select className="ed-select" aria-labelledby={id} value={index} onChange={(e) => setIndex(Number(e.target.value))}>
            {['Black', 'Dark', 'Middle', 'Light', 'White'].map((label, i) => (
              <option key={label} value={i}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <SliderField label="Level" unit="%" min={0} max={100} step={1} value={percent(curve[index]!)} origin={percent(PLAIN_CURVE[index]!)} onPreview={(value) => set(index, value / 100)} onCommit={onCommit} />
      </div>
    </Section>
  );
}
