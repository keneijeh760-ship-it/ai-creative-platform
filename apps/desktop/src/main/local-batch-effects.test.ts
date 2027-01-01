import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { LocalTimelineEditAction } from '@acp/contracts';
import { bringSounds } from './local-batch-sounds';
import { LocalProjectContentStore } from './local-project-content';
import { LocalProjectStore } from './local-projects';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const VIDEO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SOUND = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const at = (seconds: number) => ({ numerator: seconds, denominator: 1 });

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'acp-batch-effects-'));
  await new LocalProjectStore(root).createAt(PROJECT, 'Effects');
  const open = () => new LocalProjectContentStore(new LocalProjectStore(root), root);
  const store = open();
  await store.recordImportedAssets(PROJECT, [{ id: VIDEO, kind: 'VIDEO', fileName: 'a.mp4', mimeType: 'video/mp4', sha256: 'a', durationSeconds: 10, width: 1920, height: 1080 }]);
  const { clipId } = await store.addClip(PROJECT, { assetId: VIDEO });
  const addSound = async () => {
    await store.recordImportedAssets(PROJECT, [{ id: SOUND, kind: 'AUDIO', fileName: 'Pop.wav', mimeType: 'audio/wav', sha256: 's', durationSeconds: 0.18, width: null, height: null }]);
    return { id: SOUND };
  };
  const batch = async (...actions: LocalTimelineEditAction[]) => {
    const ready = await bringSounds({ baseRevision: (await store.open(PROJECT)).revision, actions }, { open: () => store.open(PROJECT), addSound });
    return store.applyBatch(PROJECT, ready);
  };
  return { store, open, clipId, addSound, batch };
}

describe('effects in one batch', () => {
  it('changes only what it names, and null takes it away', async () => {
    const { store, clipId, batch } = await setup();
    await store.setClipEffects(PROJECT, { clipId, effects: { look: { id: 'silver' }, audio: { gainDb: -6 }, motion: 'shake' } });
    const done = await batch({ type: 'SetEffects', clipId, effects: { look: null, videoEffects: [{ id: 'blur', amount: 0.4 }] } });
    assert.deepEqual(done.composition.tracks.flatMap((track) => track.clips)[0]!.effects, { audio: { gainDb: -6 }, motion: 'shake', videoEffects: [{ id: 'blur', amount: 0.4 }] });
  });

  it('adds text, a picture on top and a sound as one step, through undo, redo and a restart', async () => {
    const { store, open, batch } = await setup();
    const before = (await store.open(PROJECT)).composition;
    const done = await batch(
      { type: 'AddText', text: 'Hello', startSeconds: 1, durationSeconds: 2 },
      { type: 'InsertOnTop', assetId: VIDEO, start: at(2), inPoint: at(0), outPoint: at(3), layout: { x: 0.75, y: 0.25, scale: 0.4 }, silent: true },
      { type: 'AddSound', soundId: 'pop', start: at(1) },
    );
    assert.equal(done.composition.titles?.[0]?.text, 'Hello');
    assert.deepEqual(done.composition.tracks.find((track) => track.role === 'BROLL')!.clips[0]!.effects, { layout: { x: 0.75, y: 0.25, scale: 0.4 }, audio: { gainDb: -40 } });
    const sound = done.composition.tracks.find((track) => track.clips.some((clip) => clip.assetId === SOUND))!;
    assert.equal(sound.kind, 'AUDIO');
    assert.notEqual(sound.role, 'PRIMARY_AUDIO');
    assert.deepEqual((await open().undo(PROJECT)).composition, before);
    assert.deepEqual((await open().redo(PROJECT)).composition, done.composition);
    const [title] = done.composition.titles!;
    assert.equal((await batch({ type: 'RemoveText', textId: title!.id })).composition.titles, undefined);
    assert.deepEqual((await store.undo(PROJECT)).composition.titles, [title]);
  });

  it('applies nothing for an older timeline, and never saves a sound that is not in the project', async () => {
    const { store, clipId, addSound } = await setup();
    const { revision } = await store.open(PROJECT);
    await store.setClipEffects(PROJECT, { clipId, effects: { motion: 'shake' } });
    let asked = 0;
    const batch = { baseRevision: revision, actions: [{ type: 'AddSound' as const, soundId: 'pop', start: at(0) }] };
    const ready = await bringSounds(batch, { open: () => store.open(PROJECT), addSound: () => ((asked += 1), addSound()) });
    assert.equal(asked, 0);
    await assert.rejects(store.applyBatch(PROJECT, ready), /timeline changed/);
  });
});
