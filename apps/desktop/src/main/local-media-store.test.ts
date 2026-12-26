import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
  appendFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, describe, it } from 'node:test';
import { promisify } from 'node:util';
import type { CompositionView } from '@acp/contracts';
import { probeMedia } from '@acp/media-local';
import { exportFileName, LocalMediaStore } from './local-media';
import { toRational } from './local-media-director';
import { LocalProjectContentStore } from './local-project-content';
import { LocalProjectStore } from './local-projects';

const run = promisify(execFile);
const PROJECT = '11111111-1111-4111-8111-111111111111';
const CLOUD_PROJECT = '22222222-2222-4222-8222-222222222222';
let fixtures: string;
let talk: string;

class TestStore extends LocalMediaStore {
  warnings: string[] = [];
  protected override warn(message: string, detail: string): void {
    this.warnings.push(`${message}: ${detail}`);
  }
}

before(async () => {
  fixtures = await mkdtemp(join(tmpdir(), 'acp-store-fixtures-'));
  talk = join(fixtures, 'talk.mp4');
  // Sound from 0 to 2 s and 4 to 6 s, silence between.
  await run('ffmpeg', [
    ...['-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=6'],
    ...['-f', 'lavfi', '-i', "aevalsrc='0.5*sin(2*PI*440*t)*(lt(t,2)+gt(t,4))':d=6:s=48000"],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', talk],
  ]);
});

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'acp-store-'));
  const projects = new LocalProjectStore(join(dir, 'Projects'));
  await projects.init();
  await projects.createAt(PROJECT, 'My cut: draft?');
  const content = new LocalProjectContentStore(projects, join(dir, 'Projects'));
  const open = async (withContext = true) => {
    const store = new TestStore(join(dir, 'bindings'), join(dir, 'cache'));
    await store.init();
    if (withContext)
      store.setProjectContext({
        content: (id) => content.open(id),
        name: async (id) => (await projects.get(id)).name,
      });
    return store;
  };
  const store = await open();
  const manifest = join(dir, 'bindings', `${PROJECT}.json`);
  const importTalk = async () => {
    const [asset] = await store.importPaths(PROJECT, [talk]);
    await content.recordImportedAssets(PROJECT, [
      {
        id: asset!.id,
        kind: asset!.kind,
        fileName: asset!.fileName,
        mimeType: asset!.mimeType,
        sha256: asset!.sha256,
        durationSeconds: asset!.durationSeconds,
        width: asset!.width,
        height: asset!.height,
      },
    ]);
    return asset!;
  };
  return { dir, store, open, content, manifest, importTalk };
}

async function finished(store: LocalMediaStore, id: string) {
  for (let i = 0; i < 600; i++) {
    const job = store.getRenderJob(id)!;
    if (job.status !== 'RUNNING') return job;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('render did not finish');
}

describe('local media store', () => {
  it('does not hash or probe unchanged files again, and notices changed ones', async () => {
    const { dir, store, manifest } = await setup();
    const file = join(dir, 'tone.wav');
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=duration=1', file]);
    const [asset] = await store.importPaths(PROJECT, [file]);
    assert.equal('absolutePath' in asset! || 'mtimeMs' in asset! || 'hasAudio' in asset!, false);
    const saved = await stat(manifest);

    // Same size and time with other content: only a cache would still report the first hash.
    const times = await stat(file);
    const bytes = await readFile(file);
    bytes[bytes.length - 1]! ^= 0xff;
    await writeFile(file, bytes);
    await utimes(file, times.atime, times.mtime);
    const cached = (await stat(file)).mtimeMs === times.mtimeMs;
    if (cached) assert.equal((await store.list(PROJECT))[0]!.sha256, asset!.sha256);
    if (cached)
      assert.equal((await stat(manifest)).mtimeMs, saved.mtimeMs, 'an unchanged list is not rewritten');

    await appendFile(file, Buffer.alloc(200));
    const [changed] = await store.list(PROJECT);
    assert.equal(changed!.bindingStatus, 'available');
    assert.notEqual(changed!.sha256, asset!.sha256);
  });

  it('keeps the good files of an import and names the bad ones', async () => {
    const { dir, store } = await setup();
    const broken = join(dir, 'broken.mp4');
    await writeFile(broken, 'not a video');
    const imported = await store.importPaths(PROJECT, [broken, talk, join(dir, 'gone.mp4')]);
    assert.deepEqual(
      imported.map((asset) => asset.fileName),
      ['talk.mp4'],
    );
    assert.match(store.warnings[0]!, /2 files were not imported.*broken\.mp4.*gone\.mp4/s);
    await assert.rejects(store.importPaths(PROJECT, [broken]), /broken\.mp4/);
    assert.equal((await store.list(PROJECT)).length, 1);
  });

  it('gives concurrent first callers one list, so no import is lost', async () => {
    const { dir, store, open } = await setup();
    const tone = join(dir, 'tone.wav');
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=duration=1', tone]);
    await Promise.all([
      store.importPaths(PROJECT, [talk]),
      store.importPaths(PROJECT, [tone]),
      store.list(PROJECT),
    ]);
    assert.equal((await (await open()).list(PROJECT)).length, 2);
  });

  it('never replaces a damaged manifest with an empty list', async () => {
    const { store, open, manifest, importTalk, dir } = await setup();
    const asset = await importTalk();
    await store.list(PROJECT);
    await writeFile(manifest, '[{"id": "trunc');

    const blind = await open(false);
    await assert.rejects(blind.list(PROJECT), /damaged/);
    await assert.rejects(blind.importPaths(PROJECT, [talk]), /damaged/);
    assert.equal(await readFile(manifest, 'utf8'), '[{"id": "trunc');

    const rebuilt = await open();
    const [lost] = await rebuilt.list(PROJECT);
    assert.equal(lost!.id, asset.id);
    assert.equal(lost!.bindingStatus, 'missing');
    assert.equal(rebuilt.warnings.length, 1);
    assert.ok((await readdir(join(dir, 'bindings'))).some((name) => name.includes('.corrupt-')));
    assert.equal((await rebuilt.relinkLocalProjectFromPath(PROJECT, asset.id, talk)).status, 'relinked');
  });

  it('serves only its own frame files', async () => {
    const { store } = await setup();
    assert.equal(store.getFramePath(PROJECT, '..\\..\\secret.jpg'), undefined);
    assert.equal(store.getFramePath('..', 'frame-0001.jpg'), undefined);
    assert.ok(store.getFramePath(PROJECT, 'frame-0001.jpg'));
  });

  it('indexes with frames over the whole source and forgets them when the content changes', async () => {
    const { dir, store, importTalk } = await setup();
    const asset = await importTalk();
    const [view, same] = await Promise.all([
      store.indexAsset(PROJECT, asset.id),
      store.indexAsset(PROJECT, asset.id),
    ]);
    assert.equal(view.indexedAt, same.indexedAt, 'one run serves both callers');
    assert.equal(view.portableIndex.frames.length, 6);
    assert.match(view.portableIndex.frames[5]!.frameKey, new RegExp(`^frame/${asset.id}/frame-0006\\.jpg$`));
    assert.equal((await store.list(PROJECT))[0]!.indexStatus, 'ready');

    const other = join(dir, 'other.mp4');
    await run('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=red:size=320x240:rate=30:duration=1',
      '-c:v',
      'libx264',
      other,
    ]);
    await store.relinkLocalProjectFromPath(PROJECT, asset.id, other, true);
    assert.equal(await store.getIndexView(asset.id), null);
    assert.equal((await store.list(PROJECT))[0]!.indexStatus, 'idle');
  });

  it('returns cached waveforms, and null for silent sources', async () => {
    const { dir, store, importTalk } = await setup();
    const asset = await importTalk();
    const wave = (await store.getWaveform(PROJECT, asset.id))!;
    const at = (seconds: number) =>
      wave.peaks[Math.floor((seconds / wave.durationSeconds) * wave.peaks.length)]!;
    assert.ok(at(1) > 0.4 && at(3) < 0.02 && at(5) > 0.4);
    const file = join(dir, 'cache', 'waveforms', `${asset.sha256}.json`);
    await writeFile(file, JSON.stringify({ durationSeconds: 6, peaks: [0.25] }));
    assert.deepEqual((await store.getWaveform(PROJECT, asset.id))!.peaks, [0.25]);

    const mute = join(dir, 'mute.mp4');
    await run('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=160x120:rate=30:duration=1',
      '-c:v',
      'libx264',
      mute,
    ]);
    const [silent] = await store.importPaths(PROJECT, [mute]);
    assert.equal(await store.getWaveform(PROJECT, silent!.id), null);
  });

  it('proposes edits for the real timeline that apply in one batch', async () => {
    const { store, content, importTalk } = await setup();
    const asset = await importTalk();
    const { clipId } = await content.addClip(PROJECT, {
      assetId: asset.id,
      start: { numerator: 0, denominator: 1 },
    });
    const before = await content.open(PROJECT);
    const proposal = await store.runEditAgent(PROJECT, 'remove the silence', {
      playheadSeconds: 0,
      selectedClipId: clipId,
    });
    assert.equal(proposal.isMock, true);
    assert.deepEqual(new Set(proposal.actions.map((action) => action.type)), new Set(['RippleDeleteRange']));
    assert.equal((await content.open(PROJECT)).revision, before.revision, 'proposing changes nothing');
    const after = await content.applyBatch(PROJECT, {
      baseRevision: before.revision,
      actions: proposal.actions,
    });
    const clips = after.composition.tracks.flatMap((track) => track.clips);
    const total = clips.reduce((sum, clip) => sum + clip.duration.numerator / clip.duration.denominator, 0);
    assert.equal(clips.length, 2);
    assert.ok(total > 3.8 && total < 4.6, `kept ${total} s`);

    await assert.rejects(
      store.runEditAgent(PROJECT, 'make it feel like a dream'),
      (error: Error) => error.message.length > 20,
    );
  });

  it('still builds a cut from media for projects without a local timeline', async () => {
    const { store } = await setup();
    await store.importPaths(CLOUD_PROJECT, [talk]);
    const proposal = await store.runEditAgent(CLOUD_PROJECT, 'drop the silence');
    assert.ok(
      proposal.actions.length >= 2 && proposal.actions.every((action) => action.type === 'InsertClipSegment'),
    );
  });

  it('cancels an edit request, and reports the director without key material', async () => {
    const { store, importTalk } = await setup();
    await importTalk();
    const pending = store.runEditAgent(PROJECT, 'remove the silence');
    store.cancelEditAgent(PROJECT);
    await assert.rejects(pending, /^Error: Edit request cancelled$/);
    const status = store.directorStatus();
    assert.equal(status.mode, 'mock');
    assert.deepEqual(Object.keys(status).sort(), [
      'credentialsConfigured',
      'fallbackToMock',
      'mode',
      'modelKey',
    ]);
  });

  it('exports with sound, reuses an identical render, and refuses to overwrite source media', async () => {
    const { dir, store, content, importTalk } = await setup();
    const asset = await importTalk();
    await content.addClip(PROJECT, { assetId: asset.id });
    const { revision, composition } = await content.open(PROJECT);
    const small: CompositionView = { ...composition, width: 320, height: 240 };
    const started = await store.startCompositionRender(PROJECT, revision, small);
    assert.equal(started.status, 'RUNNING');
    assert.equal(store.getPreviewPath(started.id), null, 'unfinished output is not served');
    const job = await finished(store, started.id);
    assert.equal(job.error, null);
    const output = store.getPreviewPath(job.id)!;
    const probe = await probeMedia(output);
    assert.equal(probe.hasAudio, true);
    assert.ok(Math.abs(probe.durationSeconds! - 6) < 0.05);

    const written = (await stat(output)).mtimeMs;
    const again = await finished(store, (await store.startCompositionRender(PROJECT, revision, small)).id);
    assert.equal(again.status, 'SUCCEEDED');
    assert.equal((await stat(store.getPreviewPath(again.id)!)).mtimeMs, written);

    await assert.rejects(store.copyExport(output, talk), /media used by a project/);
    await store.copyExport(output, join(dir, 'out.mp4'));
    assert.equal((await stat(join(dir, 'out.mp4'))).size, (await stat(output)).size);
  });

  it('stops running work on shutdown', async () => {
    const { store, content, importTalk } = await setup();
    const asset = await importTalk();
    await content.addClip(PROJECT, { assetId: asset.id });
    const { revision, composition } = await content.open(PROJECT);
    const { id } = await store.startCompositionRender(PROJECT, revision, composition);
    const index = store.indexAsset(PROJECT, asset.id);
    store.shutdown();
    await assert.rejects(index);
    assert.equal((await finished(store, id)).status, 'CANCELLED');
    assert.equal(store.getPreviewPath(id), null);
  });

  it('clears interrupted render folders at startup and keeps finished output', async () => {
    const { dir, open } = await setup();
    const render = join(dir, 'cache', 'renders', 'abc');
    const work = join(render, '.render-1');
    await mkdir(work, { recursive: true });
    await writeFile(join(work, 'output.mp4'), 'partial');
    await writeFile(join(render, 'composition.mp4'), 'finished');
    await open();
    assert.deepEqual(await readdir(render), ['composition.mp4']);
  });

  it('comes back when a missing file returns, without a relink', async () => {
    const { dir, store } = await setup();
    const file = join(dir, 'tone.wav');
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=duration=1', file]);
    await store.importPaths(PROJECT, [file]);
    await rename(file, `${file}.away`);
    assert.equal((await store.list(PROJECT))[0]!.bindingStatus, 'missing');
    await rename(`${file}.away`, file);
    assert.equal((await store.list(PROJECT))[0]!.bindingStatus, 'available');
  });
});

describe('export names and times', () => {
  it('turns project names into safe file names', () => {
    assert.equal(exportFileName('My cut: draft?'), 'My cut draft.mp4');
    assert.equal(exportFileName('CON'), 'composition.mp4');
    assert.equal(exportFileName(' ../.. '), 'composition.mp4');
    assert.equal(exportFileName('Été 2026.'), 'Été 2026.mp4');
  });

  it('keeps times on the frame grid', () => {
    const ntsc = { numerator: 30_000, denominator: 1001 };
    assert.deepEqual(toRational((1001 * 7) / 30_000, ntsc), { numerator: 7007, denominator: 30_000 });
    assert.deepEqual(toRational(1 / 3, { numerator: 30, denominator: 1 }), {
      numerator: 10,
      denominator: 30,
    });
    assert.deepEqual(toRational(1.234, { numerator: 30, denominator: 1 }), {
      numerator: 1234,
      denominator: 1000,
    });
  });
});
