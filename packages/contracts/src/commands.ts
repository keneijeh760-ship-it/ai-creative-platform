import { z } from 'zod';
import { AspectRatio, AssetKind, InterchangeFormat, ModelSelectionMode, TrackKind, TrackRole } from './enums';
import { BriefContent, BriefInterpretation, DirectionContent, DirectionProposal } from './creative';
import { MediaIndex } from './media-index';
import { DirectorToolTraceEntry, LocalDirectorMetadata } from './local-director';
import { CaptionPreset, ClipEffects, EditPrimitiveName, EditProposalPayload, RationalTime } from './timeline';

const Uuid = z.uuid();
const TrackClipSnapshot = z
  .object({
    id: Uuid,
    assetId: Uuid,
    linkedClipId: Uuid.nullable().default(null),
    sortIndex: z.number().int().nonnegative(),
    start: RationalTime,
    duration: RationalTime,
    inPoint: RationalTime,
    outPoint: RationalTime.nullable(),
    label: z.string().max(200).nullable(),
    effects: ClipEffects.nullable().default(null),
  })
  .strict();

export const CreateUploadIntentRequest = z
  .object({
    fileName: z.string().trim().min(1).max(255),
    mimeType: z.string().trim().min(3).max(120),
    sizeBytes: z.number().int().positive().max(500 * 1024 * 1024),
    kind: AssetKind.default('IMAGE'),
  })
  .strict();
export type CreateUploadIntentRequest = z.infer<typeof CreateUploadIntentRequest>;
export type CreateUploadIntentRequestInput = z.input<typeof CreateUploadIntentRequest>;

export const CommandPayloads = {
  UpdateProjectMetadata: z
    .object({
      name: z.string().trim().min(1).max(120).optional(),
      description: z.string().trim().max(2000).nullable().optional(),
    })
    .strict()
    .refine((v) => v.name !== undefined || v.description !== undefined, 'Provide name or description'),
  ArchiveProject: z.object({}).strict(),
  UnarchiveProject: z.object({}).strict(),
  UpdateBrief: BriefContent.strict(),
  InterpretBrief: z.object({ directionCount: z.number().int().min(2).max(3).default(3) }).strict(),
  RecordBriefInterpretation: z
    .object({
      agentRunId: Uuid,
      briefVersion: z.number().int().min(1),
      interpretation: BriefInterpretation,
      directions: z.array(DirectionProposal).min(1).max(5),
    })
    .strict(),
  UpdateCreativeDirection: z
    .object({
      directionId: Uuid,
      patch: DirectionContent.partial()
        .strict()
        .refine((v) => Object.keys(v).length > 0, 'Patch must change at least one field'),
    })
    .strict(),
  ApproveCreativeDirection: z.object({ directionId: Uuid }).strict(),
  RejectCreativeDirection: z.object({ directionId: Uuid }).strict(),
  GenerateImage: z
    .object({
      prompt: z.string().trim().min(1).max(4000),
      negativePrompt: z.string().trim().max(2000).nullable().default(null),
      aspectRatio: AspectRatio,
      variations: z.number().int().min(1).max(4),
      creativeDirectionId: Uuid.nullable().default(null),
      model: z
        .object({
          mode: ModelSelectionMode,
          modelKey: z.string().min(1).max(100).nullable().default(null),
          locked: z.boolean().default(false),
        })
        .strict()
        .refine((m) => m.mode === 'AUTO' || m.modelKey !== null, 'modelKey is required unless mode is AUTO')
        .refine((m) => !m.locked || m.modelKey !== null, 'A locked model requires modelKey'),
      billingAccountId: Uuid.nullable().default(null),
    })
    .strict(),
  CancelGeneration: z.object({ generationId: Uuid }).strict(),
  DeleteAsset: z.object({ assetId: Uuid, acknowledgeDependencies: z.boolean().default(false) }).strict(),
  RegisterLocalAsset: z
    .object({
      clientAssetId: Uuid,
      fileName: z.string().trim().min(1).max(255),
      mimeType: z.string().trim().min(3).max(120),
      sizeBytes: z.number().int().nonnegative(),
      kind: AssetKind,
      sha256: z.string().regex(/^[a-f0-9]{64}$/),
      width: z.number().int().positive().nullable().default(null),
      height: z.number().int().positive().nullable().default(null),
      durationSeconds: z.number().nonnegative().nullable().default(null),
      codec: z.string().trim().min(1).max(100).nullable().default(null),
      frameRate: z.string().trim().min(1).max(50).nullable().default(null),
    })
    .strict(),
  SyncMediaIndex: z.object({ assetId: Uuid, index: MediaIndex }).strict(),
  CompleteUpload: z
    .object({
      uploadId: Uuid,
      sha256: z.string().regex(/^[a-f0-9]{64}$/),
      width: z.number().int().positive().nullable().default(null),
      height: z.number().int().positive().nullable().default(null),
    })
    .strict(),
  AddClip: z
    .object({
      assetId: Uuid,
      trackKind: TrackKind.default('VIDEO'),
      trackRole: TrackRole.optional(),
      start: RationalTime.optional(),
      duration: RationalTime.optional(),
      inPoint: RationalTime.optional(),
      outPoint: RationalTime.optional(),
    })
    .strict(),
  TrimClip: z
    .object({
      clipId: Uuid,
      inPoint: RationalTime.optional(),
      outPoint: RationalTime.optional(),
      duration: RationalTime.optional(),
      start: RationalTime.optional(),
    })
    .strict()
    .refine(
      (v) => v.inPoint !== undefined || v.outPoint !== undefined || v.duration !== undefined || v.start !== undefined,
      'Provide a trim or move field',
    ),
  MoveClip: z.object({ clipId: Uuid, start: RationalTime }).strict(),
  SplitClip: z.object({ clipId: Uuid, at: RationalTime }).strict(),
  RemoveClip: z.object({ clipId: Uuid }).strict(),
  ReorderClips: z.object({ trackId: Uuid, clipIds: z.array(Uuid).min(1) }).strict(),
  RestoreTrackSnapshot: z
    .object({
      trackId: Uuid,
      clips: z.array(TrackClipSnapshot).max(1000),
    })
    .strict()
    .refine((value) => new Set(value.clips.map((clip) => clip.id)).size === value.clips.length, 'Clip ids must be unique')
    .refine(
      (value) => new Set(value.clips.map((clip) => clip.sortIndex)).size === value.clips.length,
      'Clip sort indexes must be unique',
    ),
  RippleDeleteRange: z
    .object({
      trackId: Uuid,
      start: RationalTime,
      duration: RationalTime.refine((value) => value.numerator > 0, 'Duration must be positive'),
    })
    .strict(),
  /** Pull linked audio earlier than video so dialogue leads the picture cut. */
  SetJCut: z
    .object({
      clipId: Uuid,
      lead: RationalTime.refine((value) => value.numerator > 0, 'J-cut lead must be positive'),
    })
    .strict(),
  /** Hold linked audio past the video cut so picture leads and sound lingers. */
  SetLCut: z
    .object({
      clipId: Uuid,
      lag: RationalTime.refine((value) => value.numerator > 0, 'L-cut lag must be positive'),
    })
    .strict(),
  SetClipEffects: z
    .object({
      clipId: Uuid,
      effects: ClipEffects.nullable(),
    })
    .strict(),
  ApplyPrimitive: z
    .object({
      name: EditPrimitiveName,
      clipId: Uuid,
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
  ProposeTimelineEdits: z.object({ instruction: z.string().trim().min(1).max(2000) }).strict(),
  PersistLocalEditProposal: z
    .object({
      instruction: z.string().trim().min(1).max(2000),
      proposal: EditProposalPayload,
      toolTrace: z.array(DirectorToolTraceEntry).max(100),
      director: LocalDirectorMetadata,
    })
    .strict(),
  RecordEditProposal: z.object({ agentRunId: Uuid, proposal: EditProposalPayload }).strict(),
  ApplyEditProposal: z.object({ agentRunId: Uuid }).strict(),
  UndoOperation: z.object({ operationId: Uuid }).strict(),
  ExportComposition: z
    .object({
      format: InterchangeFormat.default('STILLS_ZIP'),
      includePreviewMp4: z.boolean().default(false),
    })
    .strict(),
} as const;

export type CommandType = keyof typeof CommandPayloads;
export const COMMAND_TYPES = Object.keys(CommandPayloads) as CommandType[];
export type CommandPayload<T extends CommandType> = z.infer<(typeof CommandPayloads)[T]>;
export type CommandPayloadInput<T extends CommandType> = z.input<(typeof CommandPayloads)[T]>;

export const CommandEnvelope = z.object({
  type: z.enum(COMMAND_TYPES as [CommandType, ...CommandType[]]),
  version: z.number().int().min(1).default(1),
  idempotencyKey: z.string().min(8).max(128),
  expectedRevision: z.number().int().min(0),
  leaseToken: z.string().min(16).max(200).nullable().default(null),
  confirmed: z.boolean().default(false),
  payload: z.unknown(),
});
export type CommandEnvelope = z.infer<typeof CommandEnvelope>;
export type CommandEnvelopeInput = z.input<typeof CommandEnvelope>;

export interface CommandResult<R = unknown> {
  operationId: string;
  revision: number;
  replayed: boolean;
  result: R;
}

/** Returned with CONFIRMATION_REQUIRED so the client can show what it is confirming. */
export interface ConfirmationDetails {
  risk: 'MEDIUM' | 'HIGH';
  reasons: string[];
  estimatedCredits: number;
}
