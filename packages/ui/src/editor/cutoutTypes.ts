import type { CutoutPiece, CutoutPlan } from '../../../media-local/src/cutout';
import type { LocalMediaAsset } from '../platform';

/** Gives out the pictures of a clip in small groups and keeps the masks that come back. One job at a time. */
export interface CutoutApi {
  begin(projectId: string, piece: CutoutPiece): Promise<CutoutPlan & { jobId: string }>;
  /** Pictures of 256 by 256 as RGBA, one after the other. Null after the last. */
  next(jobId: string): Promise<Uint8Array<ArrayBuffer> | null>;
  /** One byte for each point, for the pictures of the last `next`. */
  write(jobId: string, masks: Uint8Array<ArrayBuffer>): Promise<void>;
  /** The mask as media of the project. */
  finish(jobId: string): Promise<LocalMediaAsset>;
  cancel(jobId: string): Promise<void>;
}
