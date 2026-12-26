import type { ClipColorEffects } from '@acp/contracts';
import { useId } from 'react';
import type { LocalMediaAsset } from '../platform';
import { colorMatrix } from './composition';
import { LOOKS, lookOf } from './looks';
import { frameAt, useFilmFrames } from './mediaArtwork';

/** Every look on a frame of the clip itself, with the same colour calculation as the preview and the export. */
export function LookPicker({
  asset,
  color,
  seconds,
  onChoose,
}: {
  asset: LocalMediaAsset | null;
  color: ClipColorEffects;
  /** Where in the source the clip starts. */
  seconds: number;
  onChoose: (color: ClipColorEffects) => void;
}) {
  const id = useId();
  const { frames } = useFilmFrames(asset);
  const picture = asset?.kind === 'IMAGE' ? asset.previewUrl : frameAt(frames, seconds + 1)?.url;
  const current = lookOf(color)?.id;
  return (
    <div className="ed-look-list" role="group" aria-label="Looks">
      <svg width="0" height="0" aria-hidden="true" className="ed-looks">
        {LOOKS.map((look) => (
          <filter key={look.id} id={`${id}-${look.id}`} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
            <feColorMatrix type="matrix" values={colorMatrix(look.color).join(' ')} />
          </filter>
        ))}
      </svg>
      {LOOKS.map((look) => (
        <button key={look.id} type="button" aria-pressed={current === look.id} onClick={() => onChoose(look.color)}>
          <span className="ed-look-frame" style={{ filter: `url("#${id}-${look.id}")` }}>
            {picture ? <img src={picture} alt="" draggable={false} /> : null}
          </span>
          <span>{look.label}</span>
        </button>
      ))}
    </div>
  );
}
