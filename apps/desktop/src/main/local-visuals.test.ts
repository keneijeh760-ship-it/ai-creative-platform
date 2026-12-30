import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { LocalProjectContentStore } from './local-project-content';
import { LocalProjectStore } from './local-projects';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const ASSET = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const title = (n: number, text = 'Sale') => ({ id: `${n}0000000-0000-4000-8000-000000000000`, startSeconds: 1, durationSeconds: 2, text });

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'acp-visuals-'));
  await new LocalProjectStore(root).createAt(PROJECT, 'Visuals');
  const open = () => new LocalProjectContentStore(new LocalProjectStore(root), root);
  const store = open();
  await store.recordImportedAssets(PROJECT, [{ id: ASSET, kind: 'VIDEO', fileName: 'a.mp4', mimeType: 'video/mp4', sha256: 'a', durationSeconds: 10, width: 1920, height: 1080 }]);
  const { clipId } = await store.addClip(PROJECT, { assetId: ASSET });
  const set = async (change: object) => store.setVisuals(PROJECT, { baseRevision: (await store.open(PROJECT)).revision, ...change });
  return { store, open, set, clipId };
}

describe('text, filters and transitions', () => {
  it('saves text as one step that undo, redo and a restart keep', async () => {
    const { store, open, set } = await setup();
    const styled = { ...title(1), text: '₦5,000 ọjà', style: { font: 'anton', color: '#ffe14d', position: { x: 0.5, y: 0.2 } } };
    await set({ titles: [styled] });
    await set({ titles: [styled, title(2)] });
    assert.deepEqual((await open().open(PROJECT)).composition.titles, [styled, title(2)]);
    assert.deepEqual((await open().undo(PROJECT)).composition.titles, [styled]);
    assert.equal((await store.undo(PROJECT)).composition.titles, undefined, 'a project without text has no new field');
    await store.redo(PROJECT);
    await store.checkpoint(PROJECT);
    assert.deepEqual((await open().redo(PROJECT)).composition.titles, [styled, title(2)]);
  });

  it('keeps a card with its times, and puts a grid of pictures on in one step', async () => {
    const { store, open, set } = await setup();
    const list = { ...title(1), text: 'First\nSecond', graphic: { id: 'list', bullets: 'tick', accent: '#5cf08a', times: [0.4, 1.4] } };
    await set({ titles: [list] });
    assert.deepEqual((await open().open(PROJECT)).composition.titles, [list]);
    await assert.rejects(set({ titles: [{ ...list, graphic: { id: 'list', times: [-1] } }] }));

    const before = await store.open(PROJECT);
    const time = (numerator: number) => ({ numerator, denominator: 1 });
    const actions = [0.25, 0.5, 0.75].map((x) => ({ type: 'InsertOnTop' as const, assetId: ASSET, start: time(2), inPoint: time(0), outPoint: time(3), layout: { x, y: 0.5, scale: 0.3 } }));
    const done = await store.applyBatch(PROJECT, { baseRevision: before.revision, actions });
    const on = done.composition.tracks.filter((track) => track.kind === 'VIDEO').flatMap((track) => track.clips.filter((clip) => clip.effects?.layout));
    assert.deepEqual(on.map((clip) => clip.start), [time(2), time(2), time(2)]);
    assert.deepEqual((await store.undo(PROJECT)).composition, before.composition);
  });

  it('puts the clips and music of a template on in one step, after what is there or instead of it', async () => {
    const { store, open, set, clipId } = await setup();
    const SONG = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    await store.recordImportedAssets(PROJECT, [{ id: SONG, kind: 'AUDIO', fileName: 's.wav', mimeType: 'audio/wav', sha256: 's', durationSeconds: 30, width: null, height: null }]);
    await set({ titles: [title(1)] });
    const before = await store.open(PROJECT);
    const time = (numerator: number) => ({ numerator, denominator: 1 });
    const fill = (at: number) => [
      { assetId: ASSET, trackKind: 'VIDEO', start: time(at), duration: time(2), inPoint: time(1), effects: null },
      { assetId: ASSET, trackKind: 'VIDEO', start: time(at + 2), duration: time(3), inPoint: time(5), effects: { transitionIn: { id: 'dip_white', seconds: 0.2 } } },
      { assetId: SONG, trackKind: 'AUDIO', start: time(at), duration: time(5), inPoint: time(0), effects: { audio: { fadeOutSeconds: 1 } } },
    ];
    const clipsOf = (content: typeof before, role: string) => content.composition.tracks.filter((track) => track.role === role).flatMap((track) => track.clips);
    const after = await set({ fill: { replace: false, clips: fill(10) }, titles: [title(1), title(2)] });
    assert.deepEqual(clipsOf(after, 'PRIMARY_VIDEO').map((clip) => clip.start), [clipsOf(before, 'PRIMARY_VIDEO')[0]!.start, time(10), time(12)]);
    assert.equal(clipsOf(after, 'MUSIC').length, 1);
    assert.deepEqual((await store.undo(PROJECT)).composition, before.composition);
    const instead = await set({ fill: { replace: true, clips: fill(0) }, titles: [title(2)] });
    assert.equal(clipsOf(instead, 'PRIMARY_VIDEO').some((clip) => clip.id === clipId), false);
    assert.deepEqual((await open().open(PROJECT)).composition, instead.composition);
    assert.deepEqual((await open().undo(PROJECT)).composition, before.composition);

    for (const clips of [[], [{ ...fill(0)[0], assetId: 4 }], [{ ...fill(0)[0], effects: { look: { strength: 9 } } }], [{ ...fill(0)[0], duration: time(60) }], [{ ...fill(0)[0], assetId: clipId }]]) await assert.rejects(set({ fill: { replace: true, clips } }));
    await store.setTrackState(PROJECT, { trackId: before.composition.tracks.find((track) => track.role === 'PRIMARY_VIDEO')!.id, locked: true });
    await assert.rejects(set({ fill: { replace: true, clips: fill(0) } }), /locked/);
  });

  it('undoing another edit leaves the text alone', async () => {
    const { store, set, clipId } = await setup();
    await set({ titles: [title(1)] });
    await store.setClipEffects(PROJECT, { clipId, effects: { look: { id: 'silver' } } });
    assert.deepEqual((await store.undo(PROJECT)).composition.titles, [title(1)]);
  });

  it('keeps the transition on the first half and the fade out on the second half of a split', async () => {
    const { store, set, clipId } = await setup();
    const effects = { transitionIn: { id: 'dissolve', seconds: 0.5 }, fadeOutSeconds: 1, look: { id: 'silver', strength: 0.5 } };
    await set({ clips: [{ clipId, effects }] });
    const { revision } = await store.open(PROJECT);
    const split = await store.applyBatch(PROJECT, { baseRevision: revision, actions: [{ type: 'SplitClip', clipId, at: { numerator: 5, denominator: 1 } }] });
    const video = split.composition.tracks.find((track) => track.kind === 'VIDEO')!.clips;
    const [left, right] = [...video].sort((a, b) => a.start.numerator / a.start.denominator - b.start.numerator / b.start.denominator);
    assert.deepEqual(left!.effects, { transitionIn: effects.transitionIn, look: effects.look });
    assert.deepEqual(right!.effects, { fadeOutSeconds: 1, look: effects.look });
  });

  it('refuses text and settings out of range, and stale requests', async () => {
    const { store, set, clipId } = await setup();
    const before = (await store.open(PROJECT)).revision;
    for (const change of [{}, { titles: [{ ...title(1), text: '' }] }, { titles: [title(1), title(1)] }, { titles: [{ ...title(1), style: { color: 'red' } }] }, { clips: [{ clipId, effects: { look: { strength: 4 } } }] }]) {
      await assert.rejects(set(change), /out of range/);
    }
    await assert.rejects(store.setVisuals(PROJECT, { baseRevision: 99, titles: [] }), /same time/);
    assert.equal((await store.open(PROJECT)).revision, before);
  });
});
