import { type FilmFrame, frameAt, loadPicture } from './mediaArtwork';

/** Sizes the backing store to device pixels and returns a context in CSS pixels. */
function prepare(
  canvas: HTMLCanvasElement,
): { ctx: CanvasRenderingContext2D; width: number; height: number } | null {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const scale = window.devicePixelRatio || 1;
  const ctx = canvas.getContext('2d');
  if (!ctx || width === 0 || height === 0) return null;
  const backingWidth = Math.round(width * scale);
  const backingHeight = Math.round(height * scale);
  if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
    canvas.width = backingWidth;
    canvas.height = backingHeight;
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}

/** Loudest peak inside [from, to) of the source, so narrow transients survive when zoomed out. */
export function peakBetween(peaks: number[], durationSeconds: number, from: number, to: number): number {
  if (peaks.length === 0 || durationSeconds <= 0) return 0;
  const perSecond = peaks.length / durationSeconds;
  const first = Math.max(0, Math.floor(from * perSecond));
  const last = Math.min(peaks.length - 1, Math.max(first, Math.ceil(to * perSecond) - 1));
  let peak = 0;
  for (let i = first; i <= last; i += 1) peak = Math.max(peak, peaks[i]!);
  return peak;
}

/** Draws source seconds [from, to) across the canvas, mirrored around the centre line. */
export function drawWaveform(
  canvas: HTMLCanvasElement,
  waveform: { peaks: number[]; durationSeconds: number } | null,
  from: number,
  to: number,
  color: string,
  gain = 1,
): void {
  const surface = prepare(canvas);
  if (!surface) return;
  const { ctx, width, height } = surface;
  const middle = height / 2;
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(0, Math.floor(middle), width, 1);
  ctx.globalAlpha = 1;
  if (!waveform || to <= from) return;
  const perPixel = (to - from) / width;
  const pitch = 2;
  ctx.beginPath();
  for (let x = 0; x < width; x += pitch) {
    const at = from + x * perPixel;
    const level = Math.min(
      1,
      peakBetween(waveform.peaks, waveform.durationSeconds, at, at + perPixel * pitch) * gain,
    );
    const half = Math.max(0.5, level * (middle - 1));
    ctx.rect(x, middle - half, pitch - 0.5, half * 2);
  }
  ctx.fill();
}

/** Tiles sampled frames across a clip. Tiles are aligned to the clip start, so scrolling does not make them swim. */
export function drawFilmstrip(
  canvas: HTMLCanvasElement,
  input: { frames: FilmFrame[]; aspect: number; offsetPx: number; pxPerSec: number; inPoint: number; speed: number },
  onReady: () => void,
): void {
  const surface = prepare(canvas);
  if (!surface || input.frames.length === 0) return;
  const { ctx, width, height } = surface;
  const tile = Math.max(24, Math.round(height * input.aspect));
  for (let index = Math.floor(input.offsetPx / tile); index * tile < input.offsetPx + width; index += 1) {
    const left = index * tile;
    const frame = frameAt(input.frames, input.inPoint + ((left + tile / 2) / input.pxPerSec) * input.speed);
    const picture = frame ? loadPicture(frame.url, onReady) : null;
    if (!picture) continue;
    const x = left - input.offsetPx;
    ctx.drawImage(picture, x, 0, tile, height);
    ctx.fillStyle = 'rgb(0 0 0 / 45%)';
    ctx.fillRect(x + tile - 1, 0, 1, height);
  }
}
