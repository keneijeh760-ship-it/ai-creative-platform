import { z } from 'zod';

export const SecondsRange = z
  .object({
    startSeconds: z.number().nonnegative(),
    endSeconds: z.number().positive(),
  })
  .strict()
  .refine((value) => value.endSeconds > value.startSeconds, 'Range end must be after start');
export type SecondsRange = z.infer<typeof SecondsRange>;

export const MediaFrameSample = z
  .object({
    timeSeconds: z.number().nonnegative(),
    /** Device-local cache key or synced artifact key; never an absolute source-media path. */
    frameKey: z.string().min(1).max(500),
  })
  .strict();
export type MediaFrameSample = z.infer<typeof MediaFrameSample>;

/** Private-alpha quotas for portable indexes synced to the control plane (never masters). */
export const MEDIA_INDEX_QUOTA = {
  maxSilenceRanges: 2_000,
  maxKeepRanges: 2_000,
  maxFrames: 500,
  maxSerializedBytes: 512_000,
  maxIndexedCloudAssetsPerProject: 200,
} as const;

/** Portable, versioned media understanding artifact. Raw master paths are deliberately excluded. */
export const MediaIndex = z
  .object({
    version: z.literal(1),
    assetId: z.uuid(),
    durationSeconds: z.number().nonnegative(),
    width: z.number().int().positive().nullable(),
    height: z.number().int().positive().nullable(),
    frameRate: z.string().min(1).max(50).nullable(),
    codec: z.string().min(1).max(100).nullable(),
    silenceRanges: z.array(SecondsRange).max(MEDIA_INDEX_QUOTA.maxSilenceRanges),
    keepRanges: z.array(SecondsRange).max(MEDIA_INDEX_QUOTA.maxKeepRanges),
    frames: z.array(MediaFrameSample).max(MEDIA_INDEX_QUOTA.maxFrames),
    indexedAt: z.iso.datetime(),
    isMockTranscript: z.boolean(),
  })
  .strict();
export type MediaIndex = z.infer<typeof MediaIndex>;
