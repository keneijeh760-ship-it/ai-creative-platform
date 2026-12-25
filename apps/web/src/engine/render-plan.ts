import type { ClipEffects, CompositionView } from '@acp/contracts';
import type { LocalMediaAsset } from '../../../../packages/ui/src/platform';
import { dbToGain, framesPerSecond, planPlayback, visibleEntry } from '../../../../packages/ui/src/editor/composition';
import { OUTPUT_RATE } from './audio-dsp';

/** A run of output frames that show one clip, or nothing. */
export interface PictureRun {
  startFrame: number;
  endFrame: number;
  clip: { clipId: string; assetId: string; start: number; inPoint: number; effects: ClipEffects | null } | null;
}

export interface SoundRun {
  assetId: string;
  startSample: number;
  endSample: number;
  inPoint: number;
  gain: number;
  /** Output samples during which `duckGain` also applies. */
  ducks: { from: number; to: number }[];
  duckGain: number;
}

export interface RenderPlan {
  width: number;
  height: number;
  fps: number;
  frameRate: { numerator: number; denominator: number };
  totalFrames: number;
  totalSamples: number;
  pictures: PictureRun[];
  sounds: SoundRun[];
}

/**
 * Built from the preview's own rules, not a copy of them: what the monitor shows at a frame is what is encoded there.
 */
export function planRender(composition: CompositionView, assets: LocalMediaAsset[]): RenderPlan {
  const plan = planPlayback(composition, assets);
  const fps = framesPerSecond(composition);
  const totalFrames = Math.max(1, Math.round(plan.duration * fps));
  const totalSamples = Math.round((totalFrames / fps) * OUTPUT_RATE);

  const pictures: PictureRun[] = [];
  for (let frame = 0; frame < totalFrames; frame++) {
    const entry = visibleEntry(plan, frame / fps);
    const last = pictures[pictures.length - 1];
    if (last && (last.clip?.clipId ?? null) === (entry?.clip.id ?? null)) {
      last.endFrame = frame + 1;
      continue;
    }
    pictures.push({
      startFrame: frame,
      endFrame: frame + 1,
      clip: entry && {
        clipId: entry.clip.id,
        assetId: entry.clip.assetId,
        start: entry.start,
        inPoint: entry.inPoint,
        effects: entry.clip.effects,
      },
    });
  }

  const sample = (seconds: number) => Math.min(totalSamples, Math.max(0, Math.round(seconds * OUTPUT_RATE)));
  const sounds = plan.entries
    .filter((entry) => entry.hasSound)
    .map((entry): SoundRun => {
      const audio = entry.clip.effects?.audio;
      const ducked = audio?.duckUnderBrollDb != null && entry.track.kind === 'AUDIO';
      return {
        assetId: entry.clip.assetId,
        startSample: sample(entry.start),
        endSample: sample(entry.end),
        inPoint: entry.inPoint,
        gain: dbToGain(audio?.gainDb ?? 0),
        ducks: ducked ? plan.brollWindows.map(({ start, end }) => ({ from: sample(start), to: sample(end) })) : [],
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
    sounds,
  };
}
