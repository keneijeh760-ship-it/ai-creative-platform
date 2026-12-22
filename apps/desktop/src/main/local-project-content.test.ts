import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { LocalProjectError, LocalProjectStore } from './local-projects';
import {
  LocalProjectContentStore,
  emptyContent,
  parseContent,
  parseCheckpoint,
  parseJournal,
  type LocalContentAsset,
  type LocalContentFs,
} from './local-project-content';

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

function asset(id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'): LocalContentAsset {
  return {
    id,
    kind: 'VIDEO',
    fileName: 'clip.mp4',
    mimeType: 'video/mp4',
    sha256: 'abc',
    durationSeconds: 4,
    width: 640,
    height: 360,
  };
}

async function setup(): Promise<{ dir: string; projects: LocalProjectStore; store: LocalProjectContentStore }> {
  const root = await mkdtemp(join(tmpdir(), 'acp-local-content-'));
  const projects = new LocalProjectStore(join(root, 'Projects'));
  await projects.init();
  await projects.createAt(PROJECT_ID, 'Local cut');
  const store = new LocalProjectContentStore(projects, join(root, 'Projects'));
  return { dir: join(root, 'Projects', PROJECT_ID), projects, store };
}

describe('local project content store', () => {
  it('opens a valid V1 project with no content as an empty local project', async () => {
    const { dir, store } = await setup();
    const before = await readFile(join(dir, 'project.json'), 'utf8');
    const content = await store.open(PROJECT_ID);
    assert.equal(content.revision, 0);
    assert.equal(content.composition.tracks.length, 3);
    assert.equal(content.assets.length, 0);
    assert.equal(await readFile(join(dir, 'project.json'), 'utf8'), before);
    await assert.rejects(() => readFile(join(dir, 'content.json'), 'utf8'));
  });

  it('creates content, persists AddClip, and reloads it', async () => {
    const { dir, store } = await setup();
    await store.recordImportedAssets(PROJECT_ID, [asset()]);
    const added = await store.addClip(PROJECT_ID, { assetId: asset().id, trackKind: 'VIDEO' });
    assert.equal(added.content.revision, 2);
    assert.equal(added.content.composition.tracks[0]?.clips.length, 1);
    const reloaded = await new LocalProjectContentStore(new LocalProjectStore(join(dir, '..')), join(dir, '..')).open(PROJECT_ID);
    assert.equal(reloaded.composition.tracks.flatMap((track) => track.clips).length, 1);
    const journal = parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT_ID);
    assert.equal(journal.operations.at(-1)?.inverse?.type, 'RemoveClip');
    assert.equal(journal.operations.at(-1)?.status, 'committed');
  });

  it('rejects invalid commands, duplicate clips, and the wrong project UUID', async () => {
    const { dir, store } = await setup();
    await store.recordImportedAssets(PROJECT_ID, [asset()]);
    await assert.rejects(() => store.addClip(PROJECT_ID, { assetId: 'not-a-uuid', trackKind: 'VIDEO' }), (error: unknown) => error instanceof LocalProjectError);
    await assert.rejects(() => store.addClip(PROJECT_ID, { assetId: asset().id, trackKind: 'AUDIO' }), (error: unknown) => error instanceof LocalProjectError);
    const first = await store.addClip(PROJECT_ID, { assetId: asset().id, trackKind: 'VIDEO' });
    const { applyAddClip } = await import('./local-project-content');
    assert.throws(
      () => applyAddClip(first.content, { assetId: asset().id, trackKind: 'VIDEO' }, () => first.clipId),
      (error: unknown) => error instanceof LocalProjectError && error.code === 'DUPLICATE',
    );
    await assert.rejects(() => store.open(OTHER_ID), (error: unknown) => error instanceof LocalProjectError);
    await writeFile(join(dir, 'content.json'), `${JSON.stringify({ ...parseContent(await readFile(join(dir, 'content.json'), 'utf8'), PROJECT_ID), projectId: OTHER_ID }, null, 2)}\n`, 'utf8');
    await assert.rejects(() => store.open(PROJECT_ID), (error: unknown) => error instanceof LocalProjectError && error.code === 'CORRUPT');
  });

  it('rejects unsupported schemas and preserves corrupt content', async () => {
    const { dir, store } = await setup();
    await writeFile(join(dir, 'content.json'), `${JSON.stringify({ ...emptyContent(PROJECT_ID), schemaVersion: 2 }, null, 2)}\n`, 'utf8');
    await assert.rejects(() => store.open(PROJECT_ID), (error: unknown) => error instanceof LocalProjectError && error.code === 'UNSUPPORTED');
    const unsupported = await readFile(join(dir, 'content.json'), 'utf8');
    assert.match(unsupported, /"schemaVersion": 2/);
    await writeFile(join(dir, 'content.json'), '{not-json', 'utf8');
    await assert.rejects(() => store.open(PROJECT_ID), (error: unknown) => error instanceof LocalProjectError && error.code === 'CORRUPT');
    assert.equal(await readFile(join(dir, 'content.json'), 'utf8'), '{not-json');
  });

  it('recovers an interrupted staged write and repeats recovery safely', async () => {
    const { dir, projects, store } = await setup();
    const next = emptyContent(PROJECT_ID);
    next.revision = 1;
    next.assets = [asset()];
    const journal = {
      schemaVersion: 1,
      projectId: PROJECT_ID,
      operations: [
        {
          id: randomUUID(),
          status: 'staged',
          commandType: 'RecordLocalAssets',
          payload: { assetIds: [asset().id] },
          inverse: { type: 'RemoveLocalAssets', payload: { assetIds: [asset().id] } },
          baseRevision: 0,
          revision: 1,
          nextContent: next,
        },
      ],
    };
    await writeFile(join(dir, 'journal.json'), `${JSON.stringify(journal, null, 2)}\n`, 'utf8');
    const recovered = await store.open(PROJECT_ID);
    assert.equal(recovered.revision, 1);
    assert.equal(recovered.assets.length, 1);
    const again = await new LocalProjectContentStore(projects, join(dir, '..')).open(PROJECT_ID);
    assert.equal(again.revision, 1);
    const committed = parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT_ID);
    assert.equal(committed.operations[0]?.status, 'committed');
  });

  it('does not publish a successful edit when the content write fails', async () => {
    const root = await mkdtemp(join(tmpdir(), 'acp-local-content-'));
    const projects = new LocalProjectStore(join(root, 'Projects'));
    await projects.init();
    await projects.createAt(PROJECT_ID, 'Local cut');
    const real = new LocalProjectContentStore(projects, join(root, 'Projects'));
    await real.recordImportedAssets(PROJECT_ID, [asset()]);
    const before = await readFile(join(root, 'Projects', PROJECT_ID, 'content.json'), 'utf8');
    const failing: LocalContentFs = {
      mkdir: async () => undefined,
      readFile: (path, encoding) => readFile(path, encoding),
      writeSynced: async (path, data) => {
        if (path.includes('content.json.') && path.endsWith('.tmp')) throw new Error('disk full');
        const { writeFile: write } = await import('node:fs/promises');
        await write(path, data, 'utf8');
      },
      rename: async (from, to) => {
        const { rename } = await import('node:fs/promises');
        await rename(from, to);
      },
      rm: async (path, options) => {
        const { rm } = await import('node:fs/promises');
        await rm(path, options);
      },
      stat: async (path) => {
        const { stat } = await import('node:fs/promises');
        return stat(path);
      },
      syncDir: async () => undefined,
    };
    const store = new LocalProjectContentStore(projects, join(root, 'Projects'), failing);
    await assert.rejects(() => store.addClip(PROJECT_ID, { assetId: asset().id, trackKind: 'VIDEO' }), (error: unknown) => error instanceof LocalProjectError && error.code === 'WRITE_FAILED');
    assert.equal(await readFile(join(root, 'Projects', PROJECT_ID, 'content.json'), 'utf8'), before);
  });

  it('serializes concurrent writers for the same project', async () => {
    const { store } = await setup();
    await store.recordImportedAssets(PROJECT_ID, [asset(), asset('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')]);
    const [first, second] = await Promise.all([
      store.addClip(PROJECT_ID, { assetId: asset().id, trackKind: 'VIDEO' }),
      store.addClip(PROJECT_ID, { assetId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', trackKind: 'VIDEO' }),
    ]);
    const opened = await store.open(PROJECT_ID);
    assert.equal(opened.composition.tracks[0]?.clips.length, 2);
    assert.notEqual(first.revision, second.revision);
  });
});

describe('local editing operations', () => {
  async function seeded() {
    const setupResult = await setup();
    await setupResult.store.recordImportedAssets(PROJECT_ID, [asset()]);
    const added = await setupResult.store.addClip(PROJECT_ID, { assetId: asset().id, trackKind: 'VIDEO' });
    return { ...setupResult, clipId: added.clipId, content: added.content };
  }

  it('moves a clip to a valid position and rejects missing clips, tracks, and positions', async () => {
    const { store, clipId, content } = await seeded();
    const moved = await store.moveClip(PROJECT_ID, { clipId, start: { numerator: 1500, denominator: 1000 } });
    assert.deepEqual(moved.composition.tracks[0]?.clips[0]?.start, { numerator: 1500, denominator: 1000 });
    assert.equal(moved.composition.tracks[0]?.clips[0]?.id, clipId);
    assert.equal(moved.composition.tracks[0]?.clips[0]?.assetId, asset().id);
    await assert.rejects(() => store.moveClip(PROJECT_ID, { clipId: OTHER_ID, start: { numerator: 0, denominator: 1 } }), (error: unknown) => error instanceof LocalProjectError);
    await assert.rejects(
      () => store.moveClip(PROJECT_ID, { clipId, start: { numerator: 0, denominator: 1 }, trackId: content.composition.tracks[1]!.id }),
      (error: unknown) => error instanceof LocalProjectError,
    );
    await assert.rejects(() => store.moveClip(PROJECT_ID, { clipId, start: { numerator: -1, denominator: 1 } }), (error: unknown) => error instanceof LocalProjectError);
  });

  it('trims the start and end of a clip and rejects invalid or zero-length results', async () => {
    const { store, clipId } = await seeded();
    const startTrim = await store.trimClip(PROJECT_ID, {
      clipId,
      start: { numerator: 1, denominator: 1 },
      duration: { numerator: 3, denominator: 1 },
      inPoint: { numerator: 1, denominator: 1 },
    });
    const startClip = startTrim.composition.tracks[0]?.clips[0];
    assert.deepEqual(startClip?.start, { numerator: 1, denominator: 1 });
    assert.deepEqual(startClip?.duration, { numerator: 3, denominator: 1 });
    assert.deepEqual(startClip?.inPoint, { numerator: 1, denominator: 1 });
    const endTrim = await store.trimClip(PROJECT_ID, { clipId, duration: { numerator: 2, denominator: 1 } });
    assert.deepEqual(endTrim.composition.tracks[0]?.clips[0]?.duration, { numerator: 2, denominator: 1 });
    assert.deepEqual(endTrim.composition.tracks[0]?.clips[0]?.inPoint, { numerator: 1, denominator: 1 });
    await assert.rejects(() => store.trimClip(PROJECT_ID, { clipId, duration: { numerator: 0, denominator: 1 } }), (error: unknown) => error instanceof LocalProjectError);
    await assert.rejects(
      () => store.trimClip(PROJECT_ID, { clipId, duration: { numerator: 5, denominator: 1 }, inPoint: { numerator: 1, denominator: 1 } }),
      (error: unknown) => error instanceof LocalProjectError,
    );
  });

  it('splits a clip with source continuity and unique identities', async () => {
    const { store, clipId } = await seeded();
    const split = await store.splitClip(PROJECT_ID, { clipId, at: { numerator: 2, denominator: 1 } });
    const clips = split.composition.tracks[0]?.clips ?? [];
    assert.equal(clips.length, 2);
    assert.equal(clips[0]?.id, clipId);
    assert.notEqual(clips[1]?.id, clipId);
    assert.deepEqual(clips[0]?.duration, { numerator: 2, denominator: 1 });
    assert.deepEqual(clips[1]?.start, { numerator: 2, denominator: 1 });
    assert.deepEqual(clips[1]?.inPoint, { numerator: 2, denominator: 1 });
    assert.deepEqual(clips[0]?.outPoint, clips[1]?.inPoint);
    await assert.rejects(() => store.splitClip(PROJECT_ID, { clipId, at: { numerator: 0, denominator: 1 } }), (error: unknown) => error instanceof LocalProjectError);
    await assert.rejects(() => store.splitClip(PROJECT_ID, { clipId, at: { numerator: 4, denominator: 1 } }), (error: unknown) => error instanceof LocalProjectError);
  });

  it('removes a clip, keeps the media asset, and rejects a missing clip', async () => {
    const { dir, store, clipId } = await seeded();
    const mediaPath = join(dir, 'clip.mp4');
    await writeFile(mediaPath, 'local-media', 'utf8');
    const removed = await store.removeClip(PROJECT_ID, { clipId });
    assert.equal(removed.composition.tracks[0]?.clips.length, 0);
    assert.equal(removed.assets[0]?.id, asset().id);
    assert.equal(await readFile(mediaPath, 'utf8'), 'local-media');
    await assert.rejects(() => store.removeClip(PROJECT_ID, { clipId }), (error: unknown) => error instanceof LocalProjectError);
  });
});

describe('persistent local undo and redo', () => {
  async function seeded() {
    const setupResult = await setup();
    await setupResult.store.recordImportedAssets(PROJECT_ID, [asset()]);
    const added = await setupResult.store.addClip(PROJECT_ID, { assetId: asset().id, trackKind: 'VIDEO' });
    return { ...setupResult, clipId: added.clipId };
  }

  it('undoes and redoes each supported operation and restores history after restart', async () => {
    const { dir, projects, store, clipId } = await seeded();
    await store.moveClip(PROJECT_ID, { clipId, start: { numerator: 1, denominator: 1 } });
    await store.trimClip(PROJECT_ID, { clipId, duration: { numerator: 2, denominator: 1 } });
    const split = await store.splitClip(PROJECT_ID, { clipId, at: { numerator: 2, denominator: 1 } });
    const rightId = split.composition.tracks[0]?.clips[1]?.id;
    assert.ok(rightId);
    await store.removeClip(PROJECT_ID, { clipId: rightId });

    const undoneRemove = await store.undo(PROJECT_ID);
    assert.equal(undoneRemove.composition.tracks[0]?.clips.length, 2);
    assert.equal(undoneRemove.composition.tracks[0]?.clips[1]?.id, rightId);
    const undoneSplit = await store.undo(PROJECT_ID);
    assert.equal(undoneSplit.composition.tracks[0]?.clips.length, 1);
    assert.deepEqual(undoneSplit.composition.tracks[0]?.clips[0]?.duration, { numerator: 2, denominator: 1 });
    const undoneTrim = await store.undo(PROJECT_ID);
    assert.deepEqual(undoneTrim.composition.tracks[0]?.clips[0]?.duration, { numerator: 4000, denominator: 1000 });
    const undoneMove = await store.undo(PROJECT_ID);
    assert.deepEqual(undoneMove.composition.tracks[0]?.clips[0]?.start, { numerator: 0, denominator: 1 });
    const undoneAdd = await store.undo(PROJECT_ID);
    assert.equal(undoneAdd.composition.tracks[0]?.clips.length, 0);

    const redoneAdd = await store.redo(PROJECT_ID);
    assert.equal(redoneAdd.composition.tracks[0]?.clips[0]?.id, clipId);
    await store.redo(PROJECT_ID);
    await store.redo(PROJECT_ID);
    await store.redo(PROJECT_ID);
    const redoneRemove = await store.redo(PROJECT_ID);
    assert.equal(redoneRemove.composition.tracks[0]?.clips.length, 1);

    await store.undo(PROJECT_ID);
    const restarted = new LocalProjectContentStore(projects, join(dir, '..'));
    const history = await restarted.history(PROJECT_ID);
    assert.equal(history.canRedo, true);
    assert.equal(history.retentionPolicy, 'retain-all-committed-operations');
    const restored = await restarted.open(PROJECT_ID);
    assert.equal(restored.composition.tracks[0]?.clips.length, 2);
    const journal = parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT_ID);
    assert.equal(journal.operations.at(-1)?.commandType, 'Undo');
    assert.equal(restored.revision, journal.operations.filter((operation) => operation.status === 'committed').at(-1)?.revision);
  });

  it('invalidates redo after a new edit and leaves content unchanged when persistence fails', async () => {
    const { store, clipId } = await seeded();
    await store.moveClip(PROJECT_ID, { clipId, start: { numerator: 1, denominator: 1 } });
    await store.undo(PROJECT_ID);
    assert.equal((await store.history(PROJECT_ID)).canRedo, true);
    await store.trimClip(PROJECT_ID, { clipId, duration: { numerator: 3, denominator: 1 } });
    assert.equal((await store.history(PROJECT_ID)).canRedo, false);

    const root = await mkdtemp(join(tmpdir(), 'acp-local-undo-'));
    const projects = new LocalProjectStore(join(root, 'Projects'));
    await projects.init();
    await projects.createAt(PROJECT_ID, 'Local cut');
    const real = new LocalProjectContentStore(projects, join(root, 'Projects'));
    await real.recordImportedAssets(PROJECT_ID, [asset()]);
    const added = await real.addClip(PROJECT_ID, { assetId: asset().id, trackKind: 'VIDEO' });
    const before = await readFile(join(root, 'Projects', PROJECT_ID, 'content.json'), 'utf8');
    const failing: LocalContentFs = {
      mkdir: async () => undefined,
      readFile: (path, encoding) => readFile(path, encoding),
      writeSynced: async (path, data) => {
        if (path.includes('content.json.') && path.endsWith('.tmp')) throw new Error('disk full');
        const { writeFile: write } = await import('node:fs/promises');
        await write(path, data, 'utf8');
      },
      rename: async (from, to) => {
        const { rename } = await import('node:fs/promises');
        await rename(from, to);
      },
      rm: async (path, options) => {
        const { rm } = await import('node:fs/promises');
        await rm(path, options);
      },
      stat: async (path) => {
        const { stat } = await import('node:fs/promises');
        return stat(path);
      },
      syncDir: async () => undefined,
    };
    const failingStore = new LocalProjectContentStore(projects, join(root, 'Projects'), failing);
    await assert.rejects(() => failingStore.undo(PROJECT_ID), (error: unknown) => error instanceof LocalProjectError && error.code === 'WRITE_FAILED');
    assert.equal(await readFile(join(root, 'Projects', PROJECT_ID, 'content.json'), 'utf8'), before);
    assert.equal((await real.open(PROJECT_ID)).composition.tracks[0]?.clips[0]?.id, added.clipId);
  });

  it('recovers an interrupted undo and rejects a corrupt journal without changing content', async () => {
    const { dir, store, clipId } = await seeded();
    const current = await store.open(PROJECT_ID);
    const undone = {
      ...current,
      revision: current.revision + 1,
      composition: {
        ...current.composition,
        tracks: current.composition.tracks.map((track) => ({ ...track, clips: [] })),
      },
    };
    const journal = parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT_ID);
    const addOperation = journal.operations.find((operation) => operation.commandType === 'AddClip');
    assert.ok(addOperation);
    journal.operations.push({
      id: randomUUID(),
      status: 'staged',
      commandType: 'Undo',
      payload: { operationId: addOperation.id },
      inverse: { type: 'AddClip', payload: addOperation.payload },
      baseRevision: current.revision,
      revision: undone.revision,
      nextContent: undone,
    });
    await writeFile(join(dir, 'journal.json'), `${JSON.stringify(journal, null, 2)}\n`, 'utf8');
    const recovered = await store.open(PROJECT_ID);
    assert.equal(recovered.revision, undone.revision);
    assert.equal(recovered.composition.tracks[0]?.clips.length, 0);
    const recoveredJournal = parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT_ID);
    assert.equal(recoveredJournal.operations.at(-1)?.status, 'committed');
    assert.equal(recoveredJournal.redoStack.at(-1), addOperation.id);
    assert.equal(recovered.composition.tracks.flatMap((track) => track.clips).some((clip) => clip.id === clipId), false);

    const redone = {
      ...current,
      revision: recovered.revision + 1,
    };
    recoveredJournal.operations.push({
      id: randomUUID(),
      status: 'staged',
      commandType: 'Redo',
      payload: { operationId: addOperation.id },
      inverse: addOperation.inverse,
      baseRevision: recovered.revision,
      revision: redone.revision,
      nextContent: redone,
    });
    await writeFile(join(dir, 'content.json'), `${JSON.stringify(recovered, null, 2)}\n`, 'utf8');
    await writeFile(join(dir, 'journal.json'), `${JSON.stringify(recoveredJournal, null, 2)}\n`, 'utf8');
    const recoveredRedo = await store.open(PROJECT_ID);
    assert.equal(recoveredRedo.composition.tracks[0]?.clips[0]?.id, clipId);
    const redoJournal = parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT_ID);
    assert.equal(redoJournal.undoStack.at(-1), addOperation.id);
    assert.equal(redoJournal.redoStack.length, 0);

    const contentBefore = await readFile(join(dir, 'content.json'), 'utf8');
    await writeFile(join(dir, 'journal.json'), '{not-json', 'utf8');
    await assert.rejects(() => store.open(PROJECT_ID), (error: unknown) => error instanceof LocalProjectError && error.code === 'CORRUPT');
    assert.equal(await readFile(join(dir, 'content.json'), 'utf8'), contentBefore);
    assert.equal(await readFile(join(dir, 'journal.json'), 'utf8'), '{not-json');
  });
});

describe('local journal checkpoints', () => {
  async function seeded() {
    const setupResult = await setup();
    await setupResult.store.recordImportedAssets(PROJECT_ID, [asset()]);
    const added = await setupResult.store.addClip(PROJECT_ID, { assetId: asset().id, trackKind: 'VIDEO' });
    await setupResult.store.moveClip(PROJECT_ID, { clipId: added.clipId, start: { numerator: 1, denominator: 1 } });
    return { ...setupResult, clipId: added.clipId };
  }

  it('creates a valid checkpoint, keeps undo/redo, and survives restart plus later edits', async () => {
    const { dir, projects, store, clipId } = await seeded();
    const checkpoint = await store.checkpoint(PROJECT_ID);
    const parsed = parseCheckpoint(await readFile(join(dir, 'checkpoint.json'), 'utf8'), PROJECT_ID);
    assert.equal(parsed.id, checkpoint.id);
    assert.equal(parsed.status, 'complete');
    assert.equal(parsed.operations.length >= 2, true);
    const compacted = parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT_ID);
    assert.equal(compacted.checkpointId, checkpoint.id);
    assert.equal(compacted.operations.length, 0);

    const undone = await store.undo(PROJECT_ID);
    assert.deepEqual(undone.composition.tracks[0]?.clips[0]?.start, { numerator: 0, denominator: 1 });
    const redone = await store.redo(PROJECT_ID);
    assert.deepEqual(redone.composition.tracks[0]?.clips[0]?.start, { numerator: 1, denominator: 1 });
    await store.trimClip(PROJECT_ID, { clipId, duration: { numerator: 2, denominator: 1 } });

    const restarted = new LocalProjectContentStore(projects, join(dir, '..'));
    const opened = await restarted.open(PROJECT_ID);
    assert.equal(opened.composition.tracks[0]?.clips[0]?.id, clipId);
    assert.equal((await restarted.history(PROJECT_ID)).canUndo, true);
    await restarted.undo(PROJECT_ID);
    await restarted.checkpoint(PROJECT_ID);
    const again = await new LocalProjectContentStore(projects, join(dir, '..')).open(PROJECT_ID);
    assert.equal(again.composition.tracks[0]?.clips.length, 1);
    assert.equal((await restarted.history(PROJECT_ID)).undoCount > 0, true);
  });

  it('ignores an incomplete checkpoint, preserves corrupt or unsupported checkpoints, and recovers repeatedly', async () => {
    const { dir, store } = await seeded();
    await writeFile(join(dir, 'checkpoint.pending.json'), '{not-complete', 'utf8');
    const opened = await store.open(PROJECT_ID);
    assert.equal(opened.composition.tracks[0]?.clips.length, 1);

    await store.checkpoint(PROJECT_ID);
    const valid = await readFile(join(dir, 'checkpoint.json'), 'utf8');
    await writeFile(join(dir, 'checkpoint.pending.json'), valid, 'utf8');
    await store.open(PROJECT_ID);
    await store.checkpoint(PROJECT_ID);

    const journal = await readFile(join(dir, 'journal.json'), 'utf8');
    await writeFile(join(dir, 'journal.json'), `${JSON.stringify({ ...parseJournal(journal, PROJECT_ID), checkpointId: null, operations: parseCheckpoint(await readFile(join(dir, 'checkpoint.json'), 'utf8'), PROJECT_ID).operations }, null, 2)}\n`, 'utf8');
    await writeFile(join(dir, 'checkpoint.json'), '{bad-checkpoint', 'utf8');
    const afterCorrupt = await store.open(PROJECT_ID);
    assert.equal(afterCorrupt.composition.tracks[0]?.clips.length, 1);
    assert.equal(await readFile(join(dir, 'checkpoint.json'), 'utf8'), '{bad-checkpoint');

    await store.checkpoint(PROJECT_ID);
    await writeFile(join(dir, 'checkpoint.json'), `${JSON.stringify({ ...parseCheckpoint(await readFile(join(dir, 'checkpoint.json'), 'utf8'), PROJECT_ID), schemaVersion: 2 }, null, 2)}\n`, 'utf8');
    await assert.rejects(() => store.open(PROJECT_ID), (error: unknown) => error instanceof LocalProjectError && error.code === 'UNSUPPORTED');
    assert.match(await readFile(join(dir, 'checkpoint.json'), 'utf8'), /"schemaVersion": 2/);
  });

  it('recovers interrupted checkpoint creation and replacement without losing undo history', async () => {
    const { dir, projects, store, clipId } = await seeded();
    const journalBefore = await readFile(join(dir, 'journal.json'), 'utf8');
    const contentBefore = await readFile(join(dir, 'content.json'), 'utf8');
    await store.checkpoint(PROJECT_ID);
    const created = await readFile(join(dir, 'checkpoint.json'), 'utf8');
    await writeFile(join(dir, 'checkpoint.pending.json'), created, 'utf8');
    await writeFile(join(dir, 'checkpoint.json'), created, 'utf8');
    await writeFile(join(dir, 'journal.json'), journalBefore, 'utf8');
    await writeFile(join(dir, 'content.json'), contentBefore, 'utf8');

    const afterCreateCrash = new LocalProjectContentStore(projects, join(dir, '..'));
    const openedAfterCreate = await afterCreateCrash.open(PROJECT_ID);
    assert.equal(openedAfterCreate.composition.tracks[0]?.clips[0]?.id, clipId);
    const undoneAfterCreate = await afterCreateCrash.undo(PROJECT_ID);
    assert.deepEqual(undoneAfterCreate.composition.tracks[0]?.clips[0]?.start, { numerator: 0, denominator: 1 });
    await afterCreateCrash.redo(PROJECT_ID);

    await afterCreateCrash.checkpoint(PROJECT_ID);
    const previousCheckpoint = await readFile(join(dir, 'checkpoint.json'), 'utf8');
    const durationBeforeTrim = (await afterCreateCrash.open(PROJECT_ID)).composition.tracks[0]?.clips[0]?.duration;
    await afterCreateCrash.trimClip(PROJECT_ID, { clipId, duration: { numerator: 2, denominator: 1 } });
    const journalBeforeReplace = await readFile(join(dir, 'journal.json'), 'utf8');
    await afterCreateCrash.checkpoint(PROJECT_ID);
    const nextCheckpoint = await readFile(join(dir, 'checkpoint.json'), 'utf8');

    await writeFile(join(dir, 'checkpoint.prev.json'), previousCheckpoint, 'utf8');
    await writeFile(join(dir, 'checkpoint.json'), nextCheckpoint, 'utf8');
    await writeFile(join(dir, 'journal.json'), journalBeforeReplace, 'utf8');
    const afterReplaceCrash = new LocalProjectContentStore(projects, join(dir, '..'));
    const openedAfterReplace = await afterReplaceCrash.open(PROJECT_ID);
    assert.deepEqual(openedAfterReplace.composition.tracks[0]?.clips[0]?.duration, { numerator: 2, denominator: 1 });
    assert.equal((await afterReplaceCrash.history(PROJECT_ID)).canUndo, true);
    const undoneAfterReplace = await afterReplaceCrash.undo(PROJECT_ID);
    assert.deepEqual(undoneAfterReplace.composition.tracks[0]?.clips[0]?.duration, durationBeforeTrim);

    await writeFile(join(dir, 'checkpoint.prev.json'), previousCheckpoint, 'utf8');
    await writeFile(join(dir, 'checkpoint.json'), '{bad-replacement', 'utf8');
    await writeFile(join(dir, 'journal.json'), journalBeforeReplace, 'utf8');
    const afterCorruptReplace = new LocalProjectContentStore(projects, join(dir, '..'));
    const restored = await afterCorruptReplace.open(PROJECT_ID);
    assert.equal(restored.composition.tracks[0]?.clips.length, 1);
    assert.equal(parseCheckpoint(await readFile(join(dir, 'checkpoint.json'), 'utf8'), PROJECT_ID).id, parseCheckpoint(previousCheckpoint, PROJECT_ID).id);
    await afterCorruptReplace.open(PROJECT_ID);
  });

  it('leaves the previous valid state intact when checkpointing fails', async () => {
    const root = await mkdtemp(join(tmpdir(), 'acp-local-checkpoint-'));
    const projects = new LocalProjectStore(join(root, 'Projects'));
    await projects.init();
    await projects.createAt(PROJECT_ID, 'Local cut');
    const real = new LocalProjectContentStore(projects, join(root, 'Projects'));
    await real.recordImportedAssets(PROJECT_ID, [asset()]);
    await real.addClip(PROJECT_ID, { assetId: asset().id, trackKind: 'VIDEO' });
    const beforeJournal = await readFile(join(root, 'Projects', PROJECT_ID, 'journal.json'), 'utf8');
    const beforeContent = await readFile(join(root, 'Projects', PROJECT_ID, 'content.json'), 'utf8');
    const failing: LocalContentFs = {
      mkdir: async () => undefined,
      readFile: (path, encoding) => readFile(path, encoding),
      writeSynced: async (path, data) => {
        if (path.includes('checkpoint')) throw new Error('disk full');
        const { writeFile: write } = await import('node:fs/promises');
        await write(path, data, 'utf8');
      },
      rename: async (from, to) => {
        const { rename } = await import('node:fs/promises');
        await rename(from, to);
      },
      rm: async (path, options) => {
        const { rm } = await import('node:fs/promises');
        await rm(path, options);
      },
      stat: async (path) => {
        const { stat } = await import('node:fs/promises');
        return stat(path);
      },
      syncDir: async () => undefined,
    };
    const store = new LocalProjectContentStore(projects, join(root, 'Projects'), failing);
    await assert.rejects(() => store.checkpoint(PROJECT_ID), (error: unknown) => error instanceof LocalProjectError && error.code === 'WRITE_FAILED');
    assert.equal(await readFile(join(root, 'Projects', PROJECT_ID, 'journal.json'), 'utf8'), beforeJournal);
    assert.equal(await readFile(join(root, 'Projects', PROJECT_ID, 'content.json'), 'utf8'), beforeContent);
    assert.equal((await real.open(PROJECT_ID)).composition.tracks[0]?.clips.length, 1);
  });
});

describe('local track management and linked editing', () => {
  function audioAsset(id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'): LocalContentAsset {
    return { ...asset(id), kind: 'AUDIO', fileName: 'tone.wav', mimeType: 'audio/wav' };
  }

  async function seededAv() {
    const setupResult = await setup();
    await setupResult.store.recordImportedAssets(PROJECT_ID, [asset(), audioAsset()]);
    const video = await setupResult.store.addClip(PROJECT_ID, { assetId: asset().id, trackKind: 'VIDEO' });
    const audio = await setupResult.store.addClip(PROJECT_ID, { assetId: audioAsset().id, trackKind: 'AUDIO' });
    return { ...setupResult, videoId: video.clipId, audioId: audio.clipId };
  }

  it('adds, renames, reorders and removes tracks with undo, redo and restart', async () => {
    const { dir, projects, store } = await setup();
    const added = await store.addTrack(PROJECT_ID, { kind: 'VIDEO', name: 'V3' });
    const trackId = added.composition.tracks.find((track) => track.name === 'V3')?.id;
    assert.ok(trackId);
    await store.renameTrack(PROJECT_ID, { trackId, name: 'Titles' });
    const renamed = await store.open(PROJECT_ID);
    assert.equal(renamed.composition.tracks.find((track) => track.id === trackId)?.name, 'Titles');
    const order = [...renamed.composition.tracks].sort((a, b) => a.sortIndex - b.sortIndex).map((track) => track.id);
    await store.reorderTracks(PROJECT_ID, { trackIds: [...order].reverse() });
    await assert.rejects(() => store.reorderTracks(PROJECT_ID, { trackIds: [trackId] }), (error: unknown) => error instanceof LocalProjectError);
    await store.removeTrack(PROJECT_ID, { trackId });
    assert.equal((await store.open(PROJECT_ID)).composition.tracks.some((track) => track.id === trackId), false);
    const undone = await store.undo(PROJECT_ID);
    assert.equal(undone.composition.tracks.some((track) => track.id === trackId), true);
    await store.redo(PROJECT_ID);
    const restarted = await new LocalProjectContentStore(projects, join(dir, '..')).open(PROJECT_ID);
    assert.equal(restarted.composition.tracks.some((track) => track.id === trackId), false);
    assert.equal(restarted.composition.tracks.some((track) => track.kind === 'VIDEO'), true);
    assert.equal(restarted.composition.tracks.some((track) => track.kind === 'AUDIO'), true);
  });

  it('refuses unsafe track removal and relocates clips before removal', async () => {
    const { store, videoId } = await seededAv();
    const videoTrack = (await store.open(PROJECT_ID)).composition.tracks.find((track) => track.clips.some((clip) => clip.id === videoId));
    assert.ok(videoTrack);
    await assert.rejects(() => store.removeTrack(PROJECT_ID, { trackId: videoTrack.id }), (error: unknown) => error instanceof LocalProjectError);
    const other = (await store.open(PROJECT_ID)).composition.tracks.find((track) => track.kind === 'VIDEO' && track.id !== videoTrack.id);
    assert.ok(other);
    const removed = await store.removeTrack(PROJECT_ID, { trackId: videoTrack.id, relocateToTrackId: other.id });
    assert.equal(removed.composition.tracks.some((track) => track.id === videoTrack.id), false);
    assert.equal(removed.composition.tracks.find((track) => track.id === other.id)?.clips[0]?.id, videoId);
    const restored = await store.undo(PROJECT_ID);
    assert.equal(restored.composition.tracks.find((track) => track.id === videoTrack.id)?.clips[0]?.id, videoId);
  });

  it('links compatible clips, moves them together, and restores links after undo and restart', async () => {
    const { dir, projects, store, videoId, audioId } = await seededAv();
    await assert.rejects(() => store.linkClips(PROJECT_ID, { clipIds: [videoId] }), (error: unknown) => error instanceof LocalProjectError);
    const linked = await store.linkClips(PROJECT_ID, { clipIds: [videoId, audioId] });
    assert.equal(linked.linkGroups.length, 1);
    const moved = await store.moveClip(PROJECT_ID, { clipId: videoId, start: { numerator: 1, denominator: 1 } });
    const video = moved.composition.tracks.flatMap((track) => track.clips).find((clip) => clip.id === videoId);
    const audio = moved.composition.tracks.flatMap((track) => track.clips).find((clip) => clip.id === audioId);
    assert.deepEqual(video?.start, { numerator: 1, denominator: 1 });
    assert.deepEqual(audio?.start, { numerator: 1, denominator: 1 });
    await store.trimClip(PROJECT_ID, { clipId: videoId, duration: { numerator: 2, denominator: 1 } });
    const trimmed = await store.open(PROJECT_ID);
    const audioDuration = trimmed.composition.tracks.flatMap((track) => track.clips).find((clip) => clip.id === audioId)?.duration;
    assert.equal(audioDuration!.numerator / audioDuration!.denominator, 2);
    await store.splitClip(PROJECT_ID, { clipId: videoId, at: { numerator: 2, denominator: 1 } });
    const split = await store.open(PROJECT_ID);
    assert.equal(split.composition.tracks.flatMap((track) => track.clips).length, 4);
    assert.equal(split.linkGroups.length, 2);
    await store.removeClip(PROJECT_ID, { clipId: videoId });
    const removed = await store.open(PROJECT_ID);
    assert.equal(removed.composition.tracks.flatMap((track) => track.clips).some((clip) => clip.id === audioId), false);
    await store.undo(PROJECT_ID);
    await store.unlinkClips(PROJECT_ID, { clipIds: [videoId, audioId] });
    assert.equal((await store.open(PROJECT_ID)).linkGroups.length, 1);
    await store.undo(PROJECT_ID);
    const restarted = await new LocalProjectContentStore(projects, join(dir, '..')).open(PROJECT_ID);
    assert.equal(restarted.linkGroups.length, 2);
    await store.checkpoint(PROJECT_ID);
    const afterCheckpoint = await new LocalProjectContentStore(projects, join(dir, '..')).open(PROJECT_ID);
    assert.equal(afterCheckpoint.linkGroups.length, 2);
  });

  it('recovers an interrupted linked edit from the staged journal', async () => {
    const { dir, store, videoId, audioId } = await seededAv();
    const before = await store.linkClips(PROJECT_ID, { clipIds: [videoId, audioId] });
    const next = await store.moveClip(PROJECT_ID, { clipId: videoId, start: { numerator: 1500, denominator: 1000 } });
    const journal = parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT_ID);
    const last = journal.operations.at(-1)!;
    await writeFile(
      join(dir, 'journal.json'),
      `${JSON.stringify({
        ...journal,
        operations: journal.operations.map((operation) => (operation.id === last.id ? { ...operation, status: 'staged' } : operation)),
        undoStack: journal.undoStack.filter((id) => id !== last.id),
      }, null, 2)}\n`,
      'utf8',
    );
    await writeFile(join(dir, 'content.json'), `${JSON.stringify(before, null, 2)}\n`, 'utf8');
    const recovered = await store.open(PROJECT_ID);
    assert.equal(recovered.revision, next.revision);
    assert.deepEqual(recovered.composition.tracks.flatMap((track) => track.clips).find((clip) => clip.id === audioId)?.start, {
      numerator: 1500,
      denominator: 1000,
    });
  });
});

describe('linked editing correctness', () => {
  const VIDEO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const AUDIO = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const BROLL = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const r = (numerator: number, denominator = 1) => ({ numerator, denominator });
  const clipsOf = (content: Awaited<ReturnType<LocalProjectContentStore['open']>>) => content.composition.tracks.flatMap((track) => track.clips);
  const clipById = (content: Awaited<ReturnType<LocalProjectContentStore['open']>>, clipId: string) => clipsOf(content).find((clip) => clip.id === clipId);

  function media(id: string, kind: 'VIDEO' | 'AUDIO', fileName: string): LocalContentAsset {
    return {
      id,
      kind,
      fileName,
      mimeType: kind === 'AUDIO' ? 'audio/wav' : 'video/mp4',
      sha256: id,
      durationSeconds: 4,
      width: kind === 'AUDIO' ? null : 640,
      height: kind === 'AUDIO' ? null : 360,
    };
  }

  async function journalState(dir: string, store: LocalProjectContentStore) {
    return {
      content: await readFile(join(dir, 'content.json'), 'utf8'),
      journal: await readFile(join(dir, 'journal.json'), 'utf8'),
      history: await store.history(PROJECT_ID),
      revision: (await store.open(PROJECT_ID)).revision,
    };
  }

  async function seededPair(options?: {
    video?: { start: ReturnType<typeof r>; duration: ReturnType<typeof r>; inPoint?: ReturnType<typeof r> };
    audio?: { start: ReturnType<typeof r>; duration: ReturnType<typeof r>; inPoint?: ReturnType<typeof r> };
  }) {
    const setupResult = await setup();
    await setupResult.store.recordImportedAssets(PROJECT_ID, [media(VIDEO, 'VIDEO', 'clip.mp4'), media(AUDIO, 'AUDIO', 'tone.wav')]);
    const video = await setupResult.store.addClip(PROJECT_ID, {
      assetId: VIDEO,
      trackKind: 'VIDEO',
      start: options?.video?.start ?? r(0),
      duration: options?.video?.duration ?? r(4),
      inPoint: options?.video?.inPoint ?? r(0),
    });
    const audio = await setupResult.store.addClip(PROJECT_ID, {
      assetId: AUDIO,
      trackKind: 'AUDIO',
      start: options?.audio?.start ?? r(0),
      duration: options?.audio?.duration ?? r(4),
      inPoint: options?.audio?.inPoint ?? r(0),
    });
    await setupResult.store.linkClips(PROJECT_ID, { clipIds: [video.clipId, audio.clipId] });
    return { ...setupResult, videoId: video.clipId, audioId: audio.clipId };
  }

  it('trims aligned clips, preserves source offsets, and restores exact undo and redo values', async () => {
    const { store, videoId, audioId } = await seededPair({
      video: { start: r(0), duration: r(3), inPoint: r(1) },
      audio: { start: r(0), duration: r(3), inPoint: r(0) },
    });
    const before = await store.open(PROJECT_ID);
    const trimmed = await store.trimClip(PROJECT_ID, { clipId: videoId, start: r(1, 2), duration: r(5, 2), inPoint: r(3, 2) });
    assert.equal(trimmed.revision, before.revision + 1);
    assert.deepEqual(clipById(trimmed, videoId)?.start, r(1, 2));
    assert.deepEqual(clipById(trimmed, audioId)?.start, r(1, 2));
    assert.deepEqual(clipById(trimmed, videoId)?.inPoint, r(3, 2));
    assert.deepEqual(clipById(trimmed, audioId)?.inPoint, r(1, 2));
    assert.deepEqual(clipById(trimmed, videoId)?.duration, r(5, 2));
    assert.deepEqual(clipById(trimmed, audioId)?.duration, r(5, 2));
    const undone = await store.undo(PROJECT_ID);
    assert.deepEqual(clipById(undone, videoId)?.inPoint, r(1));
    assert.deepEqual(clipById(undone, audioId)?.inPoint, r(0));
    assert.deepEqual(clipById(undone, videoId)?.duration, r(3));
    assert.deepEqual(clipById(undone, audioId)?.outPoint, clipById(before, audioId)?.outPoint);
    const redone = await store.redo(PROJECT_ID);
    assert.deepEqual(clipById(redone, audioId)?.inPoint, r(1, 2));
    assert.deepEqual(clipById(redone, audioId)?.duration, r(5, 2));
  });

  it('does not trim staggered partner media outside the primary edit range', async () => {
    const { store, videoId, audioId } = await seededPair({
      video: { start: r(0), duration: r(4) },
      audio: { start: r(1), duration: r(3) },
    });
    const trimmed = await store.trimClip(PROJECT_ID, { clipId: videoId, start: r(1), duration: r(3), inPoint: r(1) });
    assert.deepEqual(clipById(trimmed, videoId)?.start, r(1));
    assert.deepEqual(clipById(trimmed, videoId)?.duration, r(3));
    assert.deepEqual(clipById(trimmed, audioId)?.start, r(1));
    assert.deepEqual(clipById(trimmed, audioId)?.duration, r(3));
    assert.deepEqual(clipById(trimmed, audioId)?.inPoint, r(0));
    const undone = await store.undo(PROJECT_ID);
    assert.deepEqual(clipById(undone, videoId)?.start, r(0));
    assert.deepEqual(clipById(undone, audioId)?.start, r(1));
    const redone = await store.redo(PROJECT_ID);
    assert.deepEqual(clipById(redone, audioId)?.start, r(1));
    assert.deepEqual(clipById(redone, audioId)?.duration, r(3));
  });

  it('trims only the overlapping staggered tail and rejects invalid partner source bounds atomically', async () => {
    const staggered = await seededPair({
      video: { start: r(0), duration: r(4) },
      audio: { start: r(1), duration: r(3) },
    });
    const tail = await staggered.store.trimClip(PROJECT_ID, { clipId: staggered.videoId, duration: r(3) });
    assert.deepEqual(clipById(tail, staggered.videoId)?.duration, r(3));
    assert.deepEqual(clipById(tail, staggered.audioId)?.start, r(1));
    assert.deepEqual(clipById(tail, staggered.audioId)?.duration, r(2));

    const bounded = await seededPair({
      video: { start: r(0), duration: r(1), inPoint: r(0) },
      audio: { start: r(0), duration: r(1), inPoint: r(3) },
    });
    const before = await journalState(bounded.dir, bounded.store);
    await assert.rejects(
      () => bounded.store.trimClip(PROJECT_ID, { clipId: bounded.videoId, duration: r(2) }),
      (error: unknown) => error instanceof LocalProjectError,
    );
    const after = await journalState(bounded.dir, bounded.store);
    assert.equal(after.content, before.content);
    assert.equal(after.journal, before.journal);
    assert.equal(after.revision, before.revision);
    assert.equal(after.history.undoCount, before.history.undoCount);
    assert.equal(after.history.redoCount, before.history.redoCount);
  });

  it('leaves a shorter partner unchanged when the primary tail trim misses it, and rejects an interior partner cut', async () => {
    const shorter = await seededPair({
      video: { start: r(0), duration: r(2) },
      audio: { start: r(0), duration: r(1) },
    });
    const trimmed = await shorter.store.trimClip(PROJECT_ID, { clipId: shorter.videoId, duration: r(1) });
    assert.deepEqual(clipById(trimmed, shorter.videoId)?.duration, r(1));
    assert.deepEqual(clipById(trimmed, shorter.audioId)?.duration, r(1));
    assert.deepEqual(clipById(trimmed, shorter.audioId)?.start, r(0));

    const interior = await seededPair({
      video: { start: r(1), duration: r(3) },
      audio: { start: r(0), duration: r(4) },
    });
    const before = await journalState(interior.dir, interior.store);
    await assert.rejects(
      () => interior.store.trimClip(PROJECT_ID, { clipId: interior.videoId, start: r(2), duration: r(2), inPoint: r(1) }),
      (error: unknown) => error instanceof LocalProjectError,
    );
    const after = await journalState(interior.dir, interior.store);
    assert.equal(after.content, before.content);
    assert.equal(after.journal, before.journal);
    assert.equal(after.history.undoCount, before.history.undoCount);
    assert.equal(after.revision, before.revision);
  });

  it('splits identical and fully overlapping staggered ranges, and rejects partial or exterior playheads', async () => {
    const aligned = await seededPair();
    const split = await aligned.store.splitClip(PROJECT_ID, { clipId: aligned.videoId, at: r(2) });
    assert.equal(clipsOf(split).length, 4);
    assert.equal(split.linkGroups.length, 2);
    assert.equal(split.linkGroups.every((group) => group.clipIds.length === 2), true);

    const staggered = await seededPair({
      video: { start: r(0), duration: r(4) },
      audio: { start: r(1), duration: r(3) },
    });
    const staggeredSplit = await staggered.store.splitClip(PROJECT_ID, { clipId: staggered.videoId, at: r(2) });
    assert.equal(clipsOf(staggeredSplit).length, 4);
    assert.equal(staggeredSplit.linkGroups.length, 2);

    const partial = await seededPair({
      video: { start: r(0), duration: r(4) },
      audio: { start: r(2), duration: r(2) },
    });
    const beforePartial = await journalState(partial.dir, partial.store);
    await assert.rejects(
      () => partial.store.splitClip(PROJECT_ID, { clipId: partial.videoId, at: r(1) }),
      (error: unknown) => error instanceof LocalProjectError && /inside every linked clip/.test((error as LocalProjectError).message),
    );
    const afterPartial = await journalState(partial.dir, partial.store);
    assert.equal(afterPartial.content, beforePartial.content);
    assert.equal(afterPartial.journal, beforePartial.journal);
    assert.equal(afterPartial.revision, beforePartial.revision);

    const exterior = await seededPair({
      video: { start: r(0), duration: r(4) },
      audio: { start: r(0), duration: r(2) },
    });
    const beforeExterior = await journalState(exterior.dir, exterior.store);
    await assert.rejects(() => exterior.store.splitClip(PROJECT_ID, { clipId: exterior.videoId, at: r(3) }), (error: unknown) => error instanceof LocalProjectError);
    const afterExterior = await journalState(exterior.dir, exterior.store);
    assert.equal(afterExterior.content, beforeExterior.content);
    assert.equal(afterExterior.journal, beforeExterior.journal);
  });

  it('reuses persisted split clip and group ids after undo, redo, restart and checkpoint', async () => {
    const { dir, projects, store, videoId, audioId } = await seededPair();
    const split = await store.splitClip(PROJECT_ID, { clipId: videoId, at: r(2) });
    const clipIds = clipsOf(split).map((clip) => clip.id).sort();
    const groupIds = split.linkGroups.map((group) => ({ id: group.id, clipIds: [...group.clipIds].sort() }));
    const journal = parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT_ID);
    const splitOp = journal.operations.at(-1)!;
    assert.equal(typeof splitOp.payload.rightClipId, 'string');
    assert.equal(typeof splitOp.payload.rightGroupId, 'string');
    assert.equal(typeof (splitOp.payload.partnerRightClipIds as Record<string, string>)[audioId], 'string');

    await store.undo(PROJECT_ID);
    const redone = await store.redo(PROJECT_ID);
    assert.deepEqual(clipsOf(redone).map((clip) => clip.id).sort(), clipIds);
    assert.deepEqual(
      redone.linkGroups.map((group) => ({ id: group.id, clipIds: [...group.clipIds].sort() })),
      groupIds,
    );

    const restarted = await new LocalProjectContentStore(projects, join(dir, '..')).open(PROJECT_ID);
    assert.deepEqual(clipsOf(restarted).map((clip) => clip.id).sort(), clipIds);
    await store.checkpoint(PROJECT_ID);
    await store.undo(PROJECT_ID);
    const afterCheckpointRedo = await store.redo(PROJECT_ID);
    assert.deepEqual(clipsOf(afterCheckpointRedo).map((clip) => clip.id).sort(), clipIds);
    assert.deepEqual(
      afterCheckpointRedo.linkGroups.map((group) => ({ id: group.id, clipIds: [...group.clipIds].sort() })),
      groupIds,
    );
    const recovered = await new LocalProjectContentStore(projects, join(dir, '..')).open(PROJECT_ID);
    assert.deepEqual(clipsOf(recovered).map((clip) => clip.id).sort(), clipIds);
  });

  it('advances revision exactly once for edits, linked split, undo and redo, and keeps recovery consistent', async () => {
    const { dir, store, videoId, audioId } = await seededPair();
    const start = (await store.open(PROJECT_ID)).revision;
    const moved = await store.moveClip(PROJECT_ID, { clipId: videoId, start: r(1) });
    assert.equal(moved.revision, start + 1);
    const trimmed = await store.trimClip(PROJECT_ID, { clipId: videoId, duration: r(2) });
    assert.equal(trimmed.revision, start + 2);
    const split = await store.splitClip(PROJECT_ID, { clipId: videoId, at: r(2) });
    assert.equal(split.revision, start + 3);
    const journal = parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT_ID);
    assert.equal(journal.operations.at(-1)?.revision, split.revision);
    assert.equal(journal.operations.at(-1)?.baseRevision, trimmed.revision);
    const undone = await store.undo(PROJECT_ID);
    assert.equal(undone.revision, start + 4);
    const redone = await store.redo(PROJECT_ID);
    assert.equal(redone.revision, start + 5);
    await assert.rejects(() => store.splitClip(PROJECT_ID, { clipId: videoId, at: r(9) }), (error: unknown) => error instanceof LocalProjectError);
    assert.equal((await store.open(PROJECT_ID)).revision, start + 5);

    const last = parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT_ID).operations.at(-1)!;
    const before = await store.open(PROJECT_ID);
    await writeFile(
      join(dir, 'journal.json'),
      `${JSON.stringify({
        ...parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT_ID),
        operations: parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT_ID).operations.map((operation) =>
          operation.id === last.id ? { ...operation, status: 'staged' } : operation,
        ),
        undoStack: parseJournal(await readFile(join(dir, 'journal.json'), 'utf8'), PROJECT_ID).undoStack.filter((id) => id !== last.id),
      }, null, 2)}\n`,
      'utf8',
    );
    await writeFile(join(dir, 'content.json'), `${JSON.stringify({ ...before, revision: redone.revision - 1, composition: undone.composition, linkGroups: undone.linkGroups }, null, 2)}\n`, 'utf8');
    const recovered = await store.open(PROJECT_ID);
    assert.equal(recovered.revision, redone.revision);
    assert.equal(clipsOf(recovered).some((clip) => clip.id === audioId), true);
  });

  it('keeps three-member link groups intact across edits, unlink, restart and recovery', async () => {
    const setupResult = await setup();
    await setupResult.store.recordImportedAssets(PROJECT_ID, [
      media(VIDEO, 'VIDEO', 'clip.mp4'),
      media(AUDIO, 'AUDIO', 'tone.wav'),
      media(BROLL, 'VIDEO', 'broll.mp4'),
    ]);
    const video = await setupResult.store.addClip(PROJECT_ID, { assetId: VIDEO, trackKind: 'VIDEO', start: r(0), duration: r(4) });
    const audio = await setupResult.store.addClip(PROJECT_ID, { assetId: AUDIO, trackKind: 'AUDIO', start: r(0), duration: r(4) });
    const broll = await setupResult.store.addClip(PROJECT_ID, { assetId: BROLL, trackKind: 'VIDEO', trackRole: 'BROLL', start: r(0), duration: r(4) });
    const linked = await setupResult.store.linkClips(PROJECT_ID, { clipIds: [video.clipId, audio.clipId, broll.clipId] });
    assert.equal(linked.linkGroups[0]?.clipIds.length, 3);
    assert.equal(new Set(clipsOf(linked).map((clip) => clip.assetId)).size, 3);

    const moved = await setupResult.store.moveClip(PROJECT_ID, { clipId: video.clipId, start: r(1) });
    assert.equal(clipsOf(moved).every((clip) => clip.start.numerator === 1 && clip.start.denominator === 1), true);
    const trimmed = await setupResult.store.trimClip(PROJECT_ID, { clipId: video.clipId, duration: r(2) });
    assert.equal(clipsOf(trimmed).every((clip) => clip.duration.numerator === 2 && clip.duration.denominator === 1), true);
    const split = await setupResult.store.splitClip(PROJECT_ID, { clipId: video.clipId, at: r(2) });
    assert.equal(clipsOf(split).length, 6);
    assert.equal(split.linkGroups.length, 2);
    assert.equal(split.linkGroups.every((group) => group.clipIds.length === 3), true);
    const originalIds = [video.clipId, audio.clipId, broll.clipId];
    assert.equal(originalIds.every((id) => clipsOf(split).some((clip) => clip.id === id)), true);

    await setupResult.store.undo(PROJECT_ID);
    const unlinked = await setupResult.store.unlinkClips(PROJECT_ID, { clipIds: [video.clipId, audio.clipId, broll.clipId] });
    assert.equal(unlinked.linkGroups.length, 0);
    const restored = await setupResult.store.undo(PROJECT_ID);
    assert.equal(restored.linkGroups[0]?.clipIds.length, 3);
    const redoneUnlink = await setupResult.store.redo(PROJECT_ID);
    assert.equal(redoneUnlink.linkGroups.length, 0);
    await setupResult.store.undo(PROJECT_ID);

    const removed = await setupResult.store.removeClip(PROJECT_ID, { clipId: video.clipId });
    assert.equal(clipsOf(removed).length, 0);
    assert.equal(removed.linkGroups.length, 0);
    const removeUndone = await setupResult.store.undo(PROJECT_ID);
    assert.equal(removeUndone.linkGroups[0]?.clipIds.length, 3);

    const restarted = await new LocalProjectContentStore(setupResult.projects, join(setupResult.dir, '..')).open(PROJECT_ID);
    assert.equal(restarted.linkGroups[0]?.clipIds.length, 3);
    assert.equal(restarted.assets.length, 3);

    const before = await setupResult.store.open(PROJECT_ID);
    const next = await setupResult.store.moveClip(PROJECT_ID, { clipId: video.clipId, start: r(0) });
    const journal = parseJournal(await readFile(join(setupResult.dir, 'journal.json'), 'utf8'), PROJECT_ID);
    const last = journal.operations.at(-1)!;
    await writeFile(
      join(setupResult.dir, 'journal.json'),
      `${JSON.stringify({
        ...journal,
        operations: journal.operations.map((operation) => (operation.id === last.id ? { ...operation, status: 'staged' } : operation)),
        undoStack: journal.undoStack.filter((id) => id !== last.id),
      }, null, 2)}\n`,
      'utf8',
    );
    await writeFile(join(setupResult.dir, 'content.json'), `${JSON.stringify(before, null, 2)}\n`, 'utf8');
    const recovered = await setupResult.store.open(PROJECT_ID);
    assert.equal(recovered.revision, next.revision);
    assert.equal(recovered.linkGroups[0]?.clipIds.length, 3);
    assert.equal(clipsOf(recovered).every((clip) => clip.start.numerator === 0), true);
  });
});
