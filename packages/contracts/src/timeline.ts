import { z } from 'zod';
import { TrackKind, TrackRole } from './enums';

/** Rational time in seconds (value = numerator / denominator). Avoids float drift on the timeline. */
export const RationalTime = z
  .object({
    numerator: z.number().int(),
    denominator: z.number().int().positive(),
  })
  .strict();
export type RationalTime = z.infer<typeof RationalTime>;

export function rationalSeconds(seconds: number, denominator = 1000): RationalTime {
  return { numerator: Math.round(seconds * denominator), denominator };
}

export function rationalToSeconds(t: RationalTime): number {
  return t.numerator / t.denominator;
}

export function addRational(a: RationalTime, b: RationalTime): RationalTime {
  const denominator = a.denominator * b.denominator;
  return { numerator: a.numerator * b.denominator + b.numerator * a.denominator, denominator };
}

export function compareRational(a: RationalTime, b: RationalTime): number {
  return a.numerator * b.denominator - b.numerator * a.denominator;
}

export const DEFAULT_STILL_DURATION: RationalTime = { numerator: 3, denominator: 1 };
export const DEFAULT_COMPOSITION_FPS: RationalTime = { numerator: 30, denominator: 1 };

/** Normalized punch-in / reframe transform applied at render time. */
export const ClipTransform = z
  .object({
    scale: z.number().min(1).max(4),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
  })
  .strict();
export type ClipTransform = z.infer<typeof ClipTransform>;

export const CaptionPreset = z.enum(['hormozi_pop', 'clean_lower']);
export type CaptionPreset = z.infer<typeof CaptionPreset>;

export const CaptionCue = z
  .object({
    startSeconds: z.number().nonnegative(),
    endSeconds: z.number().positive(),
    text: z.string().trim().min(1).max(200),
  })
  .strict()
  .refine((cue) => cue.endSeconds > cue.startSeconds, 'Caption end must be after start');
export type CaptionCue = z.infer<typeof CaptionCue>;

export const ClipCaptions = z
  .object({
    preset: CaptionPreset,
    cues: z.array(CaptionCue).min(1).max(500),
  })
  .strict();
export type ClipCaptions = z.infer<typeof ClipCaptions>;

export const ClipAudioEffects = z
  .object({
    /** When set, renderer lowers this clip while any B-roll video is on-screen. */
    duckUnderBrollDb: z.number().min(-40).max(-1).optional(),
    gainDb: z.number().min(-40).max(12).optional(),
  })
  .strict();
export type ClipAudioEffects = z.infer<typeof ClipAudioEffects>;

export const ClipColorEffects = z
  .object({
    brightness: z.number().min(-1).max(1),
    contrast: z.number().min(0.5).max(2),
    saturation: z.number().min(0).max(3),
  })
  .strict();
export type ClipColorEffects = z.infer<typeof ClipColorEffects>;

export const ClipEffects = z
  .object({
    transform: ClipTransform.optional(),
    captions: ClipCaptions.optional(),
    audio: ClipAudioEffects.optional(),
    color: ClipColorEffects.optional(),
  })
  .strict();
export type ClipEffects = z.infer<typeof ClipEffects>;

export const EditPrimitiveName = z.enum(['punch_in', 'captions', 'duck', 'reframe', 'color']);
export type EditPrimitiveName = z.infer<typeof EditPrimitiveName>;

/** A single proposed timeline mutation from the edit agent (inspectable before apply). */
export const TimelineEditAction = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('AddClip'),
      assetId: z.uuid(),
      trackKind: TrackKind.default('VIDEO'),
      trackRole: TrackRole.optional(),
      start: RationalTime.optional(),
      duration: RationalTime.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('TrimClip'),
      clipId: z.uuid(),
      inPoint: RationalTime.optional(),
      outPoint: RationalTime.optional(),
      duration: RationalTime.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('MoveClip'),
      clipId: z.uuid(),
      start: RationalTime,
    })
    .strict(),
  z
    .object({
      type: z.literal('RemoveClip'),
      clipId: z.uuid(),
    })
    .strict(),
  z
    .object({
      type: z.literal('ReorderClips'),
      trackId: z.uuid(),
      clipIds: z.array(z.uuid()).min(1),
    })
    .strict(),
  z
    .object({
      type: z.literal('SplitClip'),
      clipId: z.uuid(),
      at: RationalTime,
    })
    .strict(),
  z
    .object({
      type: z.literal('InsertClipSegment'),
      assetId: z.uuid(),
      trackKind: TrackKind.default('VIDEO'),
      trackRole: TrackRole.optional(),
      start: RationalTime,
      inPoint: RationalTime,
      outPoint: RationalTime,
      label: z.string().trim().min(1).max(200).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('RippleDeleteRange'),
      trackId: z.uuid(),
      start: RationalTime,
      duration: RationalTime,
    })
    .strict(),
  z
    .object({
      type: z.literal('SetJCut'),
      clipId: z.uuid(),
      lead: RationalTime,
    })
    .strict(),
  z
    .object({
      type: z.literal('SetLCut'),
      clipId: z.uuid(),
      lag: RationalTime,
    })
    .strict(),
  z
    .object({
      type: z.literal('ApplyPrimitive'),
      name: EditPrimitiveName,
      clipId: z.uuid(),
      params: z
        .object({
          scale: z.number().min(1.05).max(4).optional(),
          x: z.number().min(0).max(1).optional(),
          y: z.number().min(0).max(1).optional(),
          preset: CaptionPreset.optional(),
          gainDb: z.number().min(-40).max(-1).optional(),
          brightness: z.number().min(-1).max(1).optional(),
          contrast: z.number().min(0.5).max(2).optional(),
          saturation: z.number().min(0).max(3).optional(),
        })
        .strict()
        .default({}),
    })
    .strict(),
]);
export type TimelineEditAction = z.infer<typeof TimelineEditAction>;

export const EditProposalPayload = z
  .object({
    rationaleSummary: z.string().min(1).max(2000),
    actions: z.array(TimelineEditAction).min(1).max(40),
  })
  .strict();
export type EditProposalPayload = z.infer<typeof EditProposalPayload>;
