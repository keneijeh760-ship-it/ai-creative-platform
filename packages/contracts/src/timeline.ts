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

const HexColor = z.string().regex(/^#[0-9a-f]{6}$/i);

/** How text looks. Everything left out comes from the preset. An unknown font is drawn in the font of the preset. */
export const TextStyle = z
  .object({
    font: z.string().min(1).max(40).optional(),
    /** Share of the size of the preset. */
    size: z.number().min(0.4).max(4).optional(),
    color: HexColor.optional(),
    outline: z.object({ color: HexColor, width: z.number().min(0).max(4) }).strict().optional(),
    box: z.object({ color: HexColor, opacity: z.number().min(0).max(1) }).strict().optional(),
    upperCase: z.boolean().optional(),
    /** Colour of the word that is being said. */
    highlight: HexColor.optional(),
    /** Middle of the text, as a share of the frame. */
    position: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).strict().optional(),
    animation: z.string().min(1).max(40).optional(),
  })
  .strict();
export type TextStyle = z.infer<typeof TextStyle>;

/** Text of its own on the video, at timeline times. */
export const TextTitle = z
  .object({
    id: z.uuid(),
    startSeconds: z.number().nonnegative().max(86_400),
    durationSeconds: z.number().min(0.1).max(3600),
    text: z.string().trim().min(1).max(300),
    style: TextStyle.optional(),
  })
  .strict();
export type TextTitle = z.infer<typeof TextTitle>;
export const TextTitles = z
  .array(TextTitle)
  .max(200)
  .refine((titles) => new Set(titles.map((title) => title.id)).size === titles.length, 'Every text needs its own id');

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
    style: TextStyle.optional(),
  })
  .strict();
export type ClipCaptions = z.infer<typeof ClipCaptions>;

export const ClipAudioEffects = z
  .object({
    /** When set, renderer lowers this clip while any B-roll video is on-screen. */
    duckUnderBrollDb: z.number().min(-40).max(-1).optional(),
    gainDb: z.number().min(-40).max(12).optional(),
    fadeInSeconds: z.number().positive().max(30).optional(),
    fadeOutSeconds: z.number().positive().max(30).optional(),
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

/**
 * Names of filters, transitions, movements and picture effects are open text: a project made in a newer version still
 * opens, and a name this version does not know draws nothing. The names it knows are in `visual-effects.ts`.
 */
const EffectName = z.string().min(1).max(40);

export const ClipLook = z
  .object({
    id: EffectName.optional(),
    strength: z.number().min(0).max(1).optional(),
    /** Cold to warm, and green to magenta. */
    temperature: z.number().min(-1).max(1).optional(),
    tint: z.number().min(-1).max(1).optional(),
  })
  .strict();
export type ClipLook = z.infer<typeof ClipLook>;

/** From the clip that ends where this one starts, or from black when there is none. */
export const ClipTransition = z.object({ id: EffectName, seconds: z.number().min(0.05).max(5) }).strict();
export type ClipTransition = z.infer<typeof ClipTransition>;

/** Draws the clip as a picture over the tracks below it, instead of filling the frame. */
export const ClipLayout = z
  .object({
    x: z.number().min(-1).max(2),
    y: z.number().min(-1).max(2),
    /** 1 is as large as fits the frame. */
    scale: z.number().min(0.02).max(4),
    rotation: z.number().min(-180).max(180).optional(),
    opacity: z.number().min(0).max(1).optional(),
    flipX: z.boolean().optional(),
    flipY: z.boolean().optional(),
  })
  .strict();
export type ClipLayout = z.infer<typeof ClipLayout>;

export const ClipVideoEffect = z.object({ id: EffectName, amount: z.number().min(0).max(1) }).strict();
export type ClipVideoEffect = z.infer<typeof ClipVideoEffect>;

export const ClipEffects = z
  .object({
    transform: ClipTransform.optional(),
    captions: ClipCaptions.optional(),
    audio: ClipAudioEffects.optional(),
    color: ClipColorEffects.optional(),
    look: ClipLook.optional(),
    transitionIn: ClipTransition.optional(),
    /** Of the picture, from and to black. */
    fadeInSeconds: z.number().positive().max(10).optional(),
    fadeOutSeconds: z.number().positive().max(10).optional(),
    motion: EffectName.optional(),
    videoEffects: z.array(ClipVideoEffect).max(12).optional(),
    layout: ClipLayout.optional(),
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
