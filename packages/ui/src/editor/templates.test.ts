import { ClipEffects, type CompositionView, TextTitles } from '@acp/contracts';
import { describe, expect, it } from 'vitest';
import { TEXT_ANIMATIONS, TEXT_FONTS } from '../../../media-local/src/frame-layout';
import { FILTERS, MOTIONS, TRANSITIONS, VIDEO_EFFECTS } from '../../../media-local/src/visual-effects';
import { templateChange, TEMPLATES } from './templates';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const time = (seconds: number) => ({ numerator: Math.round(seconds * 30), denominator: 30 });
const clip = (n: number, start: number, seconds: number, effects: ClipEffects | null = null) => ({ id: id(n), start: time(start), duration: time(seconds), inPoint: time(0), effects });
const composition = (clips: unknown[], top: unknown[] = [], titles: unknown[] = []) =>
  ({
    tracks: [
      { id: id(100), kind: 'VIDEO', role: 'PRIMARY_VIDEO', sortIndex: 0, locked: false, clips },
      { id: id(101), kind: 'VIDEO', role: 'BROLL', sortIndex: 1, locked: false, clips: top },
    ],
    titles,
  }) as unknown as CompositionView;
let next = 0;
const newId = () => id(1000 + next++);

describe('templates', () => {
  it('use only looks that this version has', () => {
    const known = (list: readonly { id: string }[], name: string | undefined) => expect(!name || list.some((item) => item.id === name), name).toBe(true);
    for (const template of TEMPLATES) {
      known(FILTERS, template.filter?.id);
      known(TRANSITIONS, template.transition?.id);
      template.motions?.forEach((name) => known(MOTIONS, name));
      template.videoEffects?.forEach((effect) => known(VIDEO_EFFECTS, effect.id));
      for (const style of [template.captions, ...template.texts.map((text) => text.style)]) {
        known(TEXT_FONTS, style?.font);
        known(TEXT_ANIMATIONS, style?.animation);
      }
    }
  });

  it('change only the look of the main clips, in a form that can be saved', () => {
    const kept: ClipEffects = { speed: 2, audio: { gainDb: -6 }, look: { temperature: 0.2 }, captions: { preset: 'hormozi_pop', cues: [{ startSeconds: 0, endSeconds: 1, text: 'hi' }] } };
    for (const template of TEMPLATES) {
      const change = templateChange(template, composition([clip(1, 0, 3, kept), clip(2, 3, 0.6), clip(3, 5, 4)], [clip(4, 0, 2, { layout: { x: 0.5, y: 0.5, scale: 0.3 } })]), newId)!;
      expect(change.clips!.map((item) => item.clipId)).toEqual([id(1), id(2), id(3)]);
      for (const { effects } of change.clips!) if (effects) expect(ClipEffects.safeParse(effects).success, template.id).toBe(true);
      expect(TextTitles.safeParse(change.titles).success, template.id).toBe(true);
      const [first, second, third] = change.clips!.map((item) => item.effects);
      expect(first).toMatchObject({ speed: 2, audio: { gainDb: -6 }, look: { temperature: 0.2 }, captions: { cues: [{ text: 'hi' }] } });
      // Only clips that touch have something to change from.
      expect([first?.transitionIn, third?.transitionIn]).toEqual([undefined, undefined]);
      if (template.transition) expect(second!.transitionIn!.seconds).toBeLessThanOrEqual(0.2001);
      for (const title of change.titles!) expect(title.startSeconds + title.durationSeconds).toBeLessThanOrEqual(9.0001);
    }
  });

  it('replace the words of the last template but not the words of the person', () => {
    const [one, two] = [TEMPLATES[0]!, TEMPLATES[1]!];
    const first = templateChange(one, composition([clip(1, 0, 10)]), newId)!.titles!;
    const edited = first.map((title, i) => (i === 0 ? { ...title, text: 'My shop' } : title));
    const titles = templateChange(two, composition([clip(1, 0, 10)], [], edited), newId)!.titles!;
    expect(titles.map((title) => title.text)).toEqual(['My shop', ...two.texts.map((text) => text.text)]);
    expect(templateChange(one, composition([]), newId)).toBeNull();
  });
});
