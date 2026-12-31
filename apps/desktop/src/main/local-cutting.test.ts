import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { ClipView, RationalTime } from '@acp/contracts';
import { type LocalProjectContent, LocalProjectContentStore } from './local-project-content';
import { LocalProjectStore } from './local-projects';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const VIDEO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PHOTO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MUSIC = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SHORT = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (seconds: number): RationalTime => ({ numerator: Math.round(seconds * 30_000), denominator: 30_000 });
const value = (time: RationalTime) => Math.round((time.numerator / time.denominator) * 1e4) / 1e4;

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'acp-cutting-'));
  await new LocalProjectStore(root).createAt(PROJECT, 'Cutting');
  const open = () => new LocalProjectContentStore(new LocalProjectStore(root), root);
  const store = open();
  const file = { fileName: 'a', mimeType: 'video/mp4', width: 1920, height: 1080, sha256: 'a' };
  await store.recordImportedAssets(PROJECT, [
    { ...file, id: VIDEO, kind: 'VIDEO', durationSeconds: 20 },
    { ...file, id: SHORT, kind: 'VIDEO', durationSeconds: 1, fileName: 'short.mp4' },
    { ...file, id: PHOTO, kind: 'IMAGE', durationSeconds: null },
    { ...file, id: MUSIC, kind: 'AUDIO', durationSeconds: 60 },
  ]);
  const [v1, a1, v2] = (await store.open(PROJECT)).composition.tracks.map((track) => track.id) as [string, string, string];
  const add = async (assetId: string, trackId: string, start: number, seconds: number, effects?: object) =>
    (await store.addClip(PROJECT, { assetId, trackId, start: at(start), duration: at(seconds), ...(effects ? { effects } : {}) })).clipId;
  const change = async (payload: object) => store.setVisuals(PROJECT, { baseRevision: (await store.open(PROJECT)).revision, ...payload });
  const cut = (action: object) => change({ cut: action });
  return { store, open, add, change, cut, v1, a1, v2 };
}

const track = (content: LocalProjectContent, trackId: string) => [...content.composition.tracks.find((item) => item.id === trackId)!.clips].sort((a, b) => value(a.start) - value(b.start));
const shape = (clips: ClipView[]) => clips.map((clip) => [value(clip.start), value(clip.duration)]);
const find = (content: LocalProjectContent, clipId: string) => content.composition.tracks.flatMap((item) => item.clips).find((clip) => clip.id === clipId)!;
/** Undo gives back exactly what was there, and redo what came of it, also after the app was closed. */
async function undoable(open: () => LocalProjectContentStore, before: LocalProjectContent, after: LocalProjectContent) {
  const undone = await open().undo(PROJECT);
  assert.deepEqual([undone.composition, undone.linkGroups], [before.composition, before.linkGroups]);
  const redone = await open().redo(PROJECT);
  assert.deepEqual([redone.composition, redone.linkGroups], [after.composition, after.linkGroups]);
}

describe('cutting', () => {
  it('removes clips from the main track and moves everything later up, but not the music under it', async () => {
    const { store, open, add, change, cut, v1, a1, v2 } = await setup();
    const first = await add(VIDEO, v1, 0, 4);
    const gone = await add(VIDEO, v1, 4, 3);
    await add(VIDEO, v1, 7, 5);
    await add(PHOTO, v2, 8, 2);
    await add(MUSIC, a1, 0, 12);
    const before = await change({
      titles: [{ id: id(1), startSeconds: 9, durationSeconds: 1, text: 'Later' }],
      markers: [{ id: id(2), atSeconds: 10 }, { id: id(3), atSeconds: 5 }, { id: id(4), atSeconds: 1, name: 'Start' }],
    });
    const after = await cut({ type: 'Remove', clipIds: [gone], closeGap: true });
    assert.deepEqual(shape(track(after, v1)), [[0, 4], [4, 5]]);
    assert.deepEqual(shape(track(after, v2)), [[5, 2]]);
    assert.deepEqual(shape(track(after, a1)), [[0, 12]]);
    assert.equal(after.composition.titles![0]!.startSeconds, 6);
    assert.deepEqual(after.composition.markers!.map((marker) => marker.atSeconds), [1, 4, 7]);
    await undoable(open, before, after);
    const left = await cut({ type: 'Remove', clipIds: [first], closeGap: false });
    assert.deepEqual(shape(track(left, v1)), [[4, 5]]);
    void store;
  });

  it('closes a gap on another track without moving the main one, and covers nothing', async () => {
    const { add, cut, v1, v2 } = await setup();
    const main = await add(VIDEO, v1, 0, 4);
    await add(VIDEO, v1, 4, 4);
    const over = await add(PHOTO, v2, 3, 2);
    await add(PHOTO, v2, 5, 1);
    // The first picture reaches over the cut, so the second one cannot move up.
    const kept = await cut({ type: 'Remove', clipIds: [main], closeGap: true });
    assert.deepEqual([shape(track(kept, v1)), shape(track(kept, v2))], [[[0, 4]], [[3, 2], [5, 1]]]);
    const after = await cut({ type: 'Remove', clipIds: [over], closeGap: true });
    assert.deepEqual([shape(track(after, v1)), shape(track(after, v2))], [[[0, 4]], [[3, 1]]]);
  });

  it('duplicates after the clip with its look and linked sound, and makes room', async () => {
    const { open, add, cut, v1, a1 } = await setup();
    const picture = await add(VIDEO, v1, 0, 4, { look: { id: 'cinema' }, transitionIn: { id: 'fade', seconds: 0.5 } });
    await add(VIDEO, v1, 4, 2);
    const before = await cut({ type: 'DetachSound', clipIds: [picture] });
    assert.deepEqual(shape(track(before, a1)), [[0, 4]]);
    assert.equal(before.linkGroups.length, 1);
    const after = await cut({ type: 'Duplicate', clipIds: [picture] });
    assert.deepEqual([shape(track(after, v1)), shape(track(after, a1))], [[[0, 4], [4, 4], [8, 2]], [[0, 4], [4, 4]]]);
    const copy = track(after, v1)[1]!;
    assert.equal(copy.effects?.look?.id, 'cinema');
    assert.equal(copy.effects?.transitionIn, undefined, 'the clip before it is not the one the transition was made with');
    assert.equal(copy.linkedClipId, track(after, a1)[1]!.id);
    await undoable(open, before, after);
  });

  it('pastes a clip that is gone, on a free track when its own is taken, and refuses what does not fit', async () => {
    const { store, add, cut, v1, v2 } = await setup();
    const clipId = await add(VIDEO, v1, 2, 4);
    const { id: _id, linkedClipId: _l, sortIndex: _s, ...clip } = find(await store.open(PROJECT), clipId);
    const copied = { ...clip, trackKind: 'VIDEO' };
    await cut({ type: 'Remove', clipIds: [clipId], closeGap: false });
    assert.deepEqual(shape(track(await cut({ type: 'Paste', clips: [copied], at: at(1) }), v1)), [[1, 4]]);
    assert.deepEqual(shape(track(await cut({ type: 'Paste', clips: [copied], at: at(3) }), v2)), [[3, 4]]);
    const third = await cut({ type: 'Paste', clips: [copied], at: at(4) });
    assert.equal(third.composition.tracks.length, 4, 'a new track when all are taken');
    await assert.rejects(cut({ type: 'Paste', clips: [{ ...copied, duration: at(30) }], at: at(0) }), /source media/);
    await assert.rejects(cut({ type: 'Paste', clips: [{ ...copied, assetId: id(9) }], at: at(0) }), /not in this project/);
    assert.equal((await store.open(PROJECT)).revision, third.revision, 'nothing was changed');
  });

  it('replaces the file and keeps look, place and length, unless the new file is shorter', async () => {
    const { open, add, cut, v1 } = await setup();
    const captions = { preset: 'clean_lower', cues: [{ startSeconds: 0, endSeconds: 1, text: 'Old words' }] };
    const clipId = await add(VIDEO, v1, 1, 4, { look: { id: 'cinema' }, captions });
    await cut({ type: 'DetachSound', clipIds: [clipId] });
    const photo = find(await cut({ type: 'Replace', clipId, assetId: PHOTO }), clipId);
    assert.deepEqual([photo.assetId, ...shape([photo])[0]!, photo.effects?.look?.id, photo.effects?.captions], [PHOTO, 1, 4, 'cinema', undefined]);
    const before = await open().undo(PROJECT);
    const after = await cut({ type: 'Replace', clipId, assetId: SHORT });
    const short = find(after, clipId);
    assert.deepEqual([short.assetId, ...shape([short])[0]!], [SHORT, 1, 1]);
    const sound = find(after, short.linkedClipId!);
    assert.deepEqual([sound.assetId, ...shape([sound])[0]!], [SHORT, 1, 1]);
    await undoable(open, before, after);
    await assert.rejects(cut({ type: 'Replace', clipId, assetId: MUSIC }), /video or a picture/);
  });

  it('splits every track and keeps each side linked', async () => {
    const { open, store, add, cut, v1, a1, v2 } = await setup();
    const clipId = await add(VIDEO, v1, 0, 4);
    await add(PHOTO, v2, 1, 3);
    await add(PHOTO, v2, 6, 3);
    const before = await cut({ type: 'DetachSound', clipIds: [clipId] });
    const after = await cut({ type: 'SplitAll', at: at(2) });
    assert.deepEqual([v1, a1, v2].map((one) => track(after, one).length), [2, 2, 3]);
    for (const side of [0, 1]) assert.equal(track(after, v1)[side]!.linkedClipId, track(after, a1)[side]!.id);
    await undoable(open, before, after);
    await assert.rejects(cut({ type: 'SplitAll', at: at(5) }), /playhead/);
    await store.setTrackState(PROJECT, { trackId: v2, locked: true });
    assert.equal(track(await cut({ type: 'SplitAll', at: at(3) }), v2).length, 3, 'a locked track is left alone');
  });

  it('splits one clip and its sound at many moments in one step, and leaves the rest', async () => {
    const { store, open, add, cut, v1, a1, v2 } = await setup();
    const clip = await add(VIDEO, v1, 1, 6);
    await add(PHOTO, v2, 0, 8);
    await cut({ type: 'DetachSound', clipIds: [clip] });
    const before = await store.open(PROJECT);
    const after = await cut({ type: 'SplitAt', clipId: clip, times: [at(5), at(2), at(3.5), at(0.5), at(7)] });
    const parts = [[1, 1], [2, 1.5], [3.5, 1.5], [5, 2]];
    assert.deepEqual([shape(track(after, v1)), shape(track(after, a1)), shape(track(after, v2))], [parts, parts, [[0, 8]]]);
    assert.deepEqual(track(after, v1).map((item) => value(item.inPoint)), [0, 1, 2.5, 4]);
    assert.equal(after.linkGroups.length, 4, 'every piece is linked to its own sound');
    await undoable(open, before, after);
    await assert.rejects(cut({ type: 'SplitAt', clipId: clip, times: [at(20)] }));
  });

  it('groups by name, also for the halves of a split and for copies, and moves many clips at once', async () => {
    const { open, add, cut, v1, v2 } = await setup();
    const one = await add(VIDEO, v1, 0, 4);
    const two = await add(PHOTO, v2, 1, 2);
    const before = await cut({ type: 'Move', moves: [{ clipId: one, start: at(1) }, { clipId: two, start: at(2) }] });
    const after = await cut({ type: 'Group', clipIds: [one, two], name: ' Intro ' });
    await undoable(open, before, after);
    const group = find(after, one).group!;
    assert.deepEqual([group.name, find(after, two).group], ['Intro', group]);
    const split = await cut({ type: 'SplitAll', at: at(3) });
    assert.equal(split.composition.tracks.flatMap((item) => item.clips).filter((clip) => clip.group?.id === group.id).length, 4);
    const copied = await cut({ type: 'Duplicate', clipIds: [one, two] });
    const names = new Set(copied.composition.tracks.flatMap((item) => item.clips).map((clip) => clip.group!.id));
    assert.equal(names.size, 2, 'the copies are a group of their own');
    const alone = await cut({ type: 'Group', clipIds: [one, two], name: null });
    assert.equal(find(alone, one).group, undefined);
  });

  it('leaves projects without markers and groups as they were', async () => {
    const { store, add, change, v1 } = await setup();
    const clipId = await add(VIDEO, v1, 0, 4);
    const before = JSON.stringify((await store.open(PROJECT)).composition);
    assert.doesNotMatch(before, /markers|group/);
    await change({ markers: [{ id: id(2), atSeconds: 1, color: '#ff0000' }] });
    assert.equal(JSON.stringify((await change({ markers: [] })).composition), before);
    await assert.rejects(change({ markers: [{ id: id(2), atSeconds: -1 }] }));
    await assert.rejects(change({ cut: { type: 'Remove', clipIds: [clipId] } }));
  });
});
