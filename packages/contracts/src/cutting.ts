import { z } from 'zod';
import { TrackKind } from './enums';
import { ClipEffects, RationalTime } from './timeline';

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
  z.object({ type: z.literal('Move'), moves: z.array(z.object({ clipId: z.uuid(), start: RationalTime }).strict()).min(1).max(5000) }).strict(),
]);
export type LocalCut = z.infer<typeof LocalCut>;
