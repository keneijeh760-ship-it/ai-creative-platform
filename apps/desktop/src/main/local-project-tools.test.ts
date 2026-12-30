import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';
import { type LocalContentAsset, type LocalProjectContent, LocalProjectContentStore } from './local-project-content';
import { copyName, copyProject } from './local-project-copy';
import { LocalProjectStore } from './local-projects';
import { MAX_VERSIONS } from './local-versions';

const picture = (id: string, kind: 'VIDEO' | 'IMAGE' = 'VIDEO', width = 1920, height = 1080): LocalContentAsset => ({
  id,
  kind,
  fileName: `${id}.mp4`,
  mimeType: 'video/mp4',
  sha256: id,
  durationSeconds: kind === 'IMAGE' ? null : 10,
  width,
  height,
});
const clips = (content: LocalProjectContent) => content.composition.tracks.flatMap((track) => track.clips);
const text = (value: string) => ({ id: randomUUID(), startSeconds: 0, durationSeconds: 2, text: value, style: {} });

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'acp-tools-'));
  const projects = new LocalProjectStore(root);
  const contents = new LocalProjectContentStore(projects, root);
  const { projectId } = await projects.create('Trip');
  const [film, clean] = [randomUUID(), randomUUID()];
  await contents.recordImportedAssets(projectId, [picture(film), picture(clean)]);
  const { clipId } = await contents.addClip(projectId, { assetId: film });
  await contents.setClipEffects(projectId, { clipId, effects: { audio: { cleanAssetId: clean }, fadeInSeconds: 0.5 } });
  const change = async (id: string, part: object) => contents.setVisuals(id, { baseRevision: (await contents.open(id)).revision, ...part });
  await change(projectId, { titles: [text('Before')] });
  const reopen = () => new LocalProjectContentStore(new LocalProjectStore(root), root);
  return { root, projects, contents, projectId, film, clean, clipId, change, reopen };
}

describe('copying a project', () => {
  it('gives sensible names', () => {
    assert.equal(copyName('Trip', ['Trip']), 'Trip copy');
    assert.equal(copyName('Trip', ['Trip', 'trip COPY']), 'Trip copy 2');
    assert.equal(copyName('Trip copy 2', ['Trip', 'Trip copy', 'Trip copy 2']), 'Trip copy 3');
    assert.equal(copyName('x'.repeat(120), []).length, 120);
  });

  it('keeps everything on the timeline, with media and a history of its own', async () => {
    const { projects, contents, projectId, film, clean, clipId, change, reopen } = await setup();
    const before = await contents.open(projectId);
    let given: [string, string, ReadonlyMap<string, string>] | undefined;
    const copy = await copyProject(projectId, { projects, contents, createId: randomUUID, media: { copyProject: async (...args) => void (given = args) } });
    assert.equal(copy.name, 'Trip copy');
    assert.deepEqual(given!.slice(0, 2), [projectId, copy.projectId]);
    const made = await reopen().open(copy.projectId);
    const ids = given![2];
    assert.deepEqual(made.assets.map((asset) => asset.id), [ids.get(film), ids.get(clean)]);
    assert.notEqual(ids.get(film), film);
    assert.equal(clips(made)[0]!.assetId, ids.get(film));
    assert.deepEqual(clips(made)[0]!.effects, { audio: { cleanAssetId: ids.get(clean) }, fadeInSeconds: 0.5 });
    assert.equal(made.composition.titles![0]!.text, 'Before');
    assert.equal((await contents.history(copy.projectId)).canUndo, false);

    await contents.applyBatch(copy.projectId, { baseRevision: made.revision, actions: [{ type: 'RemoveClip', clipId }] });
    await change(copy.projectId, { titles: [] });
    assert.deepEqual(await contents.open(projectId), before, 'the original does not change');
    await contents.undo(copy.projectId);
    const back = await contents.undo(copy.projectId);
    assert.deepEqual([back.composition.tracks, back.composition.titles], [made.composition.tracks, made.composition.titles]);
  });

  it('leaves nothing behind when the media cannot be copied', async () => {
    const { projects, contents, projectId } = await setup();
    const media = { copyProject: () => Promise.reject(new Error('full')) };
    await assert.rejects(copyProject(projectId, { projects, contents, createId: randomUUID, media }), /full/);
    assert.deepEqual((await projects.list()).projects.map((project) => project.name), ['Trip']);
  });
});

describe('saved versions', () => {
  it('come back after a restart as one step that undo takes off, with everything that was there', async () => {
    const { contents, projectId, clipId, change, reopen } = await setup();
    await contents.setFrame(projectId, { baseRevision: (await contents.open(projectId)).revision, shape: '9:16', size: 1440, frameRate: 24 });
    const saved = await contents.open(projectId);
    const [version] = await contents.saveVersion(projectId, '  First cut ');
    assert.equal(version!.name, 'First cut');
    await contents.applyBatch(projectId, { baseRevision: saved.revision, actions: [{ type: 'RemoveClip', clipId }] });
    await change(projectId, { titles: [text('After')], markers: [{ id: randomUUID(), atSeconds: 1 }] });
    const later = randomUUID();
    await contents.recordImportedAssets(projectId, [picture(later)]);
    await contents.setFrame(projectId, { baseRevision: (await contents.open(projectId)).revision, shape: '1:1', size: 1080, frameRate: 60 });
    const now = await contents.open(projectId);

    const store = reopen();
    assert.deepEqual(await store.versions(projectId), [version]);
    const back = await store.restoreVersion(projectId, version!.id);
    assert.deepEqual(back.composition, saved.composition);
    assert.ok(back.assets.some((asset) => asset.id === later), 'media that came later stays');
    assert.deepEqual((await reopen().undo(projectId)).composition, now.composition);
    assert.deepEqual((await reopen().redo(projectId)).composition, saved.composition);
    assert.deepEqual(await reopen().removeVersion(projectId, version!.id), []);
    await assert.rejects(contents.restoreVersion(projectId, version!.id), /no longer there/);
  });

  it('refuses names and numbers out of range, and never touches a damaged file', async () => {
    const { root, contents, projectId } = await setup();
    for (const name of ['', '   ', 'x'.repeat(61), 7]) await assert.rejects(contents.saveVersion(projectId, name), /name/);
    for (let i = 0; i < MAX_VERSIONS; i++) await contents.saveVersion(projectId, `v${i}`);
    await assert.rejects(contents.saveVersion(projectId, 'one more'), /Delete one first/);
    const file = join(root, projectId, 'versions.json');
    await writeFile(file, '{"schemaVersion":1');
    await assert.rejects(contents.saveVersion(projectId, 'again'), /left unchanged/);
    assert.equal(await readFile(file, 'utf8'), '{"schemaVersion":1');
    assert.equal(clips(await contents.open(projectId)).length, 1, 'the project still opens');
  });
});

describe('size and frame rate', () => {
  it('change without moving anything on the timeline, as one step', async () => {
    const { contents, projectId, reopen } = await setup();
    const before = await contents.open(projectId);
    const set = async (part: object) => contents.setFrame(projectId, { baseRevision: (await contents.open(projectId)).revision, ...part });
    for (const [size, width, height] of [[2160, 3840, 2160], [1440, 2560, 1440], [1080, 1920, 1080]] as const) {
      for (const frameRate of [24, 25, 50, 60, 30] as const) {
        const { composition } = await set({ size, frameRate });
        assert.deepEqual([composition.width, composition.height, composition.frameRate], [width, height, { numerator: frameRate, denominator: 1 }]);
        assert.deepEqual([composition.tracks, composition.titles], [before.composition.tracks, before.composition.titles]);
      }
    }
    await set({ size: 2160 });
    await set({ frameRate: 24 });
    const first = (await reopen().undo(projectId)).composition;
    assert.deepEqual([first.width, first.frameRate.numerator], [3840, 30]);
    assert.deepEqual((await reopen().undo(projectId)).composition, before.composition);
    const tall = await set({ size: 2160, shape: '9:16' });
    assert.deepEqual([tall.composition.width, tall.composition.height], [2160, 3840]);
    const square = await set({ shape: '1:1' });
    assert.deepEqual([square.composition.width, square.composition.height], [2160, 2160], 'another shape keeps the size');
    for (const part of [{ size: 720 }, { frameRate: 29.97 }, { frameRate: '30' }]) await assert.rejects(set(part), /Choose/);
  });

  it('is what a new project starts with', async () => {
    const { projects, contents } = await setup();
    const { projectId } = await projects.create('New');
    const { composition } = await contents.startWithFormat(projectId, { shape: '9:16', size: 2160, frameRate: 60 });
    assert.deepEqual([composition.width, composition.height, composition.frameRate.numerator], [2160, 3840, 60]);
    assert.equal((await contents.history(projectId)).canUndo, false);
    await assert.rejects(contents.startWithFormat((await projects.create('Bad')).projectId, { size: 1 }), /Choose 1080p/);
  });
});

describe('the logo', () => {
  it('goes over the whole video on its own track, and another corner replaces it', async () => {
    const { contents, projectId } = await setup();
    const logo = randomUUID();
    await contents.recordImportedAssets(projectId, [picture(logo, 'IMAGE', 400, 100)]);
    const before = await contents.open(projectId);
    const top = (content: LocalProjectContent) => [...content.composition.tracks].sort((a, b) => a.sortIndex - b.sortIndex).at(-1)!;
    const placed = await contents.placeLogo(projectId, logo, 'top-right');
    const [clip] = top(placed).clips;
    assert.deepEqual([clip!.assetId, clip!.start.numerator, clip!.duration.numerator / clip!.duration.denominator], [logo, 0, 10]);
    const { x, y, scale } = clip!.effects!.layout!;
    // The logo is 400 by 100, and fills the width of the frame at 1.
    const [width, height] = [1920 * scale, 480 * scale];
    assert.ok(Math.abs(1920 * (1 - x) - width / 2 - 1080 * 0.04) < 0.01);
    assert.ok(Math.abs(1080 * y - height / 2 - 1080 * 0.04) < 0.01);
    const moved = await contents.placeLogo(projectId, logo, 'bottom-left');
    assert.equal(moved.composition.tracks.length, placed.composition.tracks.length);
    assert.equal(clips(moved).filter((item) => item.assetId === logo).length, 1);
    await contents.undo(projectId);
    assert.deepEqual((await contents.undo(projectId)).composition, before.composition);
    await assert.rejects(contents.placeLogo(projectId, logo, 'middle'), /corner/);
  });
});

it('writes nothing new for a project without versions', async () => {
  const { root, projectId } = await setup();
  assert.ok(!(await readdir(join(root, projectId))).includes('versions.json'));
});
