import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { ClipView, RationalTime } from '@acp/contracts';
import { type LocalProjectContent, LocalProjectContentStore } from './local-project-content';
import { LocalProjectStore } from './local-projects';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const ASSET = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PHOTO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const at = (seconds: number): RationalTime => ({ numerator: Math.round(seconds * 30_000), denominator: 30_000 });
const value = (time: RationalTime | null) => (time ? Math.round((time.numerator / time.denominator) * 1e4) / 1e4 : null);
const shape = (clip: ClipView) => [value(clip.start), value(clip.duration), value(clip.inPoint), value(clip.outPoint)];

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'acp-speed-'));
  await new LocalProjectStore(root).createAt(PROJECT, 'Speed');
  const open = () => new LocalProjectContentStore(new LocalProjectStore(root), root);
  const store = open();
  const asset = { fileName: 'a.mp4', mimeType: 'video/mp4', width: 1920, height: 1080 };
  await store.recordImportedAssets(PROJECT, [
    { ...asset, id: ASSET, kind: 'VIDEO', sha256: 'a', durationSeconds: 10 },
    { ...asset, id: PHOTO, kind: 'IMAGE', sha256: 'b', durationSeconds: null },
  ]);
  const { clipId } = await store.addClip(PROJECT, { assetId: ASSET, inPoint: at(2), outPoint: at(6) });
  const next = await store.addClip(PROJECT, { assetId: ASSET, inPoint: at(0), outPoint: at(3) });
  const revision = async () => (await store.open(PROJECT)).revision;
  const time = async (timing: object) => store.setVisuals(PROJECT, { baseRevision: await revision(), timing });
  const batch = async (...actions: object[]) => store.applyBatch(PROJECT, { baseRevision: await revision(), actions });
  return { store, open, time, batch, revision, clipId, nextId: next.clipId };
}
const clips = (content: LocalProjectContent, kind = 'VIDEO') =>
  content.composition.tracks.filter((track) => track.kind === kind).flatMap((track) => track.clips).sort((a, b) => value(a.start)! - value(b.start)!);
const clip = (content: LocalProjectContent, id: string) => clips(content).concat(clips(content, 'AUDIO')).find((item) => item.id === id)!;

describe('speed and held frames', () => {
  it('shortens a faster clip, moves what follows, and is one undo step that a restart keeps', async () => {
    const { store, open, time, clipId, nextId } = await setup();
    const before = (await store.open(PROJECT)).composition;
    const fast = await time({ clipId, speed: 2 });
    assert.deepEqual(shape(clip(fast, clipId)), [0, 2, 2, 6]);
    assert.deepEqual(shape(clip(fast, nextId)), [2, 3, 0, 3]);
    const slow = await time({ clipId, speed: 0.5 });
    assert.deepEqual(shape(clip(slow, clipId)), [0, 8, 2, 6]);
    assert.deepEqual(shape(clip(slow, nextId)), [8, 3, 0, 3]);
    await open().undo(PROJECT);
    assert.deepEqual((await open().undo(PROJECT)).composition, before);
    await open().redo(PROJECT);
    assert.deepEqual((await open().redo(PROJECT)).composition, slow.composition);
    const back = await time({ clipId, speed: 1 });
    assert.deepEqual(clips(back).map(shape), clips({ composition: before } as LocalProjectContent).map(shape));
    assert.equal(clip(back, clipId).effects, null, 'normal speed leaves nothing behind');
  });

  it('keeps awkward speeds exact and inside the source', async () => {
    const { time, batch, clipId, nextId } = await setup();
    for (const speed of [1.7, 0.35, 3.05, 1]) await time({ clipId: nextId, speed });
    const whole = await time({ clipId, speed: 3 });
    assert.equal(value(clip(whole, clipId).outPoint), 6);
    // Out to the end of the 10 second file, sent the way the editor rounds it.
    const longest = await batch({ type: 'MoveClip', clipId: nextId, start: at(20) }, { type: 'TrimClip', clipId, duration: { numerator: Math.round((8 / 3) * 30_000), denominator: 30_000 } });
    assert.equal(value(clip(longest, clipId).duration), 2.6667);
    await assert.rejects(batch({ type: 'TrimClip', clipId, duration: at(2.7) }), /source media/);
  });

  it('trims and splits in timeline time and moves the source at the speed of the clip', async () => {
    const { store, time, batch, clipId } = await setup();
    await time({ clipId, speed: 2 });
    await store.trimClip(PROJECT, { clipId, start: at(0.5), duration: at(1.5), inPoint: at(3) });
    const split = await batch({ type: 'SplitClip', clipId, at: at(1) });
    const [left, right] = clips(split);
    assert.deepEqual([shape(left!), shape(right!)], [[0.5, 0.5, 3, 4], [1, 1, 4, 6]]);
    assert.equal(right!.effects?.speed, 2);
    const head = await store.trimClip(PROJECT, { clipId: right!.id, inPoint: at(5) });
    assert.equal(value(clip(head, right!.id).duration), 0.5);
  });

  it('changes linked sound with its picture, and keeps the lead of a J-cut in step', async () => {
    const { store, time, batch, clipId, nextId } = await setup();
    await store.trimClip(PROJECT, { clipId: nextId, inPoint: at(2), duration: at(3) });
    const cut = await batch({ type: 'SetJCut', clipId: nextId, lead: at(1) });
    const sound = clips(cut, 'AUDIO')[0]!;
    assert.deepEqual(shape(sound), [3, 4, 1, 5]);
    const fast = await time({ clipId: nextId, speed: 2 });
    assert.deepEqual(shape(clip(fast, nextId)), [4, 1.5, 2, 5]);
    assert.deepEqual(shape(clip(fast, sound.id)), [3.5, 2, 1, 5]);
    const trimmed = await store.trimClip(PROJECT, { clipId: nextId, duration: at(1) });
    assert.deepEqual([shape(clip(trimmed, nextId)), shape(clip(trimmed, sound.id))], [[4, 1, 2, 4], [3.5, 1.5, 1, 4]]);
    assert.equal(value(clip(await time({ clipId, speed: 2 }), sound.id).start), 1.5, 'linked sound of a later clip moves with it');
  });

  it('keeps captions and keyframes on their moments', async () => {
    const { store, time, batch, clipId } = await setup();
    const cue = (startSeconds: number, endSeconds: number, text: string) => ({ startSeconds, endSeconds, text });
    const layout = { x: 0.5, y: 0.5, scale: 1 };
    const keyframes = [{ at: 0, x: 0, y: 0.5, scale: 1, opacity: 1 }, { at: 4, x: 1, y: 0.5, scale: 1, opacity: 0 }];
    await store.setClipEffects(PROJECT, { clipId, effects: { layout, keyframes, captions: { preset: 'clean_lower', cues: [cue(0, 1, 'one'), cue(2, 4, 'two')] } } });
    const fast = clip(await time({ clipId, speed: 2 }), clipId).effects!;
    assert.deepEqual(fast.captions!.cues, [cue(0, 0.5, 'one'), cue(1, 2, 'two')]);
    assert.deepEqual(fast.keyframes!.map((key) => key.at), [0, 2]);
    const [left, right] = clips(await batch({ type: 'SplitClip', clipId, at: at(1) }));
    assert.deepEqual(left!.effects!.keyframes!.at(-1), { at: 1, x: 0.5, y: 0.5, scale: 1, opacity: 0.5 });
    assert.deepEqual(right!.effects!.keyframes, [{ at: 0, x: 0.5, y: 0.5, scale: 1, opacity: 0.5 }, { at: 1, x: 1, y: 0.5, scale: 1, opacity: 0 }]);
    assert.deepEqual(right!.effects!.captions!.cues, [cue(0, 1, 'two')]);
    const trimmed = clip(await store.trimClip(PROJECT, { clipId: left!.id, start: at(0.5), inPoint: at(3), duration: at(0.5) }), left!.id);
    assert.deepEqual(trimmed.effects!.keyframes, [{ at: 0, x: 0.25, y: 0.5, scale: 1, opacity: 0.75 }, { at: 0.5, x: 0.5, y: 0.5, scale: 1, opacity: 0.5 }]);
  });

  it('holds a frame in the middle and at the end, and lets it be trimmed and split', async () => {
    const { store, time, batch, clipId } = await setup();
    await time({ clipId, speed: 2 });
    const before = (await store.open(PROJECT)).composition;
    const held = await time({ clipId, freezeAtSeconds: 1, seconds: 1.5 });
    assert.deepEqual(clips(held).map(shape), [[0, 1, 2, 4], [1, 1.5, 4, null], [2.5, 1, 4, 6], [3.5, 3, 0, 3]]);
    const still = clips(held)[1]!;
    assert.equal(still.effects?.speed, 0);
    const longer = await store.trimClip(PROJECT, { clipId: still.id, start: at(1.2), duration: at(0.8), inPoint: at(4) });
    assert.deepEqual(shape(clip(longer, still.id)), [1.2, 0.8, 4, null]);
    const parts = clips(await batch({ type: 'SplitClip', clipId: still.id, at: at(1.5) }));
    assert.deepEqual(parts.slice(1, 3).map(shape), [[1.2, 0.3, 4, null], [1.5, 0.5, 4, null]]);
    for (let i = 0; i < 3; i++) await store.undo(PROJECT);
    assert.deepEqual((await store.open(PROJECT)).composition, before);
    const last = await time({ clipId, freezeAtSeconds: 2, seconds: 1 });
    assert.deepEqual(clips(last).map(shape), [[0, 2, 2, 6], [2, 1, 6, null], [3, 3, 0, 3]]);
  });

  it('refuses pictures, held frames, locked tracks and speeds out of range, and other settings never change the speed', async () => {
    const { store, time, revision, clipId, nextId } = await setup();
    const photo = await store.addClip(PROJECT, { assetId: PHOTO });
    await assert.rejects(time({ clipId: photo.clipId, speed: 2 }), /picture has no speed/);
    await assert.rejects(time({ clipId: photo.clipId, freezeAtSeconds: 8, seconds: 1 }), /Only a video/);
    for (const speed of [0, 0.1, 5, 'fast', null]) await assert.rejects(time({ clipId, speed }), /out of range/);
    await assert.rejects(time({ clipId, freezeAtSeconds: 5, seconds: 1 }), /playhead/);
    await time({ clipId, speed: 1.5 });
    const styled = await store.setVisuals(PROJECT, { baseRevision: await revision(), clips: [{ clipId, effects: { look: { id: 'silver' }, speed: 3 } }, { clipId: nextId, effects: { speed: 2 } }] });
    assert.deepEqual([clip(styled, clipId).effects, clip(styled, nextId).effects], [{ look: { id: 'silver' }, speed: 1.5 }, null]);
    assert.deepEqual(clip(await store.setClipEffects(PROJECT, { clipId, effects: null }), clipId).effects, { speed: 1.5 });
    await store.setTrackState(PROJECT, { trackId: clip(styled, clipId).trackId, locked: true });
    await assert.rejects(time({ clipId, speed: 2 }), /locked/);
  });
});
