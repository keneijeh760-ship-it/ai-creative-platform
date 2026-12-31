import type { ClipCrop, ClipTransform } from '@acp/contracts';
import { cropPart } from '../../../media-local/src/crop';

interface Size {
  width: number;
  height: number;
}

/**
 * How a cropped clip is shown in the preview, where the whole picture sits in the middle of the frame. `transform` goes
 * after the one for its place, which turns and scales about the middle of the frame.
 */
export function cropStyle(size: Size, frame: Size, crop: ClipCrop | null | undefined): { transform: string; clip: string; mask: Record<string, string> } | null {
  if (!crop || !size.width || !size.height) return null;
  const part = cropPart(size, crop);
  const fit = (width: number, height: number) => Math.min(frame.width / width, frame.height / height);
  const whole = fit(size.width, size.height);
  const grow = fit(size.width * part.width, size.height * part.height) / whole;
  // Shares of the frame from here on.
  const [wide, high] = [(size.width * whole) / frame.width, (size.height * whole) / frame.height];
  const box = { x: 0.5 - wide / 2 + part.x * wide, y: 0.5 - high / 2 + part.y * high, width: part.width * wide, height: part.height * high };
  const percent = (value: number) => `${(value * 100).toFixed(4)}%`;
  const along = (start: number, length: number) => percent(length > 0.9999 ? 0 : start / (1 - length));
  return {
    transform: `scale(${grow}) translate(${percent(0.5 - box.x - box.width / 2)}, ${percent(0.5 - box.y - box.height / 2)})`,
    clip: `inset(${[box.y, 1 - box.x - box.width, 1 - box.y - box.height, box.x].map(percent).join(' ')})`,
    mask: { 'mask-size': `${percent(box.width)} ${percent(box.height)}`, 'mask-position': `${along(box.x, box.width)} ${along(box.y, box.height)}` },
  };
}

/** The zoom of a clip about the middle of the frame, so that the crop can follow it. */
export const zoomStyle = (transform: ClipTransform | null | undefined): string => {
  if (!transform || transform.scale <= 1) return '';
  const { x, y, scale } = transform;
  return `translate(${(1 - scale) * (x - 0.5) * 100}%, ${(1 - scale) * (y - 0.5) * 100}%) scale(${scale})`;
};
