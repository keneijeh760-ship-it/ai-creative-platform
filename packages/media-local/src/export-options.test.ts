import { describe, expect, it } from 'vitest';
import { DEFAULT_EXPORT, exportSize, forExport, parseExportOptions } from './export-options';

const project = { width: 1080, height: 1920, frameRate: { numerator: 30000, denominator: 1001 } };

describe('export options', () => {
  it('leaves the project as it is by default', () => {
    expect(forExport(project, DEFAULT_EXPORT)).toEqual(project);
    expect(parseExportOptions(undefined)).toEqual(DEFAULT_EXPORT);
  });
  it('sizes the shorter side and keeps the shape', () => {
    expect(exportSize(project, 720)).toEqual({ width: 720, height: 1280 });
    expect(exportSize({ width: 1920, height: 1080 }, 2160)).toEqual({ width: 3840, height: 2160 });
    expect(exportSize({ width: 1440, height: 1080 }, 720)).toEqual({ width: 960, height: 720 });
  });
  it('gives H.264 even sides only', () => {
    const { width, height } = exportSize({ width: 1000, height: 1778 }, 720);
    expect([width % 2, height % 2]).toEqual([0, 0]);
  });
  it('refuses anything that is not on the lists', () => {
    for (const bad of [{ size: 99999 }, { frameRate: 0 }, { quality: 'x' }, { kind: 'GIF' }]) expect(() => parseExportOptions({ ...DEFAULT_EXPORT, ...bad })).toThrow('Invalid export options');
  });
});
