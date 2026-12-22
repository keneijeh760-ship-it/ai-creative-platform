import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  LocalProjectError,
  LocalProjectStore,
  assertLocalProjectId,
  assertLocalProjectName,
  parseLocalProjectManifest,
  type LocalProjectFs,
} from './local-projects';

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';

async function tempStore(createId?: () => string): Promise<{ root: string; store: LocalProjectStore }> {
  const root = await mkdtemp(join(tmpdir(), 'acp-local-projects-'));
  const store = new LocalProjectStore(join(root, 'Projects'), undefined, createId);
  await store.init();
  return { root: join(root, 'Projects'), store };
}

describe('local project store', () => {
  it('creates a versioned manifest and lists it', async () => {
    const { store } = await tempStore(() => ID_A);
    const created = await store.create('Launch cut');
    assert.equal(created.schemaVersion, 1);
    assert.equal(created.projectId, ID_A);
    assert.equal(created.name, 'Launch cut');
    const listed = await store.list();
    assert.equal(listed.projects.length, 1);
    assert.equal(listed.projects[0]?.projectId, ID_A);
    assert.deepEqual(listed.issues, []);
  });

  it('reopens a project after a new store instance reads the same directory', async () => {
    const { root, store } = await tempStore(() => ID_A);
    await store.create('Restart project');
    const reopened = new LocalProjectStore(root);
    const project = await reopened.get(ID_A);
    assert.equal(project.name, 'Restart project');
  });

  it('rejects corrupt manifests without deleting them', async () => {
    const { root, store } = await tempStore();
    const dir = join(root, ID_A);
    await mkdir(dir);
    const manifestPath = join(dir, 'project.json');
    await writeFile(manifestPath, '{not-json', 'utf8');
    const listed = await store.list();
    assert.equal(listed.projects.length, 0);
    assert.equal(listed.issues[0]?.reason, 'corrupt');
    assert.equal(await readFile(manifestPath, 'utf8'), '{not-json');
    await assert.rejects(() => store.get(ID_A), (error: unknown) => error instanceof LocalProjectError && error.code === 'CORRUPT');
  });

  it('rejects unsupported schema versions without repairing them', async () => {
    const { root, store } = await tempStore();
    const dir = join(root, ID_B);
    await mkdir(dir);
    const manifestPath = join(dir, 'project.json');
    const raw = `${JSON.stringify({ schemaVersion: 2, projectId: ID_B, name: 'Future', createdAt: '2026-12-21T00:00:00.000Z', updatedAt: '2026-12-21T00:00:00.000Z' }, null, 2)}\n`;
    await writeFile(manifestPath, raw, 'utf8');
    const listed = await store.list();
    assert.equal(listed.issues[0]?.reason, 'unsupported');
    assert.equal(await readFile(manifestPath, 'utf8'), raw);
    await assert.rejects(() => store.get(ID_B), (error: unknown) => error instanceof LocalProjectError && error.code === 'UNSUPPORTED');
  });

  it('does not list incomplete project directories as valid projects', async () => {
    const { root, store } = await tempStore();
    await mkdir(join(root, ID_A));
    const listed = await store.list();
    assert.equal(listed.projects.length, 0);
    assert.equal(listed.issues[0]?.reason, 'incomplete');
  });

  it('rejects a duplicate UUID and leaves the existing project unchanged', async () => {
    const { store } = await tempStore();
    const first = await store.createAt(ID_A, 'Original');
    await assert.rejects(() => store.createAt(ID_A, 'Replacement'), (error: unknown) => error instanceof LocalProjectError && error.code === 'DUPLICATE');
    const again = await store.get(ID_A);
    assert.equal(again.name, first.name);
    assert.equal(again.createdAt, first.createdAt);
  });

  it('renames a project and preserves its identity', async () => {
    const { store } = await tempStore(() => ID_A);
    const created = await store.create('Original name');
    const renamed = await store.updateName(ID_A, 'Renamed cut');
    assert.equal(renamed.projectId, created.projectId);
    assert.equal(renamed.name, 'Renamed cut');
    assert.equal(renamed.createdAt, created.createdAt);
    assert.notEqual(renamed.updatedAt, created.updatedAt);
    const listed = await store.list();
    assert.equal(listed.projects[0]?.name, 'Renamed cut');
  });

  it('preserves the previous valid manifest when an update write fails', async () => {
    const root = await mkdtemp(join(tmpdir(), 'acp-local-projects-'));
    const projects = join(root, 'Projects');
    const real = new LocalProjectStore(projects);
    await real.init();
    const created = await real.createAt(ID_A, 'Stable name');
    const manifestPath = join(projects, ID_A, 'project.json');
    const before = await readFile(manifestPath, 'utf8');

    const failingFs: LocalProjectFs = {
      mkdir: async () => undefined,
      readdir: async () => [],
      readFile: (path, encoding) => readFile(path, encoding),
      writeFile: async (path, data, encoding) => {
        if (path.endsWith('.tmp')) throw new Error('disk full');
        await writeFile(path, data, encoding);
      },
      rename: async () => undefined,
      rm: async () => undefined,
      stat: async (path) => {
        const { stat } = await import('node:fs/promises');
        return stat(path);
      },
    };
    const store = new LocalProjectStore(projects, failingFs);
    await assert.rejects(() => store.updateName(ID_A, 'Changed name'), (error: unknown) => error instanceof LocalProjectError && error.code === 'WRITE_FAILED');
    assert.equal(await readFile(manifestPath, 'utf8'), before);
    assert.equal((await real.get(ID_A)).name, created.name);
  });

  it('validates IPC-facing ids and names', () => {
    assert.equal(assertLocalProjectId(ID_A), ID_A);
    assert.throws(() => assertLocalProjectId('../escape'), (error: unknown) => error instanceof LocalProjectError && error.code === 'INVALID_INPUT');
    assert.throws(() => assertLocalProjectId('not-a-uuid'), (error: unknown) => error instanceof LocalProjectError);
    assert.equal(assertLocalProjectName('  Cut  '), 'Cut');
    assert.throws(() => assertLocalProjectName('   '), (error: unknown) => error instanceof LocalProjectError);
    assert.throws(() => assertLocalProjectName(12), (error: unknown) => error instanceof LocalProjectError);
  });

  it('rejects a manifest whose project id does not match its directory', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      projectId: ID_B,
      name: 'Mismatch',
      createdAt: '2026-12-21T00:00:00.000Z',
      updatedAt: '2026-12-21T00:00:00.000Z',
    });
    assert.throws(() => parseLocalProjectManifest(raw, ID_A), (error: unknown) => error instanceof LocalProjectError && error.code === 'CORRUPT');
  });
});
