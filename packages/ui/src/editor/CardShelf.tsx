import { useEffect, useRef, useState } from 'react';
import { textFont } from '../../../media-local/src/frame-layout';
import { loadCaptionFonts } from '../captionFonts';
import { Button } from '../components/primitives';
import type { LocalMediaAsset } from '../platform';
import { paintGraphic } from './graphicPainter';
import { CARD_PRESETS, type GraphicPreset, MARK_PRESETS } from './graphicPresets';
import { frameAt, useFilmFrames } from './mediaArtwork';
import { MOST_IN_GRID } from './photoGrid';
import type { Visuals } from './useVisuals';

const FRAME = { width: 1920, height: 1080 };

/** The preset as it will look on the video. It plays once while the pointer is on it. */
function Sample({ preset, zoom }: { preset: GraphicPreset; zoom: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = canvas.current!;
    const context = node.getContext('2d');
    const button = node.closest('button')!;
    if (!context) return;
    const width = 240;
    node.width = width;
    node.height = 110;
    const title = { startSeconds: 0, durationSeconds: preset.seconds, text: preset.text, style: { ...preset.style, size: zoom, position: { x: 0.5, y: 0.5 } }, graphic: preset.graphic };
    let request = 0;
    const draw = (seconds: number) => {
      context.clearRect(0, 0, node.width, node.height);
      context.save();
      context.translate(0, (node.height - (width * FRAME.height) / FRAME.width) / 2);
      paintGraphic(context, title, FRAME, width, seconds);
      context.restore();
    };
    const rest = preset.seconds - 0.3;
    const play = () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const began = performance.now();
      const step = () => {
        const seconds = (performance.now() - began) / 1000;
        draw(Math.min(rest, seconds));
        if (seconds < rest) request = requestAnimationFrame(step);
      };
      cancelAnimationFrame(request);
      request = requestAnimationFrame(step);
    };
    const stop = () => {
      cancelAnimationFrame(request);
      draw(rest);
    };
    draw(rest);
    void loadCaptionFonts(document.fonts, [textFont(preset.style.font).family]).then(() => draw(rest), () => undefined);
    button.addEventListener('pointerenter', play);
    button.addEventListener('pointerleave', stop);
    return () => {
      cancelAnimationFrame(request);
      button.removeEventListener('pointerenter', play);
      button.removeEventListener('pointerleave', stop);
    };
  }, [preset, zoom]);
  return <canvas ref={canvas} aria-hidden="true" />;
}

function Presets({ presets, zoom, visuals }: { presets: readonly GraphicPreset[]; zoom: number; visuals: Visuals }) {
  return (
    <ul className="ed-text-list ed-card-list">
      {presets.map((preset) => (
        <li key={preset.id}>
          <button type="button" aria-label={`Add ${preset.label}`} title={preset.about} onClick={() => void visuals.addTitle(preset.text, preset.style, { graphic: preset.graphic, seconds: preset.seconds })}>
            <Sample preset={preset} zoom={zoom} />
            <span>{preset.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** A picture or video to choose, with its number in the order once it is. */
export function PictureChoice({ asset, place, where, onToggle }: { asset: LocalMediaAsset; place: number; where: string; onToggle: () => void }) {
  const { frames } = useFilmFrames(asset);
  const picture = asset.kind === 'IMAGE' ? asset.previewUrl : frameAt(frames, 1)?.url;
  return (
    <button type="button" aria-pressed={place > 0} aria-label={`${asset.fileName} in the ${where}`} title={asset.fileName} onClick={onToggle}>
      {picture ? <img src={picture} alt="" draggable={false} /> : <span>{asset.fileName}</span>}
      {place > 0 ? <strong>{place}</strong> : null}
    </button>
  );
}

function PhotoGrid({ visuals, assets }: { visuals: Visuals; assets: LocalMediaAsset[] }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const pictures = assets.filter((asset) => asset.kind !== 'AUDIO' && asset.bindingStatus === 'available');
  const now = chosen.filter((id) => pictures.some((asset) => asset.id === id));
  const toggle = (id: string) => setChosen(now.includes(id) ? now.filter((item) => item !== id) : [...now, id].slice(-MOST_IN_GRID));
  return (
    <section aria-label="Photo grid">
      <h3>Photo grid</h3>
      {pictures.length < 2 ? (
        <p className="ed-hint">Import at least two pictures or videos to show them next to each other.</p>
      ) : (
        <>
          <p className="ed-hint">Choose 2 to 4, in the order you want them.</p>
          <div className="ed-stickers ed-grid-choice">
            {pictures.map((asset) => (
              <PictureChoice key={asset.id} asset={asset} where="grid" place={now.indexOf(asset.id) + 1} onToggle={() => toggle(asset.id)} />
            ))}
          </div>
          <Button
            variant="secondary"
            disabled={now.length < 2}
            onClick={() => void visuals.addGrid(now.map((id) => pictures.find((asset) => asset.id === id)!)).then((done) => done && setChosen([]))}
          >
            Put the grid on the video
          </Button>
        </>
      )}
    </section>
  );
}

/** Cards that move, marks that draw themselves and pictures next to each other. All of them go on at the playhead. */
export function CardShelf({ visuals, assets }: { visuals: Visuals; assets: LocalMediaAsset[] }) {
  return (
    <div className="ed-media-scroll ed-shelf">
      <p className="ed-hint">Select one to put it on the video at the playhead. Change its words, colors and times on the right.</p>
      <section aria-label="Cards">
        <h3>Cards</h3>
        <Presets presets={CARD_PRESETS} zoom={1.7} visuals={visuals} />
      </section>
      <section aria-label="Marks that draw themselves">
        <h3>Marks that draw themselves</h3>
        <Presets presets={MARK_PRESETS} zoom={2} visuals={visuals} />
      </section>
      <PhotoGrid visuals={visuals} assets={assets} />
    </div>
  );
}
