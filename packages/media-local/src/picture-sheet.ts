import { runBinary } from './ffmpeg';

/** One moment of a video, or a still picture when `at` is null. */
export interface SheetPiece {
  path: string;
  at: number | null;
}
export const SHEET_COLUMNS = 4;
export const MAX_SHEET_PICTURES = 16;

/** Puts small pictures side by side in one JPEG, in rows of four. Everything happens on this computer. */
export async function pictureSheet(pieces: readonly SheetPiece[], upright: boolean, signal?: AbortSignal): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  if (pieces.length === 0 || pieces.length > MAX_SHEET_PICTURES) throw new Error(`Choose 1 to ${MAX_SHEET_PICTURES} pictures.`);
  const [width, height] = upright ? [216, 384] : [320, 180];
  const rows = Math.ceil(pieces.length / SHEET_COLUMNS);
  const inputs = pieces.flatMap(({ path, at }) => [...(at === null ? [] : ['-ss', at.toFixed(3)]), '-i', path]);
  const cells = pieces.map((_, i) => `[${i}:v:0]trim=end_frame=1,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuvj420p,setpts=PTS-STARTPTS[c${i}]`);
  const graph = `${cells.join(';')};${pieces.map((_, i) => `[c${i}]`).join('')}concat=n=${pieces.length}:v=1:a=0,tile=${SHEET_COLUMNS}x${rows}[sheet]`;
  const { stdout } = await runBinary('ffmpeg', ['-v', 'error', ...inputs, '-filter_complex', graph, '-map', '[sheet]', '-frames:v', '1', '-q:v', '5', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'], { signal });
  if (stdout.length === 0) throw new Error('No picture could be read.');
  return { bytes: new Uint8Array(stdout), width: width * SHEET_COLUMNS, height: height * rows };
}

/** Spreads the pictures over the files: one of each when there are many, more of each when there are few. Leaves out first and last moments, which are often black. */
export function sheetMoments<T extends { id: string; seconds: number | null }>(files: readonly T[], most = 12): { file: T; at: number | null }[] {
  const limit = Math.min(most, MAX_SHEET_PICTURES);
  if (files.length >= limit) return Array.from({ length: limit }, (_, i) => files[Math.floor(((i + 0.5) * files.length) / limit)]!).map((file) => ({ file, at: file.seconds === null ? null : file.seconds / 2 }));
  const each = Math.floor(limit / files.length);
  return files.flatMap((file): { file: T; at: number | null }[] => (file.seconds === null ? [{ file, at: null }] : Array.from({ length: each }, (_, i) => ({ file, at: (file.seconds! * (i + 0.5)) / each }))));
}
