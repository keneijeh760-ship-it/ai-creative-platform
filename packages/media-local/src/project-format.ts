/** The sizes and frame rates a project can have. Pure, because the project store and the interface both read it. */
import { exportSize } from './export-options';
import type { FrameShapeId, FrameSize } from './frame-layout';

/** Pixels on the shorter side of the picture. */
export const PROJECT_SIZES = [
  { id: 1080, label: '1080p' },
  { id: 1440, label: '1440p' },
  { id: 2160, label: '4K' },
] as const;
export type ProjectSize = (typeof PROJECT_SIZES)[number]['id'];
export const PROJECT_FRAME_RATES = [24, 25, 30, 50, 60] as const;
export type ProjectFrameRate = (typeof PROJECT_FRAME_RATES)[number];

/** What a new project can start with. What is left out is wide, 1080p and 30 frames in a second. */
export interface ProjectFormat {
  shape?: FrameShapeId;
  size?: ProjectSize;
  frameRate?: ProjectFrameRate;
}

export const projectSize = (value: unknown): ProjectSize | undefined => PROJECT_SIZES.find((size) => size.id === value)?.id;
export const projectFrameRate = (value: unknown): ProjectFrameRate | undefined => PROJECT_FRAME_RATES.find((rate) => rate === value);

export const sizeOf = (frame: FrameSize): ProjectSize | undefined => projectSize(Math.min(frame.width, frame.height));
/** The same shape with another number of pixels. */
export const atSize = (frame: FrameSize, size: ProjectSize): FrameSize => exportSize(frame, size);
