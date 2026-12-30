import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { RationalTime } from '@acp/contracts';
import { cutAction, cutsForPauses, cutsForWords, findPauses, findRepeats, type HeardWord, placeWords, type Span, type TimelineWord } from '@acp/media-local';
import { type LocalProjectContent, LocalProjectContentStore } from './local-project-content';
import { LocalProjectStore } from './local-projects';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const TALK = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SONG = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TITLE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const FPS = 30;
const at = (seconds: number): RationalTime => ({ numerator: Math.round(seconds * 30_000), denominator: 30_000 });
const value = (time: RationalTime) => time.numerator / time.denominator;

/** Forty words of 0.3 s. After every fourth one there is a second of quiet, else 0.1 s. */
const heard: HeardWord[] = [];
for (let i = 0, t = 0.5; i < 40; i++) {
  heard.push({ text: `w${i}`, startSeconds: t, endSeconds: t + 0.3 });
  t += i % 4 === 3 ? 1.3 : 0.4;
}

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'acp-words-'));
  await new LocalProjectStore(root).createAt(PROJECT, 'Words');
  const open = () => new LocalProjectContentStore(new LocalProjectStore(root), root);
  const store = open();
  const common = { width: null, height: null };
  await store.recordImportedAssets(PROJECT, [
    { ...common, id: TALK, kind: 'VIDEO', fileName: 'talk.mp4', mimeType: 'video/mp4', sha256: 'a', durationSeconds: 30 },
    { ...common, id: SONG, kind: 'AUDIO', fileName: 'song.mp3', mimeType: 'audio/mpeg', sha256: 'b', durationSeconds: 60 },
  ]);
  const revision = async () => (await store.open(PROJECT)).revision;
  // The second half of the file comes first and plays twice as fast. A gap follows, then the first half.
  const fast = await store.addClip(PROJECT, { assetId: TALK, inPoint: at(12), outPoint: at(26) });
  await store.setVisuals(PROJECT, { baseRevision: await revision(), timing: { clipId: fast.clipId, speed: 2 } });
  const slow = await store.addClip(PROJECT, { assetId: TALK, inPoint: at(0), outPoint: at(12), start: at(9) });
  const song = await store.addClip(PROJECT, { assetId: SONG, trackKind: 'AUDIO', start: at(0), inPoint: at(0), outPoint: at(21) });
  const wordsOf = (content: LocalProjectContent) => placeWords(content.composition, content.assets, new Map([[TALK, heard]]));
  const cut = async (content: LocalProjectContent, spans: Span[]) => store.setVisuals(PROJECT, { baseRevision: content.revision, cut: cutAction(spans, wordsOf(content), FPS) });
  return { store, open, revision, wordsOf, cut, fastId: fast.clipId, slowId: slow.clipId, songId: song.clipId };
}

const texts = (words: TimelineWord[]) => words.map((word) => word.text);
const clips = (content: LocalProjectContent) => content.composition.tracks.flatMap((track) => track.clips);

describe('cutting a video by its words', () => {
  it('takes out exactly the chosen words, whatever they are, and leaves the others whole', async () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 12; round++) {
      const { store, wordsOf, cut } = await setup();
      const before = await store.open(PROJECT);
      const words = wordsOf(before);
      const chosen = new Set(words.filter(() => random() < 0.35).map((word) => word.key));
      const after = await cut(before, cutsForWords(words, chosen, FPS));
      const kept = words.filter((word) => !chosen.has(word.key));
      const now = wordsOf(after);
      assert.deepEqual(texts(now), texts(kept));
      now.forEach((word, i) => assert.ok(Math.abs(word.end - word.start - (kept[i]!.end - kept[i]!.start)) < 1e-6, `${word.text} is whole`));
      now.slice(1).forEach((word, i) => {
        const wasNext = words.indexOf(kept[i + 1]!) - words.indexOf(kept[i]!) === 1;
        const gap = word.start - now[i]!.end;
        // At twice the speed the quiet between two words is 0.05 s, and no more than that can stay.
        if (!wasNext && kept[i]!.clipId === kept[i + 1]!.clipId) assert.ok(gap >= 0.05 - 1e-6 && gap <= 0.2, `air of ${gap}`);
      });
      for (const track of after.composition.tracks) track.clips.slice(1).forEach((clip, i) => assert.ok(value(clip.start) >= value(track.clips[i]!.start) + value(track.clips[i]!.duration) - 1e-9, 'clips do not overlap'));
    }
  });

  it('moves music, text and captions along, is one undo step, and is still there after a restart', async () => {
    const { store, open, revision, wordsOf, cut, slowId, songId } = await setup();
    const cues = [{ startSeconds: 0.5, endSeconds: 2, text: 'w0 w1 w2 w3', wordStarts: [0.5, 0.9, 1.3, 1.7] }];
    await store.setCaptions(PROJECT, { baseRevision: await revision(), clips: [{ clipId: slowId, captions: { preset: 'clean_lower', cues } }] });
    const before = await store.setVisuals(PROJECT, { baseRevision: await revision(), titles: [{ id: TITLE, startSeconds: 15, durationSeconds: 2, text: 'Later' }] });
    const words = wordsOf(before);
    const spans = cutsForWords(words, new Set(words.filter((word) => ['w1', 'w2'].includes(word.text)).map((word) => word.key)), FPS);
    const gone = spans.reduce((sum, span) => sum + span.end - span.start, 0);
    assert.equal(spans.length, 1);
    const after = await cut(before, spans);
    const song = clips(after).find((clip) => clip.id === songId)!;
    assert.ok(Math.abs(value(song.duration) - (21 - gone)) < 1e-6 && value(song.inPoint) === 0, 'the music is not cut in two');
    assert.ok(Math.abs(after.composition.titles![0]!.startSeconds - (15 - gone)) < 1e-3);
    assert.deepEqual(clips(after).flatMap((clip) => clip.effects?.captions?.cues.map((cue) => cue.text) ?? []), ['w0', 'w3']);
    assert.deepEqual((await open().open(PROJECT)).composition, after.composition);
    assert.deepEqual((await store.undo(PROJECT)).composition, before.composition);
    assert.deepEqual((await store.redo(PROJECT)).composition, after.composition);
  });

  it('keeps sound that was taken out of its picture in step', async () => {
    const { store, revision, wordsOf, cut, slowId } = await setup();
    const before = await store.applyBatch(PROJECT, { baseRevision: await revision(), actions: [{ type: 'SetLCut', clipId: slowId, lag: at(0.5) }] });
    const words = wordsOf(before);
    assert.equal(words.length, 40, 'no word is there twice');
    const after = await cut(before, cutsForWords(words, new Set(words.filter((word) => ['w5', 'w9', 'w10'].includes(word.text)).map((word) => word.key)), FPS));
    assert.equal(after.linkGroups.length, 3);
    for (const group of after.linkGroups) {
      const [picture, sound] = group.clipIds.map((id) => clips(after).find((clip) => clip.id === id)!);
      assert.ok(Math.abs(value(picture!.inPoint) - value(picture!.start) - (value(sound!.inPoint) - value(sound!.start))) < 1e-6);
    }
  });

  it('refuses when a locked track would be left behind', async () => {
    const { store, wordsOf, cut } = await setup();
    const { composition } = await store.open(PROJECT);
    const locked = await store.setTrackState(PROJECT, { trackId: composition.tracks.find((track) => track.kind === 'AUDIO' && track.clips.length > 0)!.id, locked: true });
    await assert.rejects(cut(locked, cutsForWords(wordsOf(locked), new Set([wordsOf(locked)[3]!.key]), FPS)), /track is locked/);
  });

  it('shortens long pauses and finds words said twice', async () => {
    const { store, wordsOf, cut } = await setup();
    const before = await store.open(PROJECT);
    const pauses = findPauses(wordsOf(before));
    assert.equal(pauses.length, 4, 'at twice the speed the pauses are only half as long');
    const after = wordsOf(await cut(before, cutsForPauses(pauses, FPS)));
    assert.deepEqual(texts(after), texts(wordsOf(before)));
    assert.equal(findPauses(after, 0.2).filter((pause) => after.find((word) => word.key === pause.after)!.clipStart >= 7).length, 0);

    const say = (text: string): TimelineWord[] => text.split(' ').map((word, i) => ({ key: String(i), assetId: 'a', index: i, text: word, start: i, end: i + 0.8, clipId: 'c', clipStart: 0, clipEnd: 99 }));
    const found = (text: string) => findRepeats(say(text)).map((keys) => keys.map((key) => text.split(' ')[Number(key)]).join(' '));
    assert.deepEqual(found('So I want to I want to go to the the shop'), ['I want to', 'the']);
    assert.deepEqual(found('It is very very good. Good for 5 5 people. No, no, no'), []);
    assert.deepEqual(found('Je je veux y aller'), ['Je']);
  });
});
