import { describe, expect, test } from 'vitest';
import { cropBox } from '../../../media-local/src/crop';
import { gridLayouts } from './photoGrid';

const shapes = [{ width: 1920, height: 1080 }, { width: 1080, height: 1920 }, { width: 1080, height: 1080 }, { width: 3000, height: 1000 }];
const frames = [{ width: 1920, height: 1080 }, { width: 1080, height: 1920 }, { width: 1080, height: 1080 }];

describe('photo grid', () => {
  test.each(frames.flatMap((frame) => [2, 3, 4].map((count) => [`${count} pictures in ${frame.width}x${frame.height}`, count, frame] as const)))('%s fill their places and do not overlap or leave the frame', (_, count, frame) => {
    const boxes = gridLayouts(shapes.slice(0, count), frame).map(({ layout: { x, y, scale }, crop }, i) => {
      const { width, height } = cropBox(shapes[i]!, crop);
      const fit = Math.min(frame.width / width, frame.height / height) * scale;
      const [w, h] = [width * fit, height * fit];
      return { left: x * frame.width - w / 2, right: x * frame.width + w / 2, top: y * frame.height - h / 2, bottom: y * frame.height + h / 2 };
    });
    expect(boxes).toHaveLength(count);
    // Only the gaps stay free.
    const covered = boxes.reduce((sum, box) => sum + (box.right - box.left) * (box.bottom - box.top), 0) / (frame.width * frame.height);
    expect(covered).toBeGreaterThan(0.9);
    boxes.forEach((a, i) => {
      expect(Math.min(a.left, a.top)).toBeGreaterThanOrEqual(0);
      expect(a.right).toBeLessThanOrEqual(frame.width);
      expect(a.bottom).toBeLessThanOrEqual(frame.height);
      for (const b of boxes.slice(i + 1)) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
    });
  });
});
