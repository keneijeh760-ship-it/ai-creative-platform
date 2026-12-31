import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { type LocalContentAsset, type LocalProjectContent, LocalProjectContentStore, parseJournal } from './local-project-content';
import { LocalProjectStore } from './local-projects';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const WIDE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TALL = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const media = (id: string, width: number, height: number): LocalContentAsset => ({
  id,
  kind: 'VIDEO',
  fileName: `${width}.mp4`,
  mimeType: 'video/mp4',
  sha256: id,
  durationSeconds: 10,
  width,
  height,
});
const size = (content: LocalProjectContent) => [content.composition.width, content.composition.height];
const zooms = (content: LocalProjectContent) =>
  content.composition.tracks.flatMap((track) => track.clips.map((clip) => clip.effects?.transform?.scale ?? 1));

async function setup(shape?: string) {
  const root = await mkdtemp(join(tmpdir(), 'acp-shape-'));
  const projects = new LocalProjectStore(root);
  await projects.createAt(PROJECT, 'Shape');
  const store = new LocalProjectContentStore(projects, root);
  if (shape) await store.startWithFormat(PROJECT, { shape });
  const reopen = () => new LocalProjectContentStore(new LocalProjectStore(root), root);
  const setFrame = async (change: Record<string, unknown>) =>
    store.setFrame(PROJECT, { baseRevision: (await store.open(PROJECT)).revision, ...change });
  const addMedia = async () => {
    await store.recordImportedAssets(PROJECT, [media(WIDE, 1920, 1080), media(TALL, 1080, 1920)]);
    const { clipId } = await store.addClip(PROJECT, { assetId: WIDE });
    await store.addClip(PROJECT, { assetId: TALL });
    return clipId;
  };
  return { dir: join(root, PROJECT), store, reopen, setFrame, addMedia };
}

describe('frame shape', () => {
  it('starts a project in the chosen shape without an undo step, and writes nothing for the default', async () => {
    const wide = await setup('16:9');
    assert.deepEqual((await readdir(wide.dir)).filter((name) => name !== 'project.json' && name !== 'manifest.json'), []);
    const { store, reopen, setFrame } = await setup('9:16');
    assert.deepEqual(size(await reopen().open(PROJECT)), [1080, 1920]);
    assert.equal((await store.history(PROJECT)).canUndo, false);
    await assert.rejects(store.startWithFormat(PROJECT, { shape: '1:1' }), /already started/);
    assert.deepEqual(size(await setFrame({ shape: '1:1' })), [1080, 1080]);
    assert.deepEqual(size(await store.undo(PROJECT)), [1080, 1920]);
    assert.equal((await store.history(PROJECT)).canUndo, false);
  });

  it('changes the shape as one step that undo, redo, a restart and a checkpoint keep', async () => {
    const { store, reopen, setFrame, addMedia } = await setup();
    assert.deepEqual(size(await setFrame({ shape: '1:1' })), [1080, 1080]);
    assert.deepEqual(size(await store.undo(PROJECT)), [1920, 1080]);
    const clipId = await addMedia();
    assert.deepEqual(size(await setFrame({ shape: '9:16' })), [1080, 1920]);
    await store.checkpoint(PROJECT);
    await setFrame({ shape: '1:1', framing: 'fill' });
    await store.applyBatch(PROJECT, { baseRevision: (await store.open(PROJECT)).revision, actions: [{ type: 'RemoveClip', clipId }] });
    const again = reopen();
    assert.deepEqual(size(await again.undo(PROJECT)), [1080, 1080]);
    const filled = await again.undo(PROJECT);
    assert.deepEqual([size(filled), zooms(filled)], [[1080, 1920], [1, 1]]);
    assert.deepEqual(size(await again.undo(PROJECT)), [1920, 1080]);
    await again.redo(PROJECT);
    const redone = await again.redo(PROJECT);
    assert.deepEqual([size(redone), zooms(redone)], [[1080, 1080], [1.78, 1.78]]);
  });

  it('keeps filled clips filled, other zooms as they are, and locked clips untouched', async () => {
    const { store, setFrame, addMedia } = await setup();
    const clipId = await addMedia();
    assert.deepEqual(zooms(await setFrame({ shape: '9:16' })), [1, 1]);
    assert.deepEqual(zooms(await setFrame({ framing: 'fill' })), [3.17, 1]);
    assert.deepEqual(zooms(await setFrame({ shape: '1:1' })), [1.78, 1]);
    await store.setClipEffects(PROJECT, { clipId, effects: { transform: { scale: 1.3, x: 0.2, y: 0.5 }, audio: { gainDb: -3 } } });
    assert.deepEqual(zooms(await setFrame({ shape: '9:16' })), [1.3, 1]);
    const fitted = await setFrame({ framing: 'fit' });
    assert.deepEqual(fitted.composition.tracks[0]!.clips[0]!.effects, { audio: { gainDb: -3 } });
    const { revision } = fitted;
    assert.equal((await setFrame({ framing: 'fit' })).revision, revision, 'no change, no undo step');
    await store.setTrackState(PROJECT, { trackId: fitted.composition.tracks[0]!.id, locked: true });
    assert.deepEqual(zooms(await setFrame({ shape: '1:1', framing: 'fill' })), [1, 1]);
  });

  it('uses only record types and fields the journal already had', async () => {
    const { dir, setFrame } = await setup('9:16');
    await setFrame({ shape: '1:1' });
    const raw = await readFile(join(dir, 'journal.json'), 'utf8');
    assert.deepEqual(
      parseJournal(raw, PROJECT).operations.map((item) => [item.commandType, Object.keys(item.payload), item.inverse?.type, Object.keys(item.inverse?.payload as object)]),
      [
        ['RecordLocalAssets', ['assetIds'], 'RemoveLocalAssets', ['assetIds']],
        ['ApplyEditBatch', ['baseRevision', 'actions'], 'RestoreTimeline', ['tracks', 'linkGroups']],
      ],
    );
  });

  it('refuses other sizes and stale requests', async () => {
    const { store, setFrame } = await setup();
    for (const change of [{ shape: '7:3' }, { shape: null }, { framing: 'stretch' }, {}]) await assert.rejects(setFrame(change), /Choose/);
    await assert.rejects(store.setFrame(PROJECT, { baseRevision: 7, shape: '1:1' }), /changed at the same time/);
    assert.deepEqual(size(await store.open(PROJECT)), [1920, 1080]);
  });
});
