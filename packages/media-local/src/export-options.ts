/**
 * What the user can choose for an export. Pure, with no imports, because the export window, the desktop app and the
 * browser all read it. Size and frame rate change the composition that is rendered, so both engines follow them without
 * code of their own.
 */
export const EXPORT_SIZES = [720, 1080, 1440, 2160] as const;
export const EXPORT_FRAME_RATES = [24, 25, 30, 50, 60] as const;
export const EXPORT_QUALITIES = [
  { id: 'small', label: 'Smaller file' },
  { id: 'standard', label: 'Standard' },
  { id: 'high', label: 'Best' },
] as const;

export type ExportQuality = (typeof EXPORT_QUALITIES)[number]['id'];

export interface ExportOptions {
  /** `SOUND` leaves the picture out and makes an M4A file. */
  kind: 'VIDEO' | 'SOUND';
  /** Pixels on the shorter side. Null keeps the size of the project. */
  size: (typeof EXPORT_SIZES)[number] | null;
  /** Frames in a second. Null keeps the rate of the project. */
  frameRate: (typeof EXPORT_FRAME_RATES)[number] | null;
  quality: ExportQuality;
}

export const DEFAULT_EXPORT: ExportOptions = { kind: 'VIDEO', size: null, frameRate: null, quality: 'standard' };

/** Checks options that come from another process. Nothing given means the defaults. */
export function parseExportOptions(value: unknown): ExportOptions {
  if (value === undefined || value === null) return DEFAULT_EXPORT;
  const { kind, size, frameRate, quality } = value as ExportOptions;
  if (
    !['VIDEO', 'SOUND'].includes(kind) ||
    !(size === null || EXPORT_SIZES.includes(size)) ||
    !(frameRate === null || EXPORT_FRAME_RATES.includes(frameRate)) ||
    !EXPORT_QUALITIES.some(({ id }) => id === quality)
  )
    throw new Error('Invalid export options');
  return { kind, size, frameRate, quality };
}

export function exportSize({ width, height }: { width: number; height: number }, size: ExportOptions['size']): { width: number; height: number } {
  if (size === null) return { width, height };
  const scale = size / Math.min(width, height);
  const even = (side: number) => Math.round((side * scale) / 2) * 2;
  return { width: even(width), height: even(height) };
}

/** The composition as it is rendered: the same edit at the chosen size and frame rate. */
export function forExport<T extends { width: number; height: number; frameRate: { numerator: number; denominator: number } }>(composition: T, { size, frameRate }: ExportOptions): T {
  return { ...composition, ...exportSize(composition, size), ...(frameRate === null ? {} : { frameRate: { numerator: frameRate, denominator: 1 } }) };
}

export const exportExtension = ({ kind }: ExportOptions): 'mp4' | 'm4a' => (kind === 'SOUND' ? 'm4a' : 'mp4');
