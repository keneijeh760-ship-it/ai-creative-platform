import { z } from 'zod';

export const WorkspaceMode = z.enum(['SIMPLE', 'GUIDED', 'ADVANCED']);
export type WorkspaceMode = z.infer<typeof WorkspaceMode>;

export const OwnerType = z.enum(['USER', 'ORGANIZATION']);
export type OwnerType = z.infer<typeof OwnerType>;

export const ActorType = z.enum(['USER', 'AGENT', 'SYSTEM']);
export type ActorType = z.infer<typeof ActorType>;

export const RiskLevel = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export type RiskLevel = z.infer<typeof RiskLevel>;

export const DirectionStatus = z.enum(['PROPOSED', 'APPROVED', 'REJECTED', 'SUPERSEDED']);
export type DirectionStatus = z.infer<typeof DirectionStatus>;

export const AgentRunStatus = z.enum(['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED']);
export type AgentRunStatus = z.infer<typeof AgentRunStatus>;

export const GenerationStatus = z.enum([
  'QUEUED',
  'RUNNING',
  'SUCCEEDED',
  'PARTIALLY_SUCCEEDED',
  'FAILED',
  'CANCELED',
]);
export type GenerationStatus = z.infer<typeof GenerationStatus>;

export const TERMINAL_GENERATION_STATUSES: readonly GenerationStatus[] = [
  'SUCCEEDED',
  'PARTIALLY_SUCCEEDED',
  'FAILED',
  'CANCELED',
];

export const ModelSelectionMode = z.enum(['AUTO', 'RECOMMENDED', 'MANUAL']);
export type ModelSelectionMode = z.infer<typeof ModelSelectionMode>;

export const AspectRatio = z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']);
export type AspectRatio = z.infer<typeof AspectRatio>;

export const AssetKind = z.enum(['IMAGE', 'VIDEO', 'AUDIO', 'OTHER']);
export type AssetKind = z.infer<typeof AssetKind>;

export const AssetSource = z.enum(['GENERATED', 'UPLOADED', 'LOCAL_IMPORT']);
export type AssetSource = z.infer<typeof AssetSource>;

export const AssetLocality = z.enum(['LOCAL_ONLY', 'INDEXED_CLOUD', 'CLOUD_MASTER']);
export type AssetLocality = z.infer<typeof AssetLocality>;

export const Modality = z.enum(['TEXT', 'IMAGE']);
export type Modality = z.infer<typeof Modality>;

export const ModelOperation = z.enum(['BRIEF_INTERPRETATION', 'TEXT_TO_IMAGE', 'TIMELINE_EDIT']);
export type ModelOperation = z.infer<typeof ModelOperation>;

export const TrackKind = z.enum(['VIDEO', 'AUDIO']);
export type TrackKind = z.infer<typeof TrackKind>;

export const TrackRole = z.enum(['PRIMARY_VIDEO', 'BROLL', 'PRIMARY_AUDIO', 'MUSIC', 'SFX']);
export type TrackRole = z.infer<typeof TrackRole>;

export const InterchangeFormat = z.enum(['FCPXML', 'PREMIERE_XML', 'CAPCUT_JSON', 'STILLS_ZIP']);
export type InterchangeFormat = z.infer<typeof InterchangeFormat>;

export const ExportStatus = z.enum(['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED']);
export type ExportStatus = z.infer<typeof ExportStatus>;

export const UploadStatus = z.enum(['PENDING', 'COMPLETED', 'EXPIRED', 'ABORTED']);
export type UploadStatus = z.infer<typeof UploadStatus>;

/** Pixel dimensions used for each aspect ratio. Providers may round to their supported sizes. */
export const ASPECT_RATIO_DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  '1:1': { width: 1024, height: 1024 },
  '16:9': { width: 1344, height: 768 },
  '9:16': { width: 768, height: 1344 },
  '4:3': { width: 1152, height: 864 },
  '3:4': { width: 864, height: 1152 },
};
