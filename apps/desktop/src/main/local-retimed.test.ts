import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { ClipRetimed, ClipView, RationalTime } from '@acp/contracts';
import { SPEED_CURVES, timeMap } from '@acp/media-local';
import { type LocalProjectContent, LocalProjectContentStore } from './local-project-content';
import { LocalProjectStore } from './local-projects';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const ASSET = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CURVED = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const BACK = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const at = (seconds: number): RationalTime => ({ numerator: Math.round(seconds * 30_000), denominator: 30_000 });
const seconds = (time: RationalTime) => time.numerator / time.denominator;
const shape = (clip: ClipView) => [clip.start, clip.duration, clip.inPoint].map((time) => Math.round(seconds(time) * 1000) / 1000);
const curve: ClipRetimed = { assetId: ASSET, fromSeconds: 2, seconds: 4, points: SPEED_CURVES[4]!.points };
const back: ClipRetimed = { assetId: ASSET, fromSeconds: 2, seconds: 4, backwards: true };
const length = Math.round(timeMap(curve).seconds * 30) / 30;

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'acp-retimed-'));
  await new LocalProjectStore(root).createAt(PROJECT, 'Retimed');
  const store = new LocalProjectContentStore(new LocalProjectStore(root), root);
  const asset = { kind: 'VIDEO' as const, mimeType: 'video/mp4', width: 1920, height: 1080 };
  await store.recordImportedAssets(PROJECT, [
    { ...asset, id: ASSET, fileName: 'a.mp4', sha256: 'a', durationSeconds: 10 },
    { ...asset, id: CURVED, fileName: 'a (speed curve).mp4', sha256: 'c', durationSeconds: length },
    { ...asset, id: BACK, fileName: 'a (backwards).mp4', sha256: 'd', durationSeconds: 4 },
  ]);
  const { clipId } = await store.addClip(PROJECT, { assetId: ASSET, inPoint: at(2), outPoint: at(6) });
  const next = await store.addClip(PROJECT, { assetId: ASSET, inPoint: at(0), outPoint: at(3) });
  const time = async (timing: object) => store.setVisuals(PROJECT, { baseRevision: (await store.open(PROJECT)).revision, timing });
  return { store, time, clipId, nextId: next.clipId };
}
const clip = (content: LocalProjectContent, id: string) => content.composition.tracks.flatMap((track) => track.clips).find((item) => item.id === id)!;

describe('copies with their own speed on the timeline', () => {
  it('takes the place of the clip, moves what follows, and goes back exactly', async () => {
    const { store, time, clipId, nextId } = await setup();
    const words = { startSeconds: 1, endSeconds: 2, text: 'one two', wordStarts: [1, 1.5] };
    await store.setClipEffects(PROJECT, { clipId, effects: { look: { id: 'silver' }, captions: { preset: 'clean_lower', cues: [words] }, audio: { gainDb: -3, points: [{ at: 0, db: 0 }, { at: 4, db: -10 }] } } });
    const before = (await store.open(PROJECT)).composition;
    const curved = await time({ clipId, copyId: CURVED, retimed: curve });
    const made = clip(curved, clipId);
    assert.equal(made.assetId, CURVED);
    assert.deepEqual(shape(made), [0, length, 0].map((value) => Math.round(value * 1000) / 1000));
    assert.equal(shape(clip(curved, nextId))[0], shape(made)[1]);
    const map = timeMap(curve);
    const [cue] = made.effects!.captions!.cues;
    assert.ok(Math.abs(cue!.startSeconds - map.copyAt(3)) < 1e-6 && Math.abs(cue!.wordStarts![1]! - map.copyAt(3.5)) < 1e-6);
    assert.ok(Math.abs(made.effects!.audio!.points![1]!.at - length) < 0.02);
    assert.deepEqual(made.effects!.look, { id: 'silver' });
    await store.undo(PROJECT);
    assert.deepEqual((await store.open(PROJECT)).composition, before);
    await store.redo(PROJECT);
    const normal = await time({ clipId, copyId: null });
    assert.deepEqual([clip(normal, clipId).assetId, ...shape(clip(normal, clipId))], [ASSET, 0, 4, 2]);
    assert.equal(clip(normal, clipId).effects!.retimed, undefined);
    assert.ok(Math.abs(clip(normal, clipId).effects!.captions!.cues[0]!.endSeconds - 2) < 0.02);
    assert.equal(shape(clip(normal, nextId))[0], 4);
  });

  it('turns captions round with the picture, and still knows its piece after a trim', async () => {
    const { store, time, clipId } = await setup();
    await store.setClipEffects(PROJECT, { clipId, effects: { captions: { preset: 'clean_lower', cues: [{ startSeconds: 0, endSeconds: 1, text: 'first' }, { startSeconds: 1, endSeconds: 3, text: 'then', wordStarts: [1] }] } } });
    const turned = clip(await time({ clipId, copyId: BACK, retimed: back }), clipId);
    assert.deepEqual(turned.effects!.captions!.cues.map(({ text, startSeconds, endSeconds, wordStarts }) => [text, Math.round(startSeconds * 1e6) / 1e6, Math.round(endSeconds * 1e6) / 1e6, wordStarts]), [['then', 1, 3, undefined], ['first', 3, 4, undefined]]);
    await store.trimClip(PROJECT, { clipId, start: at(0), inPoint: at(1), duration: at(2) });
    // The second and third second backwards are 3 to 5 in the file.
    assert.deepEqual(shape(clip(await time({ clipId, copyId: null }), clipId)), [0, 2, 3]);
  });

  it('takes sound that has a clip of its own along, from either clip', async () => {
    const { store, time, clipId } = await setup();
    const cut = async (change: object) => store.setVisuals(PROJECT, { baseRevision: (await store.open(PROJECT)).revision, cut: change });
    const parted = await cut({ type: 'DetachSound', clipIds: [clipId] });
    const sound = parted.composition.tracks.filter((track) => track.kind === 'AUDIO').flatMap((track) => track.clips)[0]!;
    const curved = await time({ clipId, copyId: CURVED, retimed: curve });
    assert.deepEqual([clip(curved, sound.id).assetId, shape(clip(curved, sound.id))], [CURVED, shape(clip(curved, clipId))]);
    const normal = await time({ clipId: sound.id, copyId: null });
    assert.deepEqual([shape(clip(normal, clipId)), shape(clip(normal, sound.id))], [[0, 4, 2], [0, 4, 2]]);
    await store.undo(PROJECT);
    for (let i = 0; i < 2; i++) await store.undo(PROJECT);
    await time({ clipId, copyId: CURVED, retimed: curve });
    const later = await cut({ type: 'DetachSound', clipIds: [clipId] });
    const second = later.composition.tracks.filter((track) => track.kind === 'AUDIO').flatMap((track) => track.clips)[0]!;
    assert.deepEqual(second.effects!.retimed, curve);
  });

  it('keeps coming in on the first half of a split and going out on the second', async () => {
    const { store, clipId } = await setup();
    const move = { id: 'fade', seconds: 0.5 };
    await store.setClipEffects(PROJECT, { clipId, effects: { layout: { x: 0.5, y: 0.5, scale: 0.5 }, moves: { in: move, out: move, loop: 'float' } } });
    await store.splitClip(PROJECT, { clipId, at: at(2) });
    const halves = (await store.open(PROJECT)).composition.tracks.flatMap((track) => track.clips).filter((item) => item.effects?.moves);
    assert.deepEqual(halves.sort((a, b) => seconds(a.start) - seconds(b.start)).map((item) => item.effects!.moves), [{ in: move, loop: 'float' }, { out: move, loop: 'float' }]);
  });

  it('refuses a copy of another piece, a missing file and broken settings, and other settings never touch it', async () => {
    const { store, time, clipId } = await setup();
    await assert.rejects(time({ clipId, copyId: null }), /no speed curve/);
    await assert.rejects(time({ clipId, copyId: CURVED, retimed: { ...curve, fromSeconds: 1 } }), /changed in the meantime/);
    await assert.rejects(time({ clipId, copyId: PROJECT, retimed: curve }), /no longer in the project/);
    await assert.rejects(time({ clipId, copyId: CURVED, retimed: { ...curve, points: [{ at: 0, speed: 100 }] } }), /out of range/);
    await time({ clipId, copyId: CURVED, retimed: curve });
    assert.deepEqual(clip(await store.setClipEffects(PROJECT, { clipId, effects: null }), clipId).effects, { retimed: curve });
  });
});
