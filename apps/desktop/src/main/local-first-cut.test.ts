import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { prepareFirstCut } from '@acp/media-local';
import { LocalProjectContentStore } from './local-project-content';
import { LocalProjectStore } from './local-projects';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const TALK = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SONG = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CLIP = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const value = (time: { numerator: number; denominator: number }) => Math.round((time.numerator / time.denominator) * 100) / 100;

describe('a first cut', () => {
  it('places, cuts, zooms, captions and adds music in one step that one undo takes back', async () => {
    const root = await mkdtemp(join(tmpdir(), 'acp-first-'));
    const projects = new LocalProjectStore(root);
    await projects.createAt(PROJECT, 'First');
    const store = new LocalProjectContentStore(projects, root);
    const common = { width: 1080, height: 1920 };
    await store.recordImportedAssets(PROJECT, [
      { ...common, id: TALK, kind: 'VIDEO', fileName: 'talk.mp4', mimeType: 'video/mp4', sha256: 'a', durationSeconds: 20 },
      { ...common, id: SONG, kind: 'AUDIO', fileName: 'Clouds.mp3', mimeType: 'audio/mpeg', sha256: 'b', durationSeconds: 8 },
    ]);
    const before = await store.open(PROJECT);
    const words = [['One.', 1, 2], ['Two.', 5, 6], ['Three.', 14, 15]].map(([text, startSeconds, endSeconds]) => ({ text, startSeconds, endSeconds }) as { text: string; startSeconds: number; endSeconds: number });
    const plan = await prepareFirstCut(before.composition, before.assets, { pauses: true, captions: true, zooms: true, music: true }, null, {
      hasSound: async () => true,
      pauses: async () => [{ startSeconds: 0, endSeconds: 1 }, { startSeconds: 3, endSeconds: 5 }, { startSeconds: 9, endSeconds: 12 }],
      words: async () => new Map([[TALK, words]]),
      loudness: async (parts) => parts.map(() => ({ lufs: -16 })),
      newId: () => CLIP,
      signal: new AbortController().signal,
    });
    const after = await store.setVisuals(PROJECT, { baseRevision: before.revision, cut: await plan.withMusic(SONG) });
    const main = after.composition.tracks.find((track) => track.role === 'PRIMARY_VIDEO')!.clips;
    assert.deepEqual(main.map((clip) => [value(clip.start), value(clip.inPoint), value(clip.duration)]), [[0, 0.9, 2.2], [2.2, 4.9, 4.2], [6.4, 11.9, 8.1]]);
    assert.deepEqual(main.map((clip) => clip.effects?.transform?.scale ?? 1), [1, 1.15, 1]);
    assert.deepEqual(main.map((clip) => clip.effects?.captions?.cues.map((cue) => cue.text)), [['One.'], ['Two.'], ['Three.']]);
    assert.deepEqual([after.composition.width, after.composition.height], [1080, 1920]);
    // The song is shorter than the video, so it starts again, and it ends with the pictures.
    const music = after.composition.tracks.find((track) => track.clips.some((clip) => clip.assetId === SONG))!;
    assert.equal(music.role, 'MUSIC');
    assert.deepEqual(music.clips.map((clip) => [value(clip.start), value(clip.duration)]), [[0, 8], [8, 6.5]]);
    assert.ok(music.clips.every((clip) => clip.effects?.audio?.duckUnderVoiceDb === -4));
    assert.deepEqual(music.clips.map((clip) => clip.effects?.audio?.fadeOutSeconds), [undefined, 1.5]);
    const undone = await store.undo(PROJECT);
    assert.deepEqual([undone.composition.width, undone.composition.height], [1920, 1080]);
    assert.deepEqual(undone.composition.tracks.flatMap((track) => track.clips), []);
    assert.equal((await store.history(PROJECT)).canUndo, false);
    const redone = await store.redo(PROJECT);
    assert.deepEqual(redone.composition, after.composition);
    await store.undo(PROJECT);
    // Music that begins later in its file is from there to its end, and then from its start.
    const cut = await plan.withMusic(SONG);
    const later = await store.setVisuals(PROJECT, { baseRevision: (await store.open(PROJECT)).revision, cut: { ...cut, music: { ...cut.music, from: { numerator: 3, denominator: 1 } } } });
    assert.deepEqual(later.composition.tracks.find((track) => track.role === 'MUSIC' && track.clips.length > 0)!.clips.map((clip) => [value(clip.start), value(clip.inPoint), value(clip.duration)]), [[0, 3, 5], [5, 0, 8], [13, 0, 1.5]]);
    await store.undo(PROJECT);
  });

  it('makes a wide video fill an upright frame, also where it zooms in', async () => {
    const root = await mkdtemp(join(tmpdir(), 'acp-first-'));
    const projects = new LocalProjectStore(root);
    await projects.createAt(PROJECT, 'Wide');
    const store = new LocalProjectContentStore(projects, root);
    await store.recordImportedAssets(PROJECT, [{ width: 1280, height: 720, id: TALK, kind: 'VIDEO', fileName: 'talk.mp4', mimeType: 'video/mp4', sha256: 'a', durationSeconds: 20 }]);
    const before = await store.open(PROJECT);
    const plan = await prepareFirstCut(before.composition, before.assets, { pauses: true, captions: false, zooms: true, music: false, upright: true }, null, {
      hasSound: async () => true,
      pauses: async () => [{ startSeconds: 3, endSeconds: 5 }, { startSeconds: 9, endSeconds: 12 }],
      words: async () => new Map(),
      loudness: async (parts) => parts.map(() => null),
      newId: () => CLIP,
      signal: new AbortController().signal,
    });
    const { composition } = await store.setVisuals(PROJECT, { baseRevision: before.revision, cut: plan.cut });
    assert.deepEqual([composition.width, composition.height], [1080, 1920]);
    const looks = composition.tracks.find((track) => track.role === 'PRIMARY_VIDEO')!.clips.map((clip) => clip.effects?.transform);
    assert.equal(looks.length, 3);
    // Covers the frame in height: 1920 / (1080 / 1280 * 720) is 3.16.
    assert.ok(looks.every((look) => look && look.scale >= 3.16 && look.scale <= 4 && look.x === 0.5 && look.y === 0.5));
    assert.ok(looks[1]!.scale > looks[0]!.scale * 1.1);
  });
});
