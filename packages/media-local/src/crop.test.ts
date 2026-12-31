import { describe, expect, test } from 'vitest';
import { cropBox, cropPart, cropToShape, dragCrop } from './crop';

const HD = { width: 1920, height: 1080 };

describe('crop', () => {
  test('keeps even pixels inside the picture', () => {
    expect(cropBox(HD, { left: 0.25, top: 0, right: 0.25, bottom: 0.5 })).toEqual({ x: 480, y: 0, width: 960, height: 540 });
    for (const size of [HD, { width: 853, height: 481 }, { width: 3, height: 3 }])
      for (const crop of [{ left: 0.333, top: 0.111, right: 0.2, bottom: 0.01 }, { left: 0.95, top: 0, right: 0, bottom: 0.95 }]) {
        const box = cropBox(size, crop);
        for (const side of Object.values(box)) expect(side % 2).toBe(0);
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(2);
        expect(box.x + box.width).toBeLessThanOrEqual(size.width);
        expect(box.y + box.height).toBeLessThanOrEqual(size.height);
      }
    expect(cropPart(HD, null)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  test('cuts to a shape around a middle', () => {
    const upright = cropBox(HD, cropToShape(HD, 9 / 16));
    expect(Math.abs(upright.width / upright.height - 9 / 16)).toBeLessThan(0.003);
    expect(upright.x).toBe(Math.round((1920 - upright.width) / 4) * 2);
    expect(cropToShape(HD, 1, { x: 1, y: 0.5 })).toMatchObject({ top: 0, right: 0, bottom: 0 });
    expect(cropToShape(HD, 4)).toMatchObject({ left: 0, right: 0 });
  });

  test('handles stop at the edges and at the smallest size', () => {
    const crop = { left: 0.2, top: 0.2, right: 0.2, bottom: 0.2 };
    expect(dragCrop(crop, ['left', 'top'], -1, 5)).toEqual({ left: 0, top: 0.75, right: 0.2, bottom: 0.2 });
    const moved = dragCrop(crop, ['left', 'top', 'right', 'bottom'], 1, -1);
    expect(moved.left).toBeCloseTo(0.4);
    expect(moved).toMatchObject({ right: 0, top: 0, bottom: 0.4 });
  });
});
