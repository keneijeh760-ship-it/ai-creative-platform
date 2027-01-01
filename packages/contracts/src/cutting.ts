import { z } from 'zod';
import { TrackKind } from './enums';
import { ClipCaptions, ClipEffects, ClipLook, ClipTransform, ClipTransition, ClipVideoEffect, EffectName, RationalTime, TextTitle } from './timeline';

/** A place in the video that the user wants to find again. */
export const TimelineMarker = z
  .object({
    id: z.uuid(),
    atSeconds: z.number().nonnegative().max(86_400),
    name: z.string().trim().min(1).max(80).optional(),
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .optional(),
  })
  .strict();
export type TimelineMarker = z.infer<typeof TimelineMarker>;
export const TimelineMarkers = z
  .array(TimelineMarker)
  .max(500)
  .refine((markers) => new Set(markers.map((marker) => marker.id)).size === markers.length, 'Every marker needs its own id');

/** Clips with the same group are selected and moved together. */
export const ClipGroup = z.object({ id: z.uuid(), name: z.string().trim().min(1).max(60) }).strict();
export type ClipGroup = z.infer<typeof ClipGroup>;

/** Everything needed to put a clip back, also after the clip it came from is gone. */
export const CopiedClip = z
  .object({
    trackId: z.uuid(),
    trackKind: TrackKind,
    assetId: z.uuid(),
    start: RationalTime,
    duration: RationalTime,
    inPoint: RationalTime,
    outPoint: RationalTime.nullable(),
    label: z.string().max(500).nullable(),
    effects: ClipEffects.nullable(),
    group: ClipGroup.optional(),
    /** Copies with the same id are linked to each other. */
    linkId: z.uuid().optional(),
  })
  .strict();
export type CopiedClip = z.infer<typeof CopiedClip>;

const ClipIds = z.array(z.uuid()).min(1).max(5000);

/** Edits of the timeline that are too large for a list of single actions. Each is one undo step. */
export const LocalCut = z.discriminatedUnion('type', [
  /** With `closeGap`, what comes later moves up. On the main track that is everything, elsewhere only that track. */
  z.object({ type: z.literal('Remove'), clipIds: ClipIds, closeGap: z.boolean() }).strict(),
  /** The first copy starts at `at`. A copy that has no room on its own track goes to another one. */
  z.object({ type: z.literal('Paste'), clips: z.array(CopiedClip).min(1).max(5000), at: RationalTime }).strict(),
  z.object({ type: z.literal('Duplicate'), clipIds: ClipIds }).strict(),
  z.object({ type: z.literal('Replace'), clipId: z.uuid(), assetId: z.uuid() }).strict(),
  z.object({ type: z.literal('SplitAll'), at: RationalTime }).strict(),
  /** Splits one clip, and the clips linked to it, at all of these moments of the timeline. */
  z.object({ type: z.literal('SplitAt'), clipId: z.uuid(), times: z.array(RationalTime).min(1).max(2000) }).strict(),
  z.object({ type: z.literal('DetachSound'), clipIds: ClipIds }).strict(),
  /** Without a name, the clips leave their groups. */
  z.object({ type: z.literal('Group'), clipIds: ClipIds, name: ClipGroup.shape.name.nullable() }).strict(),
  /** Takes these stretches out of the whole timeline, for example words. The tracks of `clipIds` are cut, the rest moves along. */
  z
    .object({
      type: z.literal('RemoveTimes'),
      clipIds: ClipIds,
      spans: z.array(z.object({ start: RationalTime, end: RationalTime }).strict()).min(1).max(5000),
    })
    .strict(),
  /** A whole first cut in one step: places the video when it is not there yet, takes pauses out, and adds zooms, captions and music. */
  z
    .object({
      type: z.literal('FirstCut'),
      place: z.object({ clipId: z.uuid(), assetId: z.uuid() }).strict().optional(),
      /** For upright videos in a wide project. Left out, the frame stays as it is. */
      shape: z.enum(['9:16', '4:5']).optional(),
      /** With `shape`: wide pictures cover the new frame, so their sides are cut off. */
      fill: z.literal(true).optional(),
      /** The clips of the speech, which can be the one that is placed. */
      clipIds: ClipIds,
      splits: z.array(z.object({ clipId: z.uuid(), times: z.array(RationalTime).min(1).max(2000) }).strict()).max(5000),
      spans: z.array(z.object({ start: RationalTime, end: RationalTime }).strict()).max(5000),
      /** The piece of the main track that plays at `at` when the pauses are gone. */
      pieces: z.array(z.object({ at: RationalTime, transform: ClipTransform.optional(), captions: ClipCaptions.optional() }).strict()).max(5000),
      /** From the start to `end`, again from its own start when it is shorter. `from` is where in the music it begins. */
      music: z.object({ assetId: z.uuid(), from: RationalTime.optional(), end: RationalTime, gainDb: z.number().min(-40).max(12), duckUnderVoiceDb: z.number().min(-40).max(-1) }).strict().optional(),
    })
    .strict(),
  /** Builds a whole recap on an empty timeline in one step: a fast opening, the clips, one voice and a title. */
  z
    .object({
      type: z.literal('Recap'),
      shape: z.enum(['9:16', '4:5']).optional(),
      /** `silent` clips are heard only when there is no voice. `flash` comes in through white. */
      pieces: z
        .array(z.object({ assetId: z.uuid(), start: RationalTime, inPoint: RationalTime, duration: RationalTime, silent: z.literal(true).optional(), flash: z.literal(true).optional() }).strict())
        .min(1)
        .max(2000),
      voice: z.object({ assetId: z.uuid(), duration: RationalTime }).strict().optional(),
      titles: z.array(TextTitle).max(4),
    })
    .strict(),
  /** Dresses the whole main track in one step. Each piece is the one that plays at `at` after the splits. */
  z
    .object({
      type: z.literal('Style'),
      trackId: z.uuid(),
      /** For upright videos in a wide project. Left out, the frame stays as it is. */
      shape: z.enum(['9:16', '4:5']).optional(),
      splits: z.array(z.object({ clipId: z.uuid(), times: z.array(RationalTime).min(1).max(2000) }).strict()).max(5000),
      pieces: z
        .array(z.object({ at: RationalTime, transitionIn: ClipTransition.optional(), motion: EffectName.optional(), look: ClipLook.optional(), videoEffects: z.array(ClipVideoEffect).max(12).optional() }).strict())
        .max(5000),
      sounds: z.array(z.object({ soundId: EffectName, assetId: z.uuid(), start: RationalTime, gainDb: z.number().min(-40).max(0) }).strict()).max(50),
    })
    .strict(),
  z.object({ type: z.literal('Move'), moves: z.array(z.object({ clipId: z.uuid(), start: RationalTime }).strict()).min(1).max(5000) }).strict(),
]);
export type LocalCut = z.infer<typeof LocalCut>;
