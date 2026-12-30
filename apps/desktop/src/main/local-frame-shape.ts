import type { ClipTransform, ClipView, RationalTime } from '@acp/contracts';
import { atSize, type FrameShapeId, type FrameSize, fillScale, frameShape, projectFrameRate, type ProjectFormat, projectSize, sizeOf } from '@acp/media-local';
import type { LocalProjectContent } from './local-project-content';
import { LocalProjectError } from './local-projects';

/** `shape`, `size` and `frameRate` stay as they are when they are left out. */
export interface LocalSetFramePayload extends ProjectFormat {
  baseRevision: number;
  /** For every clip: show the whole picture, or cover the frame. Leave out to keep what each clip does now. */
  framing?: 'fit' | 'fill';
}

export function parseFrameShape(value: unknown): FrameShapeId {
  const shape = frameShape(value);
  if (!shape) throw new LocalProjectError('Choose 16:9, 9:16 or 1:1.', 'INVALID_INPUT');
  return shape.id;
}

/** What a new project starts with. */
export function parseProjectFormat(value: unknown): ProjectFormat {
  const { shape, size, frameRate } = (value ?? {}) as Record<string, unknown>;
  if (size !== undefined && !projectSize(size)) throw new LocalProjectError('Choose 1080p, 1440p or 4K.', 'INVALID_INPUT');
  if (frameRate !== undefined && !projectFrameRate(frameRate)) throw new LocalProjectError('Choose 24, 25, 30, 50 or 60 frames in a second.', 'INVALID_INPUT');
  return {
    ...(shape === undefined ? {} : { shape: parseFrameShape(shape) }),
    ...(size === undefined ? {} : { size: projectSize(size) }),
    ...(frameRate === undefined ? {} : { frameRate: projectFrameRate(frameRate) }),
  };
}

export function parseSetFramePayload(value: unknown): LocalSetFramePayload {
  const { baseRevision, framing } = (value ?? {}) as Record<string, unknown>;
  const format = parseProjectFormat(value);
  if (!Number.isSafeInteger(baseRevision) || (baseRevision as number) < 0) throw new LocalProjectError('Invalid timeline revision', 'INVALID_INPUT');
  if (framing !== undefined && framing !== 'fit' && framing !== 'fill') throw new LocalProjectError('Choose fit or fill.', 'INVALID_INPUT');
  if (Object.keys(format).length === 0 && framing === undefined) throw new LocalProjectError('Choose a shape for the video.', 'INVALID_INPUT');
  return {
    baseRevision: baseRevision as number,
    ...format,
    ...(framing === undefined ? {} : { framing }),
  };
}

export function withFrameSize(content: LocalProjectContent, { width, height, frameRate = content.composition.frameRate }: FrameSize & { frameRate?: RationalTime }): LocalProjectContent {
  return { ...content, composition: { ...content.composition, width, height, frameRate } };
}

/** Times on the timeline are fractions of a second and not frame numbers, so a new frame rate moves nothing. */
export function withFormat(content: LocalProjectContent, { shape, size, frameRate }: ProjectFormat): LocalProjectContent {
  const now = content.composition;
  const frame: FrameSize = shape || size ? atSize(frameShape(shape) ?? now, size ?? sizeOf(now) ?? 1080) : now;
  return withFrameSize(content, { width: frame.width, height: frame.height, ...(frameRate ? { frameRate: { numerator: frameRate, denominator: 1 } } : {}) });
}

/**
 * Changes the frame, and the zoom of clips that have to follow it. A clip that covered the old frame covers the new one;
 * any other zoom stays as the user set it. Clips on locked tracks are never changed.
 */
export function applySetFrame(current: LocalProjectContent, payload: LocalSetFramePayload): LocalProjectContent {
  const before: FrameSize = { width: current.composition.width, height: current.composition.height };
  const { width, height, frameRate } = withFormat(current, payload).composition;
  const after: FrameSize = { width, height };

  const reframe = (clip: ClipView): ClipView => {
    const asset = current.assets.find((item) => item.id === clip.assetId);
    if (!asset?.width || !asset.height) return clip;
    const source = { width: asset.width, height: asset.height };
    const transform = clip.effects?.transform;
    const zoom = transform?.scale ?? 1;
    const covered = fillScale(source, before);
    const fills = covered > 1 && Math.abs(zoom - covered) < 0.006;
    const framing = payload.framing ?? (fills ? 'fill' : null);
    if (!framing) return clip;
    const scale = framing === 'fill' ? fillScale(source, after) : 1;
    if (scale === zoom) return clip;
    const params: ClipTransform = { scale, x: transform?.x ?? 0.5, y: transform?.y ?? 0.5 };
    const effects = { ...clip.effects };
    if (scale > 1) effects.transform = params;
    else delete effects.transform;
    return { ...clip, effects: Object.values(effects).some((value) => value !== undefined) ? effects : null };
  };

  const tracks = current.composition.tracks.map((track) =>
    track.kind === 'VIDEO' && !track.locked ? { ...track, clips: track.clips.map(reframe) } : track,
  );
  return { ...current, revision: current.revision + 1, composition: { ...current.composition, width, height, frameRate, tracks } };
}
