import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { ClipEffects, RationalTime, TimelineEditAction } from '@acp/contracts';
import {
  LocalProjectContentStore,
  parseContent,
  parseJournal,
  type LocalContentAsset,
  type LocalProjectContent,
} from './local-project-content';
import { LocalProjectError, LocalProjectStore } from './local-projects';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const VIDEO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const AUDIO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const IMAGE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MISSING = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

const r = (numerator: number, denominator = 1): RationalTime => ({ numerator, denominator });
const sec = (time: RationalTime | null | undefined): number => time!.numerator / time!.denominator;
const clipsOf = (content: LocalProjectContent) => content.composition.tracks.flatMap((track) => track.clips);
const clipOf = (content: LocalProjectContent, id: string) => clipsOf(content).find((clip) => clip.id === id)!;
const trackOf = (content: LocalProjectContent, role: string) =>
  content.composition.tracks.find((track) => track.role === role)!;
const starts = (content: LocalProjectContent, role: string) =>
  trackOf(content, role).clips.map((clip) => [sec(clip.start), sec(clip.duration)]);
const timeline = (content: LocalProjectContent) => ({
  tracks: content.composition.tracks,
  linkGroups: content.linkGroups,
});
const fails = (code: string, message: RegExp) => (error: unknown) => {
  assert.ok(error instanceof LocalProjectError);
  assert.equal(error.code, code);
  assert.match(error.message, message);
  return true;
};

const media = (
  id: string,
  kind: LocalContentAsset['kind'],
  durationSeconds: number | null,
): LocalContentAsset => ({
  id,
  kind,
  fileName: `${kind.toLowerCase()}.bin`,
  mimeType: 'application/octet-stream',
  sha256: id,
  durationSeconds,
  width: 640,
  height: 360,
});

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'acp-batch-'));
  const projects = new LocalProjectStore(root);
  await projects.createAt(PROJECT, 'Cut');
  const store = new LocalProjectContentStore(projects, root);
  await store.recordImportedAssets(PROJECT, [
    media(VIDEO, 'VIDEO', 20),
    media(AUDIO, 'AUDIO', 20),
    media(IMAGE, 'IMAGE', 0.04),
  ]);
  const reopen = () => new LocalProjectContentStore(new LocalProjectStore(root), root);
  const add = async (payload: Record<string, unknown> = {}) =>
    (await store.addClip(PROJECT, { assetId: VIDEO, ...payload })).clipId;
  const batch = async (actions: unknown[], baseRevision?: number) =>
    store.applyBatch(PROJECT, {
      baseRevision: baseRevision ?? (await store.open(PROJECT)).revision,
      actions: actions as TimelineEditAction[],
    });
  const linkedPair = async (range: {
    start: RationalTime;
    inPoint: RationalTime;
    duration: RationalTime;
  }) => {
    const videoId = await add(range);
    const audioId = await add({ assetId: AUDIO, trackKind: 'AUDIO', ...range });
    await store.linkClips(PROJECT, { clipIds: [videoId, audioId] });
    return { videoId, audioId };
  };
  return { dir: join(root, PROJECT), store, reopen, add, batch, linkedPair };
}

const EFFECTS: ClipEffects = {
  transform: { scale: 1.5, x: 0.2, y: 0.8 },
  audio: { gainDb: -6 },
  color: { brightness: 0.1, contrast: 1.2, saturation: 0.9 },
  captions: {
    preset: 'clean_lower',
    cues: [
      { startSeconds: 0, endSeconds: 1, text: 'one' },
      { startSeconds: 3, endSeconds: 5, text: 'two' },
      { startSeconds: 6, endSeconds: 7, text: 'three' },
    ],
  },
};

describe('clip effects and track state', () => {
  it('persists effects through restart, undo, redo and every operation that rebuilds clips', async () => {
    const { store, reopen, linkedPair } = await setup();
    const { videoId, audioId } = await linkedPair({ start: r(0), inPoint: r(0), duration: r(8) });
    const set = await store.setClipEffects(PROJECT, { clipId: videoId, effects: EFFECTS });
    assert.deepEqual(clipOf(set, videoId).effects, EFFECTS);
    assert.equal(clipOf(set, audioId).effects, null);
    assert.deepEqual(clipOf(await reopen().open(PROJECT), videoId).effects, EFFECTS);
    assert.equal(clipOf(await store.undo(PROJECT), videoId).effects, null);
    assert.deepEqual(clipOf(await store.redo(PROJECT), videoId).effects, EFFECTS);

    await store.moveClip(PROJECT, { clipId: videoId, start: r(2) });
    assert.deepEqual(clipOf(await store.undo(PROJECT), videoId).effects, EFFECTS);
    await store.removeClip(PROJECT, { clipId: videoId });
    assert.deepEqual(clipOf(await store.undo(PROJECT), videoId).effects, EFFECTS);
    await store.unlinkClips(PROJECT, { clipIds: [videoId, audioId] });
    await store.removeClip(PROJECT, { clipId: videoId });
    assert.deepEqual(clipOf(await store.undo(PROJECT), videoId).effects, EFFECTS);
  });

  it('gives both halves of a split the look and divides the caption cues', async () => {
    const { store, add } = await setup();
    const clipId = await add({ duration: r(8) });
    await store.setClipEffects(PROJECT, { clipId, effects: EFFECTS });
    const split = await store.splitClip(PROJECT, { clipId, at: r(4) });
    const [left, right] = trackOf(split, 'PRIMARY_VIDEO').clips;
    assert.deepEqual(left?.effects?.color, EFFECTS.color);
    assert.deepEqual(right?.effects?.color, EFFECTS.color);
    assert.deepEqual(
      left?.effects?.captions?.cues.map((cue) => [cue.startSeconds, cue.endSeconds]),
      [
        [0, 1],
        [3, 4],
      ],
    );
    assert.deepEqual(
      right?.effects?.captions?.cues.map((cue) => [cue.startSeconds, cue.endSeconds]),
      [
        [0, 1],
        [2, 3],
      ],
    );
    assert.deepEqual(clipOf(await store.undo(PROJECT), clipId).effects, EFFECTS);
  });

  it('keeps captions on their words when the start of a clip is trimmed, and undo brings all of them back', async () => {
    const { store, linkedPair } = await setup();
    const texts = (content: LocalProjectContent, id: string) =>
      clipOf(content, id).effects?.captions?.cues.map((cue) => [cue.startSeconds, cue.endSeconds, cue.text]);
    const alone = await store.addClip(PROJECT, { assetId: VIDEO, start: r(10), inPoint: r(2), duration: r(8) });
    const { videoId, audioId } = await linkedPair({ start: r(0), inPoint: r(0), duration: r(8) });
    for (const clipId of [alone.clipId, videoId]) await store.setClipEffects(PROJECT, { clipId, effects: EFFECTS });

    const later = await store.trimClip(PROJECT, { clipId: alone.clipId, start: r(14), inPoint: r(6), duration: r(4) });
    assert.deepEqual(texts(later, alone.clipId), [[0, 1, 'two'], [2, 3, 'three']]);
    assert.deepEqual(clipOf(await store.undo(PROJECT), alone.clipId).effects, EFFECTS);
    assert.deepEqual(texts(await store.redo(PROJECT), alone.clipId), [[0, 1, 'two'], [2, 3, 'three']]);
    const earlier = await store.trimClip(PROJECT, { clipId: alone.clipId, start: r(13), inPoint: r(5), duration: r(5) });
    assert.deepEqual(texts(earlier, alone.clipId), [[1, 2, 'two'], [3, 4, 'three']]);

    // The picture follows when its linked sound is trimmed.
    const linked = await store.trimClip(PROJECT, { clipId: audioId, start: r(4), inPoint: r(4), duration: r(4) });
    assert.deepEqual(texts(linked, videoId), [[0, 1, 'two'], [2, 3, 'three']]);
    assert.deepEqual(clipOf(await store.undo(PROJECT), videoId).effects, EFFECTS);

    const tail = await store.trimClip(PROJECT, { clipId: videoId, duration: r(4) });
    assert.deepEqual(clipOf(tail, videoId).effects, EFFECTS);
  });

  it('rejects invalid effects on edit, treats them as corrupt on load, and opens projects without any', async () => {
    const { dir, store, add } = await setup();
    const clipId = await add();
    await assert.rejects(
      () => store.setClipEffects(PROJECT, { clipId, effects: { transform: { scale: 9, x: 0, y: 0 } } }),
      fails('INVALID_INPUT', /out of range/),
    );
    await assert.rejects(
      () => store.setClipEffects(PROJECT, { clipId }),
      fails('INVALID_INPUT', /out of range/),
    );
    const content = JSON.parse(await readFile(join(dir, 'content.json'), 'utf8')) as LocalProjectContent;
    const withEffects = (effects: unknown) =>
      JSON.stringify({
        ...content,
        composition: {
          ...content.composition,
          tracks: content.composition.tracks.map((track) => ({
            ...track,
            clips: track.clips.map((clip) => ({ ...clip, effects })),
          })),
        },
      });
    assert.equal(clipOf(parseContent(withEffects(undefined), PROJECT), clipId).effects, null);
    assert.throws(() => parseContent(withEffects({ color: { brightness: 9, contrast: 1, saturation: 1 } }), PROJECT), fails('CORRUPT', /corrupt/));
    assert.throws(() => parseContent(withEffects({ blur: 1 }), PROJECT), fails('CORRUPT', /newer version/));
  });

  it('mutes and locks tracks with undo, and adds no undo step when nothing changes', async () => {
    const { store, add, reopen } = await setup();
    const clipId = await add();
    const trackId = trackOf(await store.open(PROJECT), 'PRIMARY_VIDEO').id;
    await store.setTrackState(PROJECT, { trackId, muted: true });
    const locked = await store.setTrackState(PROJECT, { trackId, locked: true });
    assert.deepEqual(
      [trackOf(locked, 'PRIMARY_VIDEO').muted, trackOf(locked, 'PRIMARY_VIDEO').locked],
      [true, true],
    );
    await assert.rejects(
      () => store.setClipEffects(PROJECT, { clipId, effects: EFFECTS }),
      fails('INVALID_INPUT', /locked/),
    );
    const same = await store.setTrackState(PROJECT, { trackId, locked: true, muted: true });
    assert.equal(same.revision, locked.revision);
    const undone = await reopen().undo(PROJECT);
    assert.deepEqual(
      [trackOf(undone, 'PRIMARY_VIDEO').muted, trackOf(undone, 'PRIMARY_VIDEO').locked],
      [true, false],
    );
    assert.equal(trackOf(await store.redo(PROJECT), 'PRIMARY_VIDEO').locked, true);
    await assert.rejects(
      () => store.setTrackState(PROJECT, { trackId }),
      fails('INVALID_INPUT', /mute or lock/),
    );
    await assert.rejects(
      () => store.setTrackState(PROJECT, { trackId, muted: 'yes' }),
      fails('INVALID_INPUT', /track state/),
    );
  });
});

describe('adding clips', () => {
  it('honours the target track and checks its kind and lock', async () => {
    const { store } = await setup();
    const content = await store.open(PROJECT);
    const broll = trackOf(content, 'BROLL').id;
    const added = await store.addClip(PROJECT, { assetId: VIDEO, trackId: broll });
    assert.equal(clipOf(added.content, added.clipId).trackId, broll);
    const audioTrack = trackOf(content, 'PRIMARY_AUDIO').id;
    assert.equal(
      clipsOf((await store.addClip(PROJECT, { assetId: AUDIO, trackId: audioTrack })).content).length,
      2,
    );
    await assert.rejects(
      () => store.addClip(PROJECT, { assetId: VIDEO, trackId: audioTrack }),
      fails('INVALID_INPUT', /video track/),
    );
    await assert.rejects(
      () => store.addClip(PROJECT, { assetId: VIDEO, trackId: MISSING }),
      fails('NOT_FOUND', /track/),
    );
    await store.undo(PROJECT);
    assert.equal(
      clipOf(await store.undo(PROJECT).then(() => store.redo(PROJECT)), added.clipId).trackId,
      broll,
    );
  });

  it('derives the length from in and out points and refuses ranges outside the source', async () => {
    const { store } = await setup();
    const segment = await store.addClip(PROJECT, { assetId: VIDEO, inPoint: r(3), outPoint: r(7) });
    assert.equal(sec(clipOf(segment.content, segment.clipId).duration), 4);
    const tail = await store.addClip(PROJECT, { assetId: VIDEO, inPoint: r(18) });
    assert.equal(sec(clipOf(tail.content, tail.clipId).duration), 2);
    for (const bad of [
      { duration: r(21) },
      { inPoint: r(19), duration: r(2) },
      { inPoint: r(5), outPoint: r(4) },
      { inPoint: r(-1), duration: r(1) },
      { inPoint: r(1), outPoint: r(3), duration: r(1) },
      { duration: r(0) },
    ]) {
      await assert.rejects(
        () => store.addClip(PROJECT, { assetId: VIDEO, ...bad }),
        (error: unknown) => error instanceof LocalProjectError && error.code === 'INVALID_INPUT',
      );
    }
    const still = await store.addClip(PROJECT, { assetId: IMAGE, duration: r(10) });
    assert.equal(sec(clipOf(still.content, still.clipId).duration), 10);
  });
});

describe('edit batches', () => {
  it('applies many actions as one revision, one journal entry and one undo step, and redoes identically after restart', async () => {
    const { dir, store, reopen, add, batch } = await setup();
    const clipId = await add({ duration: r(10) });
    const before = await store.open(PROJECT);
    const undoBefore = (await store.history(PROJECT)).undoCount;
    const after = await batch([
      { type: 'SplitClip', clipId, at: r(6) },
      {
        type: 'InsertClipSegment',
        assetId: VIDEO,
        trackRole: 'BROLL',
        start: r(1),
        inPoint: r(4),
        outPoint: r(6),
        label: 'Cutaway',
      },
      { type: 'MoveClip', clipId, start: r(1) },
      { type: 'ApplyPrimitive', name: 'punch_in', clipId, params: { scale: 2 } },
    ]);
    assert.equal(after.revision, before.revision + 1);
    const cutaway = trackOf(after, 'BROLL').clips[0]!;
    assert.deepEqual(
      [sec(cutaway.start), sec(cutaway.inPoint), sec(cutaway.outPoint), sec(cutaway.duration), cutaway.label],
      [1, 4, 6, 2, 'Cutaway'],
    );
    assert.deepEqual(clipOf(after, clipId).effects, { transform: { scale: 2, x: 0.5, y: 0.5 } });
    assert.equal((await store.history(PROJECT)).undoCount, undoBefore + 1);
    const journal = parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT);
    assert.equal(journal.operations.at(-1)?.commandType, 'ApplyEditBatch');
    assert.equal(journal.operations.at(-1)?.inverse?.type, 'RestoreTimeline');
    assert.deepEqual(timeline(await store.undo(PROJECT)), timeline(before));
    await store.checkpoint(PROJECT);
    assert.deepEqual(timeline(await reopen().redo(PROJECT)), timeline(after));
  });

  it('rejects stale, malformed and unsupported batches without changing anything', async () => {
    const { dir, store, add, batch } = await setup();
    const clipId = await add({ duration: r(4) });
    const before = await readFile(join(dir, 'content.json'), 'utf8');
    const { revision, composition } = await store.open(PROJECT);
    const broll = composition.tracks.find((track) => track.role === 'BROLL')!.id;
    await assert.rejects(
      () => batch([{ type: 'RemoveClip', clipId }], revision - 1),
      fails('INVALID_INPUT', /timeline changed/),
    );
    await assert.rejects(() => batch([]), fails('INVALID_INPUT', /no edits/));
    await assert.rejects(
      () => batch([{ type: 'Explode', clipId }]),
      fails('INVALID_INPUT', /Step 1 is not a supported edit/),
    );
    await assert.rejects(
      () =>
        batch([
          { type: 'MoveClip', clipId, start: r(3) },
          { type: 'RemoveClip', clipId: MISSING },
        ]),
      fails('NOT_FOUND', /^Step 2 \(remove clip\).*Nothing was changed\.$/),
    );
    await assert.rejects(() => batch([{ type: 'TrimClip', clipId }]), fails('INVALID_INPUT', /trim/));
    await assert.rejects(
      () => batch([{ type: 'MoveClip', clipId, start: r(-1) }]),
      fails('INVALID_INPUT', /position/),
    );
    await assert.rejects(
      () => batch([{ type: 'ApplyPrimitive', name: 'captions', clipId }]),
      fails('INVALID_INPUT', /transcript/),
    );
    await assert.rejects(
      () => batch([{ type: 'ApplyPrimitive', name: 'reframe', clipId }]),
      fails('INVALID_INPUT', /focus point/),
    );
    await assert.rejects(
      () => batch([{ type: 'RippleDeleteRange', trackId: broll, start: r(0), duration: r(1) }]),
      fails('INVALID_INPUT', /no clips/),
    );
    assert.equal(await readFile(join(dir, 'content.json'), 'utf8'), before);
  });

  it('trims the head from an in point and the tail from a duration', async () => {
    const { add, batch } = await setup();
    const clipId = await add({ duration: r(10) });
    const head = clipOf(await batch([{ type: 'TrimClip', clipId, inPoint: r(2) }]), clipId);
    assert.deepEqual(
      [sec(head.start), sec(head.inPoint), sec(head.duration), sec(head.outPoint)],
      [0, 2, 8, 10],
    );
    const tail = clipOf(await batch([{ type: 'TrimClip', clipId, duration: r(3) }]), clipId);
    assert.deepEqual([sec(tail.inPoint), sec(tail.duration), sec(tail.outPoint)], [2, 3, 5]);
  });

  it('reorders and packs a track, carrying linked partners', async () => {
    const { store, linkedPair, add, batch } = await setup();
    const { videoId, audioId } = await linkedPair({ start: r(0), inPoint: r(0), duration: r(4) });
    const second = await add({ start: r(6), duration: r(3) });
    const trackId = trackOf(await store.open(PROJECT), 'PRIMARY_VIDEO').id;
    const next = await batch([{ type: 'ReorderClips', trackId, clipIds: [second, videoId] }]);
    assert.deepEqual(
      trackOf(next, 'PRIMARY_VIDEO').clips.map((clip) => clip.id),
      [second, videoId],
    );
    assert.deepEqual(starts(next, 'PRIMARY_VIDEO'), [
      [0, 3],
      [3, 4],
    ]);
    assert.equal(sec(clipOf(next, audioId).start), 3);
    await assert.rejects(
      () => batch([{ type: 'ReorderClips', trackId, clipIds: [second] }]),
      fails('INVALID_INPUT', /exactly once/),
    );
  });

  it('ripple deletes a middle range, closing the gap on linked tracks too', async () => {
    const { store, linkedPair, batch } = await setup();
    await linkedPair({ start: r(0), inPoint: r(0), duration: r(10) });
    await linkedPair({ start: r(10), inPoint: r(0), duration: r(5) });
    const trackId = trackOf(await store.open(PROJECT), 'PRIMARY_VIDEO').id;
    const next = await batch([{ type: 'RippleDeleteRange', trackId, start: r(4), duration: r(2) }]);
    assert.deepEqual(starts(next, 'PRIMARY_VIDEO'), [
      [0, 4],
      [4, 4],
      [8, 5],
    ]);
    assert.deepEqual(starts(next, 'PRIMARY_AUDIO'), [
      [0, 4],
      [4, 4],
      [8, 5],
    ]);
    assert.equal(sec(trackOf(next, 'PRIMARY_VIDEO').clips[1]!.inPoint), 6);
    assert.equal(next.linkGroups.length, 3);
  });

  it('makes J-cuts and L-cuts in sync and refuses them without enough source audio', async () => {
    const { linkedPair, batch } = await setup();
    const { videoId, audioId } = await linkedPair({ start: r(5), inPoint: r(3), duration: r(4) });
    const j = clipOf(await batch([{ type: 'SetJCut', clipId: videoId, lead: r(1) }]), audioId);
    assert.deepEqual([sec(j.start), sec(j.inPoint), sec(j.duration)], [4, 2, 5]);
    const l = clipOf(await batch([{ type: 'SetLCut', clipId: audioId, lag: r(3, 2) }]), audioId);
    assert.deepEqual([sec(l.start), sec(l.inPoint), sec(l.duration)], [5, 3, 5.5]);
    await assert.rejects(
      () => batch([{ type: 'SetJCut', clipId: videoId, lead: r(4) }]),
      fails('INVALID_INPUT', /not enough audio before/),
    );
    await assert.rejects(
      () => batch([{ type: 'SetLCut', clipId: videoId, lag: r(14) }]),
      fails('INVALID_INPUT', /not enough audio after/),
    );
  });

  it('detaches embedded audio for a J-cut on an unlinked video and keeps the result editable', async () => {
    const { store, add, batch } = await setup();
    const clipId = await add({ start: r(5), inPoint: r(3), duration: r(4) });
    await store.setClipEffects(PROJECT, {
      clipId,
      effects: { audio: { gainDb: 2 }, transform: { scale: 1.2, x: 0, y: 0 } },
    });
    const next = await batch([{ type: 'SetJCut', clipId, lead: r(1) }]);
    const audio = trackOf(next, 'PRIMARY_AUDIO').clips[0]!;
    assert.equal(audio.assetId, VIDEO);
    assert.equal(audio.linkedClipId, clipId);
    assert.deepEqual(audio.effects, { audio: { gainDb: 2 } });
    assert.deepEqual(clipOf(next, clipId).effects, {
      audio: { gainDb: -40 },
      transform: { scale: 1.2, x: 0, y: 0 },
    });
    const moved = await store.moveClip(PROJECT, { clipId: audio.id, start: r(6) });
    assert.equal(sec(clipOf(moved, clipId).start), 7);
    await store.unlinkClips(PROJECT, { clipIds: [clipId, audio.id] });
    await assert.rejects(
      () =>
        store.moveClip(PROJECT, { clipId: audio.id, start: r(0), trackId: clipOf(moved, clipId).trackId }),
      fails('INVALID_INPUT', /audio track/),
    );
  });
});

describe('durability', () => {
  it('keeps linked times exact and safe over hundreds of edits with awkward denominators', async () => {
    const { store, linkedPair, add } = await setup();
    const { videoId, audioId } = await linkedPair({ start: r(1), inPoint: r(2), duration: r(10) });
    await add({ start: r(15), duration: r(1) });
    let content = await store.open(PROJECT);
    for (let i = 1; i <= 150; i += 1) {
      content = await store.moveClip(PROJECT, {
        clipId: i % 2 ? videoId : audioId,
        start: r(i * 7 + 1, [30, 1001, 48_000, 997, 24][i % 5]!),
      });
      content = await store.trimClip(PROJECT, {
        clipId: videoId,
        duration: r(5000 + i * 13, [1000, 1001, 997][i % 3]!),
      });
      for (const clip of clipsOf(content)) {
        for (const time of [clip.start, clip.duration, clip.inPoint, clip.outPoint]) {
          if (time) assert.ok(Number.isSafeInteger(time.numerator) && Number.isSafeInteger(time.denominator));
        }
      }
      const [video, audio] = [clipOf(content, videoId), clipOf(content, audioId)];
      assert.ok(Math.abs(sec(video.start) - sec(audio.start)) < 1e-5);
      assert.ok(Math.abs(sec(video.duration) - sec(audio.duration)) < 1e-5);
    }
  });

  it('keeps the ids of a new project stable until its first edit', async () => {
    const root = await mkdtemp(join(tmpdir(), 'acp-batch-'));
    const projects = new LocalProjectStore(root);
    await projects.createAt(PROJECT, 'New');
    const store = new LocalProjectContentStore(projects, root);
    const trackId = (await store.open(PROJECT)).composition.tracks[0]!.id;
    const renamed = await store.renameTrack(PROJECT, { trackId, name: 'Interview' });
    assert.equal(renamed.composition.tracks[0]?.name, 'Interview');
  });

  it('restores a lost content file from the journal instead of opening an empty timeline', async () => {
    const { dir, reopen, add, store } = await setup();
    await add();
    const before = await store.open(PROJECT);
    await rm(join(dir, 'content.json'));
    assert.deepEqual(await reopen().open(PROJECT), before);
    assert.ok((await stat(join(dir, 'content.json'))).isFile());
  });

  it('still undoes a trim after the media was relinked to a shorter file', async () => {
    const { store, add } = await setup();
    const clipId = await add({ duration: r(10) });
    await store.trimClip(PROJECT, { clipId, duration: r(2) });
    await store.recordImportedAssets(PROJECT, [media(VIDEO, 'VIDEO', 5)]);
    assert.equal(sec(clipOf(await store.undo(PROJECT), clipId).duration), 10);
  });

  it('changes the speed of a clip with its sound in one step, and what follows moves along', async () => {
    const { store, add, batch, linkedPair } = await setup();
    const { videoId, audioId } = await linkedPair({ start: r(0), inPoint: r(1), duration: r(4) });
    const nextId = await add({ start: r(4), duration: r(2) });
    const before = await store.open(PROJECT);
    await batch([{ type: 'SetSpeed', clipId: videoId, speed: 0.5 }]);
    const slow = await store.open(PROJECT);
    assert.deepEqual([videoId, audioId].map((id) => [sec(clipOf(slow, id).duration), clipOf(slow, id).effects?.speed]), [[8, 0.5], [8, 0.5]]);
    assert.equal(sec(clipOf(slow, nextId).start), 8);
    assert.deepEqual(timeline(await store.undo(PROJECT)), timeline(before));
    const pictureId = await add({ assetId: IMAGE, start: r(20) });
    await assert.rejects(() => batch([{ type: 'SetSpeed', clipId: pictureId, speed: 2 }]), fails('INVALID_INPUT', /picture has no speed/));
  });

  it('notices a journal changed outside the running store', async () => {
    const { dir, store, add } = await setup();
    await add();
    await writeFile(join(dir, 'journal.json'), '{broken', 'utf8');
    await assert.rejects(() => store.history(PROJECT), fails('CORRUPT', /journal/));
  });
});
