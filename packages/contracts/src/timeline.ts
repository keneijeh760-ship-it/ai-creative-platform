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

export const HexColor = z.string().regex(/^#[0-9a-f]{6}$/i);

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
    /** Colour of a box behind the word that is being said. */
    highlightBox: HexColor.optional(),
    /** How many words of a caption show at a time. Left out, all of them do. */
    wordsShown: z.number().int().min(1).max(4).optional(),
    /** Colour of a soft light around the letters. */
    glow: HexColor.optional(),
    /** Colour at the bottom of the text. It starts at the top with `color`. */
    gradient: HexColor.optional(),
    /** Extra room after each letter, as a share of the size of the letters. */
    spacing: z.number().min(-0.1).max(1).optional(),
    /** The letters are holes in the box, which show the video. */
    cutout: z.boolean().optional(),
    /** Bends the lines. Degrees of a circle that the widest one covers: above zero, its middle is higher than its ends. */
    curve: z.number().min(-180).max(180).optional(),
    /** Degrees, clockwise. */
    angle: z.number().min(-180).max(180).optional(),
    /** Middle of the text, as a share of the frame. */
    position: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).strict().optional(),
    animation: z.string().min(1).max(40).optional(),
  })
  .strict();
export type TextStyle = z.infer<typeof TextStyle>;

/** Chosen words of a text with a look of their own. Words are counted from 0, and `to` is the last one. */
export const TextMark = z
  .object({
    from: z.number().int().min(0).max(299),
    to: z.number().int().min(0).max(299),
    color: HexColor.optional(),
    font: z.string().min(1).max(40).optional(),
    /** Share of the size of the other words. */
    size: z.number().min(0.4).max(4).optional(),
  })
  .strict()
  .refine((mark) => mark.to >= mark.from, 'The last word must not come before the first');
export type TextMark = z.infer<typeof TextMark>;
const TextMarks = z.array(TextMark).max(40);

/** Turns a text into a mark that draws itself or a card that moves. The lines of the text are the words of the card. */
export const TextGraphic = z
  .object({
    /** One of `graphics.ts`. Open text, so a project from a newer version still opens. */
    id: z.string().min(1).max(40),
    color: HexColor.optional(),
    accent: HexColor.optional(),
    /** Of the panel behind the words. */
    opacity: z.number().min(0).max(1).optional(),
    /** These three are shares of what the graphic starts out with. */
    thickness: z.number().min(0.25).max(4).optional(),
    width: z.number().min(0.2).max(3).optional(),
    height: z.number().min(0.2).max(3).optional(),
    angle: z.number().min(-180).max(180).optional(),
    /** How long the drawing or the counting takes. */
    drawSeconds: z.number().min(0).max(10).optional(),
    bullets: z.string().min(1).max(40).optional(),
    /** When each item comes, in seconds since the graphic appeared. */
    times: z.array(z.number().nonnegative().max(3600)).max(12).optional(),
    countFrom: z.number().min(-1e9).max(1e9).optional(),
  })
  .strict();
export type TextGraphic = z.infer<typeof TextGraphic>;

/** Text of its own on the video, at timeline times. */
export const TextTitle = z
  .object({
    id: z.uuid(),
    startSeconds: z.number().nonnegative().max(86_400),
    durationSeconds: z.number().min(0.1).max(3600),
    text: z.string().trim().min(1).max(300),
    style: TextStyle.optional(),
    marks: TextMarks.optional(),
    graphic: TextGraphic.optional(),
    /** Under the people that are cut out, and over everything else. */
    behind: z.boolean().optional(),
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
    /** When each word is said, on the same clock as the caption. Without one time for every word they are estimated. */
    wordStarts: z.array(z.number().nonnegative()).max(200).optional(),
    marks: TextMarks.optional(),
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
    /** Lowers this clip, with soft fades, while somebody speaks in another one. */
    duckUnderVoiceDb: z.number().min(-40).max(-1).optional(),
    gainDb: z.number().min(-40).max(12).optional(),
    /** Changes the volume over time, on top of `gainDb`. Seconds since the start of the clip, with straight lines between them. */
    points: z
      .array(z.object({ at: z.number().nonnegative().max(86_400), db: z.number().min(-40).max(12) }).strict())
      .min(1)
      .max(200)
      .refine((points) => points.every((point, i) => i === 0 || point.at > points[i - 1]!.at), 'Volume points must be in order')
      .optional(),
    /** Media that plays instead of the sound of the clip: a copy of it without noise, with the same times. */
    cleanAssetId: z.uuid().optional(),
    /** What was done to that copy. Left out by versions that only took out noise. */
    cleanWith: z
      .object({
        keep: z.enum(['voice', 'music']).optional(),
        noise: z.literal(true).optional(),
        clear: z.literal(true).optional(),
        even: z.literal(true).optional(),
        voice: z.enum(['deep', 'high', 'echo', 'robot', 'phone']).optional(),
      })
      .strict()
      .optional(),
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
export const EffectName = z.string().min(1).max(40);

/** Heights at five places from black to white. */
const ColorCurve = z.array(z.number().min(0).max(1)).length(5);
const LookLevel = z.number().min(-1).max(1).optional();

export const ClipLook = z
  .object({
    id: EffectName.optional(),
    strength: z.number().min(0).max(1).optional(),
    /** Cold to warm, and green to magenta. */
    temperature: z.number().min(-1).max(1).optional(),
    tint: z.number().min(-1).max(1).optional(),
    /** Applied before the filter, with the curves last. The numbers are in `tone.ts`. */
    exposure: LookLevel,
    highlights: LookLevel,
    shadows: LookLevel,
    curves: z.object({ all: ColorCurve.optional(), red: ColorCurve.optional(), green: ColorCurve.optional(), blue: ColorCurve.optional() }).strict().optional(),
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

/** 0 holds one frame. Anything else is how fast the source runs, with the pitch of its sound kept. */
export const ClipSpeed = z.union([z.literal(0), z.number().min(0.25).max(4)]);

/** Says that the file of the clip is a copy with a speed of its own, and what it was made from, so that it can be changed again. */
export const ClipRetimed = z
  .object({
    assetId: z.uuid(),
    /** The piece of that file which the whole copy shows. */
    fromSeconds: z.number().nonnegative().max(86_400),
    seconds: z.number().positive().max(300.001),
    /** Speed along the piece, in the order it is seen. `at` goes from 0 to 1. */
    points: z
      .array(z.object({ at: z.number().min(0).max(1), speed: z.number().min(0.2).max(8) }).strict())
      .min(2)
      .max(12)
      .refine((points) => points[0]!.at === 0 && points[points.length - 1]!.at === 1 && points.every((point, i) => i === 0 || point.at > points[i - 1]!.at), 'Points must be in order')
      .optional(),
    backwards: z.boolean().optional(),
  })
  .strict();
export type ClipRetimed = z.infer<typeof ClipRetimed>;

/** Place, size and opacity of a picture on top at a moment since the start of the clip. In between it is a straight line. */
export const ClipKeyframe = z
  .object({
    at: z.number().nonnegative().max(86_400),
    x: z.number().min(-1).max(2),
    y: z.number().min(-1).max(2),
    scale: z.number().min(0.02).max(4),
    opacity: z.number().min(0).max(1),
  })
  .strict();
export type ClipKeyframe = z.infer<typeof ClipKeyframe>;

/** Shows only a shape of a picture on top. Place and size are shares of the picture. */
export const ClipMask = z
  .object({
    id: EffectName,
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    size: z.number().min(0.05).max(2),
    /** Softness of the edge. */
    feather: z.number().min(0).max(1).optional(),
    invert: z.boolean().optional(),
  })
  .strict();
export type ClipMask = z.infer<typeof ClipMask>;

/** What goes around a picture on top. Sizes are shares of the shorter side of the picture. */
export const ClipFrame = z
  .object({
    /** 1 is as round as it gets. A mask has corners of its own. */
    corners: z.number().min(0).max(1).optional(),
    border: z.object({ color: HexColor, width: z.number().min(0).max(0.2) }).strict().optional(),
    /** Darkness of a soft shadow on all sides. */
    shadow: z.number().min(0).max(1).optional(),
  })
  .strict();
export type ClipFrame = z.infer<typeof ClipFrame>;

const CutOff = z.number().min(0).max(0.95);
/** What is cut off each side of the source picture, as shares of it. */
export const ClipCrop = z
  .object({ left: CutOff, top: CutOff, right: CutOff, bottom: CutOff })
  .strict()
  .refine(({ left, top, right, bottom }) => left + right <= 0.9501 && top + bottom <= 0.9501, 'Some of the picture must stay');
export type ClipCrop = z.infer<typeof ClipCrop>;

/** What shows around a clip that does not fill the frame. The file is a picture of the project. */
export const ClipBackground = z.union([z.object({ color: HexColor }).strict(), z.object({ assetId: z.uuid() }).strict()]);
export type ClipBackground = z.infer<typeof ClipBackground>;

const CoverShare = z.number().min(-2).max(3);
/** Covers over faces or fixed areas. Seconds and places are of the source file, so that cutting never uncovers anything. */
export const ClipHide = z
  .object({
    style: z.enum(['blur', 'blocks', 'solid']),
    assetId: z.uuid(),
    covers: z
      .array(
        z
          .object({
            id: z.uuid(),
            kind: z.enum(['face', 'area']),
            /** Second, then left, top, width and height as shares of the picture. */
            keys: z
              .array(z.tuple([z.number().nonnegative().max(86_400), CoverShare, CoverShare, z.number().positive().max(5), z.number().positive().max(5)]))
              .min(1)
              .max(2000)
              .refine((keys) => keys.every((key, i) => i === 0 || key[0] > keys[i - 1]![0]), 'Keys must be in order'),
          })
          .strict(),
      )
      .min(1)
      .max(40),
  })
  .strict();
export type ClipHide = z.infer<typeof ClipHide>;

/** Shows only the person. The mask is a small grey video that belongs to a stretch of the source, so trims, splits and speed need no change. */
export const ClipCutout = z
  .object({
    maskAssetId: z.uuid(),
    /** Where the mask starts in the source. */
    startSeconds: z.number().nonnegative(),
    seconds: z.number().positive(),
  })
  .strict();
export type ClipCutout = z.infer<typeof ClipCutout>;

/** How a picture on top comes in, goes out and keeps moving, on top of its keyframes. */
export const ClipMoves = z
  .object({
    in: z.object({ id: EffectName, seconds: z.number().min(0.1).max(5) }).strict().optional(),
    out: z.object({ id: EffectName, seconds: z.number().min(0.1).max(5) }).strict().optional(),
    loop: EffectName.optional(),
  })
  .strict();
export type ClipMoves = z.infer<typeof ClipMoves>;

export const ClipEffects = z
  .object({
    /** Changing it also changes the length of the clip, so it is only set together with that. */
    speed: ClipSpeed.optional(),
    retimed: ClipRetimed.optional(),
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
    /** These four are for a picture on top. */
    keyframes: z
      .array(ClipKeyframe)
      .min(1)
      .max(60)
      .refine((keys) => keys.every((key, i) => i === 0 || key.at > keys[i - 1]!.at), 'Keyframes must be in order')
      .optional(),
    blend: EffectName.optional(),
    mask: ClipMask.optional(),
    frame: ClipFrame.optional(),
    moves: ClipMoves.optional(),
    hide: ClipHide.optional(),
    crop: ClipCrop.optional(),
    /** Not for a picture on top, which shows the tracks below it. */
    background: ClipBackground.optional(),
    /** For a picture on top. A border or shadow would follow the frame and not the person, so it is not drawn with this. */
    cutout: ClipCutout.optional(),
  })
  .strict();
export type ClipEffects = z.infer<typeof ClipEffects>;

/** Seconds of the source that go by in one second of the timeline. */
export function clipSpeed(clip: { effects: ClipEffects | null }): number {
  return clip.effects?.speed ?? 1;
}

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

/** Part of the look of a clip. What is left out stays as it is, and null takes it away. */
export const ClipEffectsPatch = z
  .object({
    look: ClipLook.nullable().optional(),
    transitionIn: ClipTransition.nullable().optional(),
    fadeInSeconds: z.number().positive().max(10).nullable().optional(),
    fadeOutSeconds: z.number().positive().max(10).nullable().optional(),
    motion: EffectName.nullable().optional(),
    videoEffects: z.array(ClipVideoEffect).max(12).nullable().optional(),
    layout: ClipLayout.nullable().optional(),
  })
  .strict()
  .refine((patch) => Object.keys(patch).length > 0, 'Nothing to change');
export type ClipEffectsPatch = z.infer<typeof ClipEffectsPatch>;

/** The edits a project on this device takes. The cloud commands know only the first group. */
export const LocalTimelineEditAction = z.discriminatedUnion('type', [
  ...TimelineEditAction.options,
  z.object({ type: z.literal('SetEffects'), clipId: z.uuid(), effects: ClipEffectsPatch }).strict(),
  /** 1 is normal. What comes after the clip on its tracks moves along. */
  z.object({ type: z.literal('SetSpeed'), clipId: z.uuid(), speed: z.number().min(0.25).max(4) }).strict(),
  z
    .object({
      type: z.literal('InsertOnTop'),
      assetId: z.uuid(),
      start: RationalTime,
      inPoint: RationalTime,
      outPoint: RationalTime,
      layout: ClipLayout,
      /** Shows a video without its own sound. */
      silent: z.boolean().optional(),
      crop: ClipCrop.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('AddText'),
      startSeconds: z.number().nonnegative().max(86_400),
      durationSeconds: z.number().min(0.1).max(3600),
      text: z.string().trim().min(1).max(300),
      style: TextStyle.optional(),
      graphic: TextGraphic.optional(),
    })
    .strict(),
  z.object({ type: z.literal('RemoveText'), textId: z.uuid() }).strict(),
  /** A sound that ships with the app. The media id is filled in when the sound has been brought into the project. */
  z.object({ type: z.literal('AddSound'), soundId: EffectName, start: RationalTime, assetId: z.uuid().optional() }).strict(),
]);
export type LocalTimelineEditAction = z.infer<typeof LocalTimelineEditAction>;

export const EditProposalPayload = z
  .object({
    rationaleSummary: z.string().min(1).max(2000),
    actions: z.array(TimelineEditAction).min(1).max(40),
  })
  .strict();
export type EditProposalPayload = z.infer<typeof EditProposalPayload>;
