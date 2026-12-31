import { describe, expect, it } from 'vitest';
import type { Loudness } from '../../../media-local/src/loudness';
import type { SoundPart } from '../../../media-local/src/voice';
import { type ClipLevel, planLevels } from './evenLevels';

const level = (clipId: string, lufs: number, peakDb: number, extra: Partial<ClipLevel> = {}): ClipLevel => ({ clipId, assetId: 'a', settings: null, part: { assetId: 'a', from: 0, seconds: 10 }, lufs, peakDb, ...extra });
const none = async () => null;
const copies: string[] = [];
const copy = async (assetId: string, settings: object) => {
  copies.push(JSON.stringify([assetId, settings]));
  return `${assetId}-copy`;
};
const measured = (found: Loudness) => async (parts: SoundPart[]) => parts.map(() => found);

describe('one level for several clips', () => {
  it('uses the volume alone when the peaks allow it', async () => {
    const changes = await planLevels([level('one', -20, -9), level('two', -12, -1)], none, async () => []);
    expect(changes).toEqual([
      { clipId: 'one', audio: { gainDb: 4 }, quiet: false },
      { clipId: 'two', audio: { gainDb: -4 }, quiet: false },
    ]);
  });

  it('makes one copy for clips of one file whose peaks would clip, and measures that copy', async () => {
    copies.length = 0;
    const changes = await planLevels([level('one', -30, -8, { settings: { noise: true } }), level('two', -28, -8, { settings: { noise: true } })], copy, measured({ lufs: -16.2, peakDb: -1.5, pauses: 0.3 }));
    expect(copies).toEqual(['["a",{"noise":true,"even":true}]']);
    for (const change of changes) expect(change).toMatchObject({ audio: { gainDb: 0.2, cleanAssetId: 'a-copy', cleanWith: { noise: true, even: true } }, quiet: false });
  });

  it('never raises a peak over the limit, and says so when a clip stays quiet', async () => {
    const [change] = await planLevels([level('one', -30, -8)], none, async () => []);
    expect(change).toEqual({ clipId: 'one', audio: { gainDb: 7 }, quiet: true });
  });

  it('gives very short clips of one recording the same volume', async () => {
    const short = (clipId: string, lufs: number) => level(clipId, lufs, -14, { part: { assetId: 'a', from: 0, seconds: 1 } });
    const [one, two] = await planLevels([short('one', -20), short('two', -24)], none, async () => []);
    expect(one!.audio.gainDb).toBe(two!.audio.gainDb);
  });
});
