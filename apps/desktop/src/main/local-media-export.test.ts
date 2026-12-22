import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { promisify } from 'node:util';
import type { CompositionView } from '@acp/contracts';
import type { LocalRenderJobView } from '../shared/bridge';
import { LocalMediaStore } from './local-media';

async function waitForJob(store: LocalMediaStore, jobId: string, timeoutMs = 60_000): Promise<LocalRenderJobView> {
  const started = Date.now();
  for (;;) {
    const job = store.getRenderJob(jobId);
    if (!job) throw new Error('Render job disappeared');
    if (job.status !== 'RUNNING') return job;
    if (Date.now() - started > timeoutMs) throw new Error(`Timed out waiting for render job ${jobId}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

const execFileAsync = promisify(execFile);
const PROJECT_ID = '11111111-1111-4111-8111-111111111111';

async function makeClip(path: string, duration = 1): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `testsrc2=size=320x240:rate=30:duration=${duration}`,
    '-c:v',
    'libx264',
    path,
  ]);
}

function emptyComposition(): CompositionView {
  return {
    id: 'comp',
    name: 'Export',
    frameRate: { numerator: 30, denominator: 1 },
    width: 320,
    height: 240,
    tracks: [
      {
        id: 'v1',
        kind: 'VIDEO',
        role: 'PRIMARY_VIDEO',
        name: 'V1',
        sortIndex: 0,
        muted: false,
        locked: false,
        clips: [],
      },
    ],
  };
}

function compositionWithClip(assetId: string): CompositionView {
  const composition = emptyComposition();
  composition.tracks[0]!.clips = [
    {
      id: 'clip-1',
      trackId: 'v1',
      assetId,
      linkedClipId: null,
      sortIndex: 0,
      start: { numerator: 0, denominator: 1 },
      duration: { numerator: 1, denominator: 1 },
      inPoint: { numerator: 0, denominator: 1 },
      outPoint: null,
      label: null,
      effects: null,
    },
  ];
  return composition;
}

describe('local media export fail-closed', () => {
  it('fails closed for an empty composition without claiming success', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'acp-export-empty-'));
    const store = new LocalMediaStore(join(dir, 'bindings'), join(dir, 'cache'));
    await store.init();
    const job = await store.startCompositionRender(PROJECT_ID, 1, emptyComposition());
    assert.equal(job.status, 'FAILED');
    assert.match(job.error ?? '', /no clips/i);
    assert.equal(store.getRenderJob(job.id)?.status, 'FAILED');
    await assert.rejects(() => store.exportRender(job.id, null), /not ready/i);
  });

  it('refreshes bindings and fails closed when required media is missing mid-session', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'acp-export-missing-'));
    const store = new LocalMediaStore(join(dir, 'bindings'), join(dir, 'cache'));
    await store.init();
    const original = join(dir, 'clip.mp4');
    await makeClip(original);
    const [imported] = await store.importPaths(PROJECT_ID, [original]);
    assert.ok(imported);
    assert.equal(imported.bindingStatus, 'available');

    const moved = join(dir, 'moved-clip.mp4');
    await rename(original, moved);
    // Do not call list(); export must refresh itself.
    const job = await store.startCompositionRender(PROJECT_ID, 1, compositionWithClip(imported.id));
    assert.equal(job.status, 'FAILED');
    assert.match(job.error ?? '', /Media is offline/i);
    await assert.rejects(() => store.exportRender(job.id, null), /not ready/i);

    const listed = await store.list(PROJECT_ID);
    assert.equal(listed[0]?.id, imported.id);
    assert.equal(listed[0]?.bindingStatus, 'missing');
    assert.equal(listed[0]?.fileName, 'clip.mp4');
  });

  it('rejects export when the render job has not succeeded', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'acp-export-not-ready-'));
    const store = new LocalMediaStore(join(dir, 'bindings'), join(dir, 'cache'));
    await store.init();
    await assert.rejects(() => store.exportRender('missing-job', null), /not ready/i);
  });

  it('marks encode failure as FAILED and refuses export without writing a successful output', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'acp-export-encode-fail-'));
    const store = new LocalMediaStore(join(dir, 'bindings'), join(dir, 'cache'));
    await store.init();
    const clip = join(dir, 'clip.mp4');
    await makeClip(clip);
    const [imported] = await store.importPaths(PROJECT_ID, [clip]);
    assert.ok(imported);

    const composition = compositionWithClip(imported.id);
    composition.width = 0;
    composition.height = 0;
    const started = await store.startCompositionRender(PROJECT_ID, 1, composition);
    const job = await waitForJob(store, started.id);
    assert.equal(job.status, 'FAILED');
    assert.ok(job.error);
    assert.equal(job.previewUrl, null);
    await assert.rejects(() => store.exportRender(job.id, null), /not ready/i);
  });
});

