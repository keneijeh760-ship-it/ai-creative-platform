import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it, afterEach } from 'vitest';
import { migrateJSONToSQLite, verifyMigration, loadJSONProject, type JSONProjectData } from '../src/migrate';
import { openProjectDB, closeProjectDB } from '../src/db';

const roots: string[] = [];

async function makeFixtureProject(overrides: Partial<JSONProjectData> = {}): Promise<string> {
  const root = await fs.mkdtemp(join(tmpdir(), 'acp-m6-json-'));
  roots.push(root);

  const manifest = {
    schemaVersion: 1,
    projectId: 'proj-test-1234',
    name: 'Test Project',
    description: null,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    archived: false,
    thumbnailAssetId: null,
    ...overrides.manifest,
  };

  const content = {
    schemaVersion: 1,
    projectId: manifest.projectId,
    revision: 3,
    composition: {
      id: 'comp-1',
      name: 'Main',
      frameRate: { numerator: 30, denominator: 1 },
      width: 1920,
      height: 1080,
      tracks: [
        {
          id: 'track-v1',
          kind: 'VIDEO',
          role: 'PRIMARY_VIDEO',
          name: 'V1',
          sortIndex: 0,
          muted: false,
          locked: false,
          clips: [
            {
              id: 'clip-1',
              trackId: 'track-v1',
              assetId: 'asset-1',
              linkedClipId: null,
              sortIndex: 0,
              start: { numerator: 0, denominator: 1 },
              duration: { numerator: 150, denominator: 1 },
              inPoint: { numerator: 0, denominator: 1 },
              outPoint: { numerator: 150, denominator: 1 },
              label: 'Opening clip',
              effects: null,
            },
          ],
        },
        {
          id: 'track-a1',
          kind: 'AUDIO',
          role: 'PRIMARY_AUDIO',
          name: 'A1',
          sortIndex: 1,
          muted: false,
          locked: false,
          clips: [],
        },
        ...(overrides.content?.composition?.tracks ?? []),
      ],
      ...overrides.content?.composition,
    },
    assets: [
      {
        id: 'asset-1',
        kind: 'VIDEO',
        fileName: 'master.mp4',
        mimeType: 'video/mp4',
        sha256: 'a'.repeat(64),
        durationSeconds: 5,
        width: 1920,
        height: 1080,
      },
      ...(overrides.content?.assets ?? []),
    ],
    linkGroups: [
      {
        id: 'link-1',
        clipIds: ['clip-1'],
      },
      ...(overrides.content?.linkGroups ?? []),
    ],
    ...overrides.content,
  };

  const journal = [
    {
      id: 'op-1',
      commandType: 'AddClip',
      commandVersion: 1,
      idempotencyKey: 'idem-1',
      expectedRevision: 0,
      status: 'SUCCEEDED',
      payload: { assetId: 'asset-1', trackKind: 'VIDEO' },
      inversePayload: { type: 'RemoveClip', clipId: 'clip-1' },
      createdAt: '2026-12-01T00:01:00Z',
      completedAt: '2026-12-01T00:01:05Z',
    },
    ...(overrides.journal ?? []),
  ];

  const checkpoints = [
    {
      id: 'cp-1',
      projectId: manifest.projectId,
      revision: 1,
      snapshot: { revision: 1 },
      createdAt: '2026-12-01T00:02:00Z',
    },
    ...(overrides.checkpoints ?? []),
  ];

  const mediaBindings = [
    {
      id: 'bind-1',
      projectId: manifest.projectId,
      assetId: 'asset-1',
      absolutePath: 'C:\\Users\\Test\\Videos\\master.mp4',
      isHostPrivate: true,
      createdAt: '2026-12-01T00:03:00Z',
    },
    ...(overrides.mediaBindings ?? []),
  ];

  await fs.writeFile(join(root, 'project.json'), JSON.stringify(manifest, null, 2));
  await fs.writeFile(join(root, 'content.json'), JSON.stringify(content, null, 2));
  await fs.writeFile(join(root, 'journal.json'), JSON.stringify(journal, null, 2));
  await fs.writeFile(join(root, 'checkpoint.json'), JSON.stringify({ checkpoints }, null, 2));
  await fs.writeFile(join(root, 'media_bindings.json'), JSON.stringify(mediaBindings, null, 2));

  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

describe('M6 SQLite Local Authority prototype', () => {
  it('migrates JSON project to SQLite with all tables and records', async () => {
    const root = await makeFixtureProject();
    const dbPath = join(tmpdir(), `acp-m6-db-${randomUUID()}.sqlite`);

    try {
      const result = await migrateJSONToSQLite(root, dbPath);

      expect(result.projectId).toBe('proj-test-1234');
      expect(result.schemaVersion).toBe(1);
      expect(result.tablesMigrated).toContain('projects');
      expect(result.tablesMigrated).toContain('compositions');
      expect(result.tablesMigrated).toContain('tracks');
      expect(result.tablesMigrated).toContain('clips');
      expect(result.tablesMigrated).toContain('assets');
      expect(result.tablesMigrated).toContain('journal');
      expect(result.tablesMigrated).toContain('link_groups');
      expect(result.tablesMigrated).toContain('link_group_members');
      expect(result.tablesMigrated).toContain('checkpoints');
      expect(result.tablesMigrated).toContain('media_bindings');

      expect(result.recordsMigrated.projects).toBe(1);
      expect(result.recordsMigrated.compositions).toBe(1);
      expect(result.recordsMigrated.tracks).toBe(2);
      expect(result.recordsMigrated.clips).toBe(1);
      expect(result.recordsMigrated.assets).toBe(1);
      expect(result.recordsMigrated.journal).toBe(1);
      expect(result.recordsMigrated.checkpoints).toBe(1);
      expect(result.recordsMigrated.mediaBindings).toBe(1);
    } finally {
      await fs.rm(dbPath, { recursive: true, force: true }).catch(() => {});
      await fs.rm(dbPath + '-wal', { recursive: true, force: true }).catch(() => {});
      await fs.rm(dbPath + '-shm', { recursive: true, force: true }).catch(() => {});
    }
  });

  it('verifies migration integrity, WAL mode, and synchronous=FULL', async () => {
    const root = await makeFixtureProject();
    const dbPath = join(tmpdir(), `acp-m6-db-${randomUUID()}.sqlite`);

    try {
      await migrateJSONToSQLite(root, dbPath);
      const verification = await verifyMigration(dbPath, 'proj-test-1234');

      expect(verification.ok).toBe(true);
      expect(verification.checks.projectExists).toBe(true);
      expect(verification.checks.compositionExists).toBe(true);
      expect(verification.checks.walMode).toBe(true);
      expect(verification.checks.synchronousFull).toBe(true);
      expect(verification.checks.integrityOk).toBe(true);
      expect(verification.counts.tracks).toBe(2);
      expect(verification.counts.clips).toBe(1);
      expect(verification.counts.assets).toBe(1);
      expect(verification.counts.journal).toBe(1);
    } finally {
      await fs.rm(dbPath, { recursive: true, force: true }).catch(() => {});
      await fs.rm(dbPath + '-wal', { recursive: true, force: true }).catch(() => {});
      await fs.rm(dbPath + '-shm', { recursive: true, force: true }).catch(() => {});
    }
  });

  it('rejects duplicate idempotency keys on re-migration', async () => {
    const root = await makeFixtureProject();
    const dbPath = join(tmpdir(), `acp-m6-db-${randomUUID()}.sqlite`);

    try {
      await migrateJSONToSQLite(root, dbPath);
      // Second migration should not duplicate journal entries (UNIQUE constraint on idempotency_key)
      await migrateJSONToSQLite(root, dbPath);

      const verification = await verifyMigration(dbPath, 'proj-test-1234');
      expect(verification.ok).toBe(true);
      expect(verification.counts.journal).toBe(1); // still 1, not duplicated
    } finally {
      await fs.rm(dbPath, { recursive: true, force: true }).catch(() => {});
      await fs.rm(dbPath + '-wal', { recursive: true, force: true }).catch(() => {});
      await fs.rm(dbPath + '-shm', { recursive: true, force: true }).catch(() => {});
    }
  });

  it('loads JSON project data correctly', async () => {
    const root = await makeFixtureProject();
    const data = await loadJSONProject(root);

    expect(data.manifest.projectId).toBe('proj-test-1234');
    expect(data.content.revision).toBe(3);
    expect(data.content.assets).toHaveLength(1);
    expect(data.journal).toHaveLength(1);
    expect(data.checkpoints).toHaveLength(1);
    expect(data.mediaBindings).toHaveLength(1);
    expect(data.mediaBindings[0].absolutePath).toContain('master.mp4');
  });

  it('fails closed on missing project.json', async () => {
    const root = await fs.mkdtemp(join(tmpdir(), 'acp-m6-empty-'));
    roots.push(root);
    const dbPath = join(tmpdir(), `acp-m6-db-${randomUUID()}.sqlite`);

    try {
      await expect(migrateJSONToSQLite(root, dbPath)).rejects.toThrow(/project.json/);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
      await fs.rm(dbPath, { recursive: true, force: true }).catch(() => {});
      await fs.rm(dbPath + '-wal', { recursive: true, force: true }).catch(() => {});
      await fs.rm(dbPath + '-shm', { recursive: true, force: true }).catch(() => {});
    }
  });

  it('preserves host-private absolute paths in media_bindings', async () => {
    const root = await makeFixtureProject({
      mediaBindings: [
        {
          id: 'bind-1',
          projectId: 'proj-test-1234',
          assetId: 'asset-1',
          absolutePath: 'C:\\Users\\Private\\Videos\\secret.mp4',
          isHostPrivate: true,
          createdAt: '2026-12-01T00:03:00Z',
        },
      ],
    });
    const dbPath = join(tmpdir(), `acp-m6-db-${randomUUID()}.sqlite`);

    try {
      await migrateJSONToSQLite(root, dbPath);
      const db = await openProjectDB({ dbPath, walMode: true, synchronous: 'FULL' });
      try {
        const rows = db.prepare('SELECT absolute_path, is_host_private FROM media_bindings WHERE project_id = ?').all('proj-test-1234');
        expect(rows.length).toBe(1);
        expect(String(rows[0].absolute_path)).toContain('secret.mp4');
        expect(Number(rows[0].is_host_private)).toBe(1);
      } finally {
        await closeProjectDB(db);
      }
    } finally {
      await fs.rm(dbPath, { recursive: true, force: true }).catch(() => {});
      await fs.rm(dbPath + '-wal', { recursive: true, force: true }).catch(() => {});
      await fs.rm(dbPath + '-shm', { recursive: true, force: true }).catch(() => {});
    }
  });

  it('stores rational time values as numerator/denominator pairs', async () => {
    const root = await makeFixtureProject({
      content: {
        schemaVersion: 1,
        projectId: 'proj-test-1234',
        revision: 1,
        composition: {
          id: 'comp-1',
          name: 'Main',
          frameRate: { numerator: 30000, denominator: 1001 },
          width: 1920,
          height: 1080,
          tracks: [
            {
              id: 'track-v1',
              kind: 'VIDEO',
              role: 'PRIMARY_VIDEO',
              name: 'V1',
              sortIndex: 0,
              muted: false,
              locked: false,
              clips: [
                {
                  id: 'clip-1',
                  trackId: 'track-v1',
                  assetId: 'asset-1',
                  linkedClipId: null,
                  sortIndex: 0,
                  start: { numerator: 1001, denominator: 30000 },
                  duration: { numerator: 30000, denominator: 30000 },
                  inPoint: { numerator: 0, denominator: 1 },
                  outPoint: { numerator: 30000, denominator: 30000 },
                  label: '29.97fps clip',
                  effects: null,
                },
              ],
            },
          ],
        },
        assets: [
          {
            id: 'asset-1',
            kind: 'VIDEO',
            fileName: 'master.mp4',
            mimeType: 'video/mp4',
            sha256: 'b'.repeat(64),
            durationSeconds: 5,
            width: 1920,
            height: 1080,
          },
        ],
        linkGroups: [],
      },
    });
    const dbPath = join(tmpdir(), `acp-m6-db-${randomUUID()}.sqlite`);

    try {
      await migrateJSONToSQLite(root, dbPath);
      const db = await openProjectDB({ dbPath, walMode: true, synchronous: 'FULL' });
      try {
        const comps = db.prepare('SELECT frame_rate_num, frame_rate_den FROM compositions WHERE project_id = ?').all('proj-test-1234');
        expect(Number(comps[0].frame_rate_num)).toBe(30000);
        expect(Number(comps[0].frame_rate_den)).toBe(1001);

        const clips = db.prepare('SELECT start_num, start_den, duration_num, duration_den FROM clips WHERE clip_id = ?').all('clip-1');
        expect(Number(clips[0].start_num)).toBe(1001);
        expect(Number(clips[0].start_den)).toBe(30000);
        expect(Number(clips[0].duration_num)).toBe(30000);
        expect(Number(clips[0].duration_den)).toBe(30000);
      } finally {
        await closeProjectDB(db);
      }
    } finally {
      await fs.rm(dbPath, { recursive: true, force: true }).catch(() => {});
      await fs.rm(dbPath + '-wal', { recursive: true, force: true }).catch(() => {});
      await fs.rm(dbPath + '-shm', { recursive: true, force: true }).catch(() => {});
    }
  });
});
