import type { OwnFont } from '../../../../packages/media-local/src/text-fonts';
import type { ClipEffects, CompositionView, TextTitle } from '@acp/contracts';
import type { Placement } from '../../../../packages/media-local/src/visual-effects';
import type { LocalMediaAsset } from '../../../../packages/ui/src/platform';
import { dbToGain, framesPerSecond, type Layer, type Pauses, planPlayback, shapeOf, textFamilies, textLayer, visibleLayers } from '../../../../packages/ui/src/editor/composition';
import { hasShape, type VolumeShape } from '../../../../packages/media-local/src/volume-shape';
import { OUTPUT_RATE } from './audio-dsp';

/** Frames in a row that show one clip. Several can overlap: while a clip comes in, or with a picture on top. */
export interface PictureRun {
  startFrame: number;
  endFrame: number;
  clip: { clipId: string; assetId: string; start: number; length: number; inPoint: number; speed: number; effects: ClipEffects | null };
}

/** One clip in one frame, from the back to the front. */
export interface FrameLayer {
  /** Its place in `pictures`. */
  run: number;
  shown: boolean;
  moves: Placement[];
  shade: Layer['shade'];
  /** Set where text can go behind people. */
  overText?: boolean;
}

export interface SoundRun {
  assetId: string;
  startSample: number;
  endSample: number;
  inPoint: number;
  speed: number;
  gain: number;
  /** Output samples during which `duckGain` also applies. */
  ducks: { from: number; to: number }[];
  duckGain: number;
  /** How the volume moves on top of that. */
  shape: VolumeShape | null;
  fadeIn: number;
  fadeOut: number;
}

export interface RenderPlan {
  width: number;
  height: number;
  fps: number;
  frameRate: { numerator: number; denominator: number };
  totalFrames: number;
  totalSamples: number;
  pictures: PictureRun[];
  /** The layers from this frame on, until the next entry. */
  frames: { from: number; layers: FrameLayer[] }[];
  sounds: SoundRun[];
  titles: TextTitle[];
  fonts: string[];
  /** Those of them that are files of the user. */
  ownFonts?: { font: OwnFont; data: Uint8Array<ArrayBuffer> }[];
}

/**
 * Built from the preview's own rules, not a copy of them: what the monitor shows at a frame is what is encoded there.
 */
export function planRender(composition: CompositionView, assets: LocalMediaAsset[], pauses?: Pauses): RenderPlan {
  const plan = planPlayback(composition, assets, pauses);
  const fps = framesPerSecond(composition);
  const totalFrames = Math.max(1, Math.round(plan.duration * fps));
  const totalSamples = Math.round((totalFrames / fps) * OUTPUT_RATE);

  const cutLayer = textLayer(plan);
  const pictures: PictureRun[] = [];
  const frames: RenderPlan['frames'] = [];
  let shownBefore = '';
  for (let frame = 0; frame < totalFrames; frame++) {
    const layers = visibleLayers(plan, frame / fps + 1e-7).map(({ entry, ...layer }): FrameLayer => {
      let run = pictures.findIndex((item) => item.clip.clipId === entry.clip.id && item.endFrame === frame);
      if (run < 0) {
        const { clip, start, end, inPoint, speed } = entry;
        run = pictures.push({ startFrame: frame, endFrame: frame, clip: { clipId: clip.id, assetId: clip.assetId, start, length: end - start, inPoint, speed, effects: clip.effects } }) - 1;
      }
      pictures[run]!.endFrame = frame + 1;
      return { run, ...layer, ...(entry.layer >= cutLayer ? { overText: true } : {}) };
    });
    const key = JSON.stringify(layers);
    if (frame === 0 || key !== shownBefore) frames.push({ from: frame, layers });
    shownBefore = key;
  }

  const sample = (seconds: number) => Math.min(totalSamples, Math.max(0, Math.round(seconds * OUTPUT_RATE)));
  const sounds = plan.entries
    .filter((entry) => entry.hasSound)
    .map((entry): SoundRun => {
      const audio = entry.clip.effects?.audio;
      const ducked = audio?.duckUnderBrollDb != null && entry.track.kind === 'AUDIO';
      const shape = shapeOf(entry, entry.clip.effects, plan);
      return {
        shape: hasShape(shape) ? shape : null,
        assetId: entry.clip.assetId,
        startSample: sample(entry.start),
        endSample: sample(entry.end),
        inPoint: entry.inPoint,
        speed: entry.speed,
        gain: dbToGain(audio?.gainDb ?? 0),
        ducks: ducked ? plan.brollWindows.map(({ start, end }) => ({ from: sample(start), to: sample(end) })) : [],
        fadeIn: Math.round((audio?.fadeInSeconds ?? 0) * OUTPUT_RATE),
        fadeOut: Math.round((audio?.fadeOutSeconds ?? 0) * OUTPUT_RATE),
        duckGain: ducked ? dbToGain(audio!.duckUnderBrollDb!) : 1,
      };
    })
    .filter((run) => run.endSample > run.startSample);

  return {
    width: Math.round(composition.width / 2) * 2,
    height: Math.round(composition.height / 2) * 2,
    fps,
    frameRate: composition.frameRate,
    totalFrames,
    totalSamples,
    pictures,
    frames,
    sounds,
    titles: composition.titles ?? [],
    fonts: textFamilies(composition),
  };
}
