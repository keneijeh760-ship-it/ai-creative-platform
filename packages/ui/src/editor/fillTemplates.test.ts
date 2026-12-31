import { ClipEffects, type CompositionView, rationalToSeconds, TextTitles } from '@acp/contracts';
import { describe, expect, it } from 'vitest';
import { TEXT_ANIMATIONS, TEXT_FONTS } from '../../../media-local/src/frame-layout';
import { TRANSITIONS } from '../../../media-local/src/visual-effects';
import { FILL_TEMPLATES, type FillAsset, type FillTemplate, fillTemplate, savedTemplates, saveTemplates, templateFrom } from './fillTemplates';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const time = (seconds: number) => ({ numerator: Math.round(seconds * 30), denominator: 30 });
const clip = (n: number, start: number, seconds: number, effects: ClipEffects | null = null) => ({ id: id(n), start: time(start), duration: time(seconds), inPoint: time(0), effects });
const composition = (clips: unknown[] = [], titles: unknown[] = []) =>
  ({ frameRate: { numerator: 30, denominator: 1 }, width: 1080, height: 1920, tracks: [{ id: id(100), kind: 'VIDEO', role: 'PRIMARY_VIDEO', sortIndex: 0, locked: false, clips }], titles }) as unknown as CompositionView;
const video = (n: number, durationSeconds: number): FillAsset => ({ id: id(n), kind: 'VIDEO', durationSeconds });
const photo = (n: number): FillAsset => ({ id: id(n), kind: 'IMAGE', durationSeconds: null });
let next = 0;
const options = { replace: true, newId: () => id(1000 + next++) };
const named = (name: string) => FILL_TEMPLATES.find((item) => item.id === name)!;
const pictures = (made: NonNullable<ReturnType<typeof fillTemplate>>) =>
  made.fill.clips
    .filter((item) => item.trackKind === 'VIDEO')
    .map((item) => ({ asset: item.assetId, start: rationalToSeconds(item.start), length: rationalToSeconds(item.duration), from: rationalToSeconds(item.inPoint), effects: item.effects }));

/** Nothing overlaps, no gap, nothing past the end of a file, and no moment shown twice. */
function check(made: NonNullable<ReturnType<typeof fillTemplate>>, assets: FillAsset[]) {
  const list = pictures(made);
  let end = list[0]!.start;
  const shown = new Map<string, number>();
  for (const item of list) {
    expect(item.start).toBeCloseTo(end, 3);
    end = item.start + item.length;
    const asset = assets.find((one) => one.id === item.asset)!;
    if (asset.kind === 'IMAGE') expect(shown.has(asset.id)).toBe(false);
    else expect(item.from + item.length).toBeLessThanOrEqual(asset.durationSeconds! + 0.001);
    expect(item.from).toBeGreaterThanOrEqual((shown.get(item.asset) ?? 0) - 0.001);
    shown.set(item.asset, item.from + item.length);
    if (item.effects) expect(ClipEffects.safeParse(item.effects).success).toBe(true);
  }
  expect(TextTitles.safeParse(made.titles).success).toBe(true);
  for (const title of made.titles) expect(title.startSeconds + title.durationSeconds).toBeLessThanOrEqual(end + 0.001);
}

describe('templates with places', () => {
  it('fill every place when there are enough clips, with looks that this version has', () => {
    for (const template of FILL_TEMPLATES) {
      const assets = template.places.map((_, i) => (i % 3 ? video(i + 1, 8) : photo(i + 1)));
      const made = fillTemplate(template, assets, composition(), options)!;
      check(made, assets);
      expect([made.filled, made.titles.length], template.id).toEqual([template.places.length, template.texts.length]);
      expect(made.seconds).toBeCloseTo(template.places.reduce((sum, place) => sum + place.seconds, 0), 1);
      for (const { style } of template.texts) {
        if (style?.font) expect(TEXT_FONTS.map((font) => font.id)).toContain(style.font);
        if (style?.animation) expect(TEXT_ANIMATIONS.map((item) => item.id)).toContain(style.animation);
      }
      for (const { effects } of template.places) if (effects?.transitionIn) expect(TRANSITIONS.map((item) => item.id)).toContain(effects.transitionIn.id);
    }
  });

  it('make a place shorter for a short clip, and move the rest up', () => {
    const assets = [video(1, 9), video(2, 1), video(3, 9), video(4, 9), video(5, 9)];
    const made = fillTemplate(named('tips'), assets, composition(), options)!;
    check(made, assets);
    expect(pictures(made).map((item) => item.length)).toEqual([2.5, 1, 3, 3, 2]);
    // Every line of the list still comes with its own clip.
    expect(made.titles[1]!.graphic!.times).toEqual([0, 1, 4]);
  });

  it('use other parts of a long video when there are fewer clips, and end early when nothing is left', () => {
    const one = [video(1, 60)];
    const whole = fillTemplate(named('tips'), one, composition(), options)!;
    check(whole, one);
    expect(whole.filled).toBe(5);

    const photos = [photo(1), photo(2), photo(3)];
    const part = fillTemplate(named('tips'), photos, composition(), options)!;
    check(part, photos);
    expect([part.filled, part.places]).toEqual([3, 5]);
    expect(part.titles.map((title) => title.text)).toEqual(['3 tips for you', 'First tip\nSecond tip']);
    expect(fillTemplate(named('tips'), [], composition(), options)).toBeNull();
  });

  it('go on in the same way with more clips, and keep the end at the end', () => {
    const assets = Array.from({ length: 20 }, (_, i) => video(i + 1, 5));
    const made = fillTemplate(named('quick'), assets, composition(), options)!;
    check(made, assets);
    expect(made.filled).toBe(20);
    expect(pictures(made).filter((item) => item.effects?.fadeOutSeconds)).toHaveLength(1);
    expect(pictures(made).at(-1)!.effects!.fadeOutSeconds).toBe(0.3);
    expect(fillTemplate(named('tips'), assets, composition(), options)!.filled).toBe(5);
  });

  it('change the picture on the beat, and find it again after a short clip', () => {
    const beats = Array.from({ length: 80 }, (_, i) => 0.37 + i * 0.5);
    const music = { assetId: id(500), durationSeconds: 40, beats, every: 1 as const };
    const assets = Array.from({ length: 12 }, (_, i) => video(i + 1, i === 4 ? 0.3 : 5));
    const on = (every: 1 | 2) => {
      const made = fillTemplate(named('quick'), assets, composition(), { ...options, music: { ...music, every } })!;
      check(made, assets);
      const sound = made.fill.clips.at(-1)!;
      expect([sound.trackKind, rationalToSeconds(sound.start)]).toEqual(['AUDIO', 0]);
      expect(rationalToSeconds(sound.inPoint)).toBeCloseTo(0.37, 3);
      expect(rationalToSeconds(sound.duration)).toBeCloseTo(made.seconds, 3);
      return pictures(made).map((item) => item.start);
    };
    const starts = on(1);
    // Only the clip after the short one starts off the beat. The first place keeps about its length for its title.
    expect(starts[1]).toBeCloseTo(1, 3);
    expect(starts.filter((start) => Math.abs(start * 2 - Math.round(start * 2)) > 0.01)).toHaveLength(1);
    expect(on(2).filter((start) => Math.abs(start - Math.round(start)) > 0.01)).toHaveLength(1);
  });

  it('go after what is there unless that is taken off', () => {
    const old = { id: id(900), startSeconds: 0, durationSeconds: 2, text: 'Mine' };
    const now = composition([clip(1, 0, 4)], [old]);
    const after = fillTemplate(named('tips'), [video(1, 60)], now, { ...options, replace: false })!;
    expect(pictures(after)[0]!.start).toBe(4);
    expect(after.titles.map((title) => title.startSeconds).slice(0, 2)).toEqual([0, 4]);
    expect(fillTemplate(named('tips'), [video(1, 60)], now, options)!.titles).not.toContain(old);
  });

  it('are made from a timeline, saved, and give the same timeline again', () => {
    const look: ClipEffects = { look: { id: 'crisp' }, audio: { gainDb: -6 }, transitionIn: { id: 'dip_white', seconds: 0.2 } };
    const titles = [{ id: id(901), startSeconds: 0.5, durationSeconds: 1, text: 'Hi' }, { id: id(902), startSeconds: 1, durationSeconds: 3, text: 'Over two' }];
    const made = templateFrom(composition([clip(1, 0, 2), clip(2, 2, 3, look)], titles), 'Mine', 'own')!;
    const files = new Map<string, string>();
    const storage = { getItem: (key: string) => files.get(key) ?? null, setItem: (key: string, value: string) => void files.set(key, value) };
    expect(saveTemplates([made], storage)).toBe(true);
    const [again] = savedTemplates(storage);
    expect(again).toEqual(made);
    const filled = fillTemplate(again!, [video(1, 9), video(2, 9)], composition(), options)!;
    expect(pictures(filled).map((item) => [item.start, item.length])).toEqual([[0, 2], [2, 3]]);
    expect(pictures(filled)[1]!.effects).toEqual({ look: look.look, transitionIn: look.transitionIn });
    expect(filled.titles.map((title) => [title.text, title.startSeconds])).toEqual([['Hi', 0.5], ['Over two', 1]]);

    storage.setItem('clipaide.templates', JSON.stringify([{ ...made, places: [{ seconds: -1 }] }, { ...made, texts: [{ from: 0, text: '' }] }, made] satisfies FillTemplate[]));
    expect(savedTemplates(storage)).toHaveLength(1);
    storage.setItem('clipaide.templates', 'broken');
    expect(savedTemplates(storage)).toEqual([]);
  });
});
