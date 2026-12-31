import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { captionMeasure } from './caption-fonts';
import { buildAssDocument } from './captions-ass';
import { bend, captionLayout, drawnLook, TEXT_FONTS, type TextLook, textMove } from './frame-layout';

const frame = { width: 1920, height: 1080 };
const measure = await captionMeasure(new Set(TEXT_FONTS.map(({ family }) => family)));
const events = (text: string, style: TextLook) =>
  buildAssDocument([{ preset: 'title', style, cues: [{ startSeconds: 0, endSeconds: 2, text }] }], frame, measure)
    .split('\n')
    .filter((line) => line.startsWith('Dialogue'));

describe('looks of a text', () => {
  it('leaves out what cannot be drawn with holes or bent lines, and nothing else', () => {
    const look: TextLook = { font: 'anton', glow: '#ff0000', gradient: '#00ff00', highlight: '#0000ff', animation: 'pop', angle: 10 };
    expect(drawnLook(look)).toBe(look);
    expect(drawnLook({ ...look, cutout: true })).toEqual({ font: 'anton', angle: 10, cutout: true, box: { color: '#ffffff', opacity: 1 } });
    expect(drawnLook({ ...look, animation: 'fade', curve: 40 })).toEqual({ font: 'anton', animation: 'fade', highlight: '#0000ff', curve: 40 });
  });

  it('changes from the first colour to the second in bands without gaps', () => {
    const lines = events('Hi', { color: '#000000', gradient: '#ffffff', size: 2 });
    const clips = lines.map((line) => /\\clip\(0,(\d+),1920,(\d+)\)/.exec(line)!.slice(1).map(Number));
    expect(lines.length).toBeGreaterThan(20);
    expect([clips[0]![0], clips.at(-1)![1]]).toEqual([0, 1080]);
    clips.slice(1).forEach(([top], i) => expect(top).toBe(clips[i]![1]));
  });

  it('cuts letters out of the box, but not writing from right to left', () => {
    expect(events('Hi', { cutout: true })).toHaveLength(1);
    expect(events('Hi', { cutout: true })[0]).toMatch(/\\iclip\(m [\d.-]+/);
    expect(events('שלום', { cutout: true })[0]).not.toContain('iclip');
  });

  it('bends lines about the middle, up or down', () => {
    for (const curve of [90, -90]) {
      const arc = bend(captionLayout('hormozi_pop', frame, { curve, position: { x: 0.5, y: 0.5 } }), 800, [540], 100);
      const [left, middle, right] = [-400, 0, 400].map((along) => arc.at(along, 540));
      expect(middle!.x).toBe(960);
      expect(left!.y).toBeCloseTo(right!.y, 6);
      expect(Math.sign(left!.y - middle!.y)).toBe(Math.sign(curve));
      expect((left!.y + middle!.y) / 2).toBeCloseTo(540, 6);
      expect(right!.angle).toBeCloseTo(curve / 2, 6);
    }
  });

  it('brings turned text with a shadow back to where libass moves it from', () => {
    // At a quarter turn libass moves it by the shadow twice, straight up or to the left.
    const at = (angle: number, box?: TextLook['box']) => /\\pos\(([\d.]+),([\d.]+)\)/.exec(events('Hi', { angle, box, position: { x: 0.5, y: 0.5 } })[0]!)!.slice(1).map(Number);
    const back = at(90)[0]! - 960;
    expect(back).toBeGreaterThan(1);
    expect([at(0), at(90), at(-90)]).toEqual([[960, 540], [960 + back, 540], [960, 540 + back]]);
    expect(at(90, { color: '#000000', opacity: 1 })).toEqual([960, 540]);
  });

  it('keeps the rule off that changes letters by their neighbours, which is not used for bent and spaced text', () => {
    for (const { id, file } of TEXT_FONTS.filter((font) => ['pacifico', 'playpen'].includes(font.id))) {
      const data = readFileSync(new URL(`../fonts/${file}`, import.meta.url));
      const record = Array.from({ length: data.readUInt16BE(4) }, (_, i) => 12 + i * 16).find((at) => data.toString('latin1', at, at + 4) === 'GSUB')!;
      const rules = data.readUInt32BE(record + 8);
      const list = rules + data.readUInt16BE(rules + 6);
      const used = Array.from({ length: data.readUInt16BE(list) }, (_, i) => list + 2 + i * 6)
        .filter((at) => data.toString('latin1', at, at + 4) === 'calt')
        .map((at) => data.readUInt16BE(list + data.readUInt16BE(at + 4) + 2));
      expect(used.every((count) => count === 0), id).toBe(true);
    }
  });

  it('gets sharp in time, also when the text is short', () => {
    const { soft } = textMove({ animation: 'blur' }, 0.2)!;
    expect(soft!.until).toBeLessThan(0.2);
    expect(events('Hi', { animation: 'blur' })).toHaveLength(2);
  });
});
