import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openProjectDB, closeProjectDB, SQLiteDB } from './db';
import { initSchema, SCHEMA_VERSION } from './schema';

export interface JSONProjectManifest {
  schemaVersion: number;
  projectId: string;
  name: string;
  description?: string | null;
  createdAt: string;
  updatedAt: string;
  archived?: boolean;
  thumbnailAssetId?: string | null;
}

export interface JSONClipView {
  id: string;
  trackId: string;
  assetId: string;
  linkedClipId: string | null;
  sortIndex: number;
  start: { numerator: number; denominator: number };
  duration: { numerator: number; denominator: number };
  inPoint: { numerator: number; denominator: number };
  outPoint: { numerator: number; denominator: number } | null;
  label: string | null;
  effects: unknown | null;
}

export interface JSONTrackView {
  id: string;
  kind: 'VIDEO' | 'AUDIO';
  role: 'PRIMARY_VIDEO' | 'BROLL' | 'PRIMARY_AUDIO' | 'MUSIC' | 'SFX';
  name: string;
  sortIndex: number;
  muted: boolean;
  locked: boolean;
  clips: JSONClipView[];
}

export interface JSONCompositionView {
  id: string;
  name: string;
  frameRate: { numerator: number; denominator: number };
  width: number;
  height: number;
  tracks: JSONTrackView[];
}

export interface JSONContentAsset {
  id: string;
  kind: 'VIDEO' | 'AUDIO' | 'IMAGE';
  fileName: string;
  mimeType: string;
  sha256: string;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
}

export interface JSONLinkGroup {
  id: string;
  clipIds: string[];
}

export interface JSONProjectContent {
  schemaVersion: number;
  projectId: string;
  revision: number;
  composition: JSONCompositionView;
  assets: JSONContentAsset[];
  linkGroups: JSONLinkGroup[];
}

export interface JSONJournalEntry {
  id: string;
  commandType: string;
  commandVersion: number;
  idempotencyKey: string;
  expectedRevision: number;
  status: string;
  payload: unknown;
  inversePayload: unknown | null;
  createdAt: string;
  completedAt: string | null;
}

export interface JSONCheckpoint {
  id: string;
  projectId: string;
  revision: number;
  snapshot: unknown;
  createdAt: string;
}

export interface JSONMediaBinding {
  id: string;
  projectId: string;
  assetId: string;
  absolutePath: string;
  isHostPrivate?: boolean;
  createdAt: string;
}

export interface JSONProjectData {
  manifest: JSONProjectManifest;
  content: JSONProjectContent;
  journal: JSONJournalEntry[];
  checkpoints: JSONCheckpoint[];
  mediaBindings: JSONMediaBinding[];
}

export interface MigrationResult {
  projectId: string;
  schemaVersion: number;
  tablesMigrated: string[];
  recordsMigrated: Record<string, number>;
  warnings: string[];
}

export async function loadJSONProject(projectDir: string): Promise<JSONProjectData> {
  const [manifestRaw, contentRaw, journalRaw, checkpointsRaw, bindingsRaw] = await Promise.all([
    fs.readFile(join(projectDir, 'project.json'), 'utf8').catch(() => null),
    fs.readFile(join(projectDir, 'content.json'), 'utf8').catch(() => null),
    fs.readFile(join(projectDir, 'journal.json'), 'utf8').catch(() => '[]'),
    fs.readFile(join(projectDir, 'checkpoint.json'), 'utf8').catch(() => '{}'),
    fs.readFile(join(projectDir, 'media_bindings.json'), 'utf8').catch(() => '[]'),
  ]);

  const manifest = manifestRaw ? JSON.parse(manifestRaw) : null;
  const content = contentRaw ? JSON.parse(contentRaw) : null;
  const journal = journalRaw ? JSON.parse(journalRaw) : [];
  const checkpointsObj = checkpointsRaw ? JSON.parse(checkpointsRaw) : {};
  const bindings = bindingsRaw ? JSON.parse(bindingsRaw) : [];

  if (!manifest || !content) {
    throw new Error(`Missing required JSON files in ${projectDir}: project.json and content.json are required`);
  }

  const checkpoints = checkpointsObj.checkpoints || checkpointsObj || [];

  return {
    manifest,
    content,
    journal,
    checkpoints,
    mediaBindings: bindings,
  };
}

export async function migrateJSONToSQLite(
  projectDir: string,
  dbPath: string,
): Promise<MigrationResult> {
  const data = await loadJSONProject(projectDir);
  const { manifest, content, journal, checkpoints, mediaBindings } = data;

  await fs.mkdir(join(dbPath, '..'), { recursive: true });

  const db = await openProjectDB({ dbPath, walMode: true, synchronous: 'FULL', busyTimeoutMs: 5000 });
  try {
    await initSchema(db);

    const tablesMigrated: string[] = [];
    const recordsMigrated: Record<string, number> = {};
    const warnings: string[] = [];

    // Insert project meta
    db.prepare('INSERT OR REPLACE INTO projects (project_id, name, description, created_at, updated_at, archived, revision, schema_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(manifest.projectId, manifest.name, manifest.description ?? null, manifest.createdAt, manifest.updatedAt, manifest.archived ? 1 : 0, content.revision, SCHEMA_VERSION);
    tablesMigrated.push('projects');
    recordsMigrated.projects = 1;

    // Insert composition
    const { composition } = content;
    db.prepare('INSERT OR REPLACE INTO compositions (composition_id, project_id, name, frame_rate_num, frame_rate_den, width, height) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(composition.id, manifest.projectId, composition.name, composition.frameRate.numerator, composition.frameRate.denominator, composition.width, composition.height);
    tablesMigrated.push('compositions');
    recordsMigrated.compositions = 1;

    // Insert assets BEFORE tracks/clips (FK constraint)
    let assetCount = 0;
    for (const asset of content.assets) {
      db.prepare(
        `INSERT OR REPLACE INTO assets
          (asset_id, project_id, file_name, mime_type, kind, source, locality,
           sha256, size_bytes, width, height, duration_seconds, codec, frame_rate, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        asset.id, manifest.projectId, asset.fileName, asset.mimeType, asset.kind,
        'LOCAL_IMPORT', 'LOCAL_ONLY', asset.sha256, 0,
        asset.width, asset.height, asset.durationSeconds, null, null, new Date().toISOString(),
      );
      assetCount++;
    }
    tablesMigrated.push('assets');
    recordsMigrated.assets = assetCount;

    // Insert tracks and clips
    let trackCount = 0;
    let clipCount = 0;
    for (const track of composition.tracks) {
      db.prepare('INSERT OR REPLACE INTO tracks (track_id, composition_id, kind, role, name, sort_index, muted, locked) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(track.id, composition.id, track.kind, track.role, track.name, track.sortIndex, track.muted ? 1 : 0, track.locked ? 1 : 0);
      trackCount++;

      for (const clip of track.clips) {
        db.prepare(
          `INSERT OR REPLACE INTO clips
            (clip_id, track_id, asset_id, linked_clip_id, sort_index,
             start_num, start_den, duration_num, duration_den,
             in_point_num, in_point_den, out_point_num, out_point_den, label, effects)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          clip.id, track.id, clip.assetId, clip.linkedClipId, clip.sortIndex,
          clip.start.numerator, clip.start.denominator,
          clip.duration.numerator, clip.duration.denominator,
          clip.inPoint.numerator, clip.inPoint.denominator,
          clip.outPoint?.numerator ?? null, clip.outPoint?.denominator ?? null,
          clip.label, clip.effects ? JSON.stringify(clip.effects) : null,
        );
        clipCount++;
      }
    }
    tablesMigrated.push('tracks');
    recordsMigrated.tracks = trackCount;
    tablesMigrated.push('clips');
    recordsMigrated.clips = clipCount;

    // Insert link groups
    let linkGroupCount = 0;
    let memberCount = 0;
    for (const group of content.linkGroups) {
      db.prepare('INSERT OR REPLACE INTO link_groups (link_group_id, project_id) VALUES (?, ?)')
        .run(group.id, manifest.projectId);
      linkGroupCount++;
      for (const clipId of group.clipIds) {
        db.prepare('INSERT OR REPLACE INTO link_group_members (link_group_id, clip_id) VALUES (?, ?)')
          .run(group.id, clipId);
        memberCount++;
      }
    }
    tablesMigrated.push('link_groups');
    recordsMigrated.linkGroups = linkGroupCount;
    tablesMigrated.push('link_group_members');
    recordsMigrated.linkGroupMembers = memberCount;

    // Insert journal entries
    let journalCount = 0;
    for (const entry of journal) {
      db.prepare(
        `INSERT OR IGNORE INTO journal
          (operation_id, project_id, command_type, command_version, idempotency_key,
           expected_revision, status, payload, inverse_payload, created_at, completed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        entry.id, manifest.projectId, entry.commandType, entry.commandVersion,
        entry.idempotencyKey, entry.expectedRevision, entry.status,
        JSON.stringify(entry.payload), entry.inversePayload ? JSON.stringify(entry.inversePayload) : null,
        entry.createdAt, entry.completedAt,
      );
      journalCount++;
    }
    tablesMigrated.push('journal');
    recordsMigrated.journal = journalCount;

    // Insert checkpoints
    let checkpointCount = 0;
    for (const cp of checkpoints) {
      db.prepare('INSERT OR REPLACE INTO checkpoints (checkpoint_id, project_id, revision, snapshot, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(cp.id, manifest.projectId, cp.revision, JSON.stringify(cp.snapshot), cp.createdAt);
      checkpointCount++;
    }
    tablesMigrated.push('checkpoints');
    recordsMigrated.checkpoints = checkpointCount;

    // Insert media bindings
    let bindingCount = 0;
    for (const binding of mediaBindings) {
      db.prepare('INSERT OR REPLACE INTO media_bindings (binding_id, project_id, asset_id, absolute_path, is_host_private, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(binding.id, manifest.projectId, binding.assetId, binding.absolutePath, binding.isHostPrivate !== false ? 1 : 0, binding.createdAt);
      bindingCount++;
    }
    tablesMigrated.push('media_bindings');
    recordsMigrated.mediaBindings = bindingCount;

    db.prepare('INSERT OR REPLACE INTO project_meta (key, value) VALUES (?, ?)').run('schema_version', String(SCHEMA_VERSION));

    return {
      projectId: manifest.projectId,
      schemaVersion: SCHEMA_VERSION,
      tablesMigrated,
      recordsMigrated,
      warnings,
    };
  } finally {
    await closeProjectDB(db);
  }
}

export async function verifyMigration(dbPath: string, projectId: string): Promise<{ ok: boolean; checks: Record<string, boolean>; counts: Record<string, number> }> {
  const db = await openProjectDB({ dbPath, walMode: true, synchronous: 'FULL' });
  try {
    const checks: Record<string, boolean> = {};
    const counts: Record<string, number> = {};

    // Project exists
    const projectRow = db.prepare('SELECT revision FROM projects WHERE project_id = ?').get(projectId);
    checks.projectExists = !!projectRow;
    if (projectRow) {
      counts.projectRevision = Number(projectRow.revision);
    }

    // Composition exists
    const compRow = db.prepare('SELECT composition_id FROM compositions WHERE project_id = ?').get(projectId);
    checks.compositionExists = !!compRow;

    // Track count
    const trackCount = db.prepare('SELECT COUNT(*) as c FROM tracks WHERE composition_id IN (SELECT composition_id FROM compositions WHERE project_id = ?)').get(projectId);
    counts.tracks = Number(trackCount!.c);

    // Clip count
    const clipCount = db.prepare('SELECT COUNT(*) as c FROM clips WHERE track_id IN (SELECT track_id FROM tracks WHERE composition_id IN (SELECT composition_id FROM compositions WHERE project_id = ?))').get(projectId);
    counts.clips = Number(clipCount!.c);

    // Asset count
    const assetCount = db.prepare('SELECT COUNT(*) as c FROM assets WHERE project_id = ?').get(projectId);
    counts.assets = Number(assetCount!.c);

    // Journal count
    const journalCount = db.prepare('SELECT COUNT(*) as c FROM journal WHERE project_id = ?').get(projectId);
    counts.journal = Number(journalCount!.c);

    // WAL mode check
    const walRow = db.prepare('PRAGMA journal_mode').get();
    checks.walMode = String(walRow!.journal_mode).toUpperCase() === 'WAL';

    // synchronous check
    const syncRow = db.prepare('PRAGMA synchronous').get();
    checks.synchronousFull = Number(syncRow!.synchronous) === 2; // 2 = FULL

    // Integrity check
    const integrityRow = db.prepare('PRAGMA integrity_check').get();
    checks.integrityOk = String(integrityRow!.integrity_check) === 'ok';

    return { ok: Object.values(checks).every((v) => v === true), checks, counts };
  } finally {
    await closeProjectDB(db);
  }
}

export async function recordStagedOperation(
  db: SQLiteDB,
  projectId: string,
  operationId: string,
  intent: 'STARTED' | 'DB_COMMITTED' | 'COMPLETED' | 'FAILED',
  tempPaths: string[] = [],
  expectedHashes: string[] = [],
): Promise<void> {
  const stagedId = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO staged_operations (staged_id, project_id, operation_id, intent, temp_paths, expected_hashes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(stagedId, projectId, operationId, intent, JSON.stringify(tempPaths), JSON.stringify(expectedHashes), now, now);
}

export async function getStagedOperations(db: SQLiteDB, projectId: string): Promise<Array<{ staged_id: string; operation_id: string; intent: string; temp_paths: string[]; expected_hashes: string[]; updated_at: string }>> {
  const rows = db.prepare(
    'SELECT staged_id, operation_id, intent, temp_paths, expected_hashes, updated_at FROM staged_operations WHERE project_id = ? ORDER BY updated_at',
  ).all(projectId);
  return rows.map((row: any) => ({
    staged_id: row.staged_id,
    operation_id: row.operation_id,
    intent: row.intent,
    temp_paths: JSON.parse(row.temp_paths),
    expected_hashes: JSON.parse(row.expected_hashes),
    updated_at: row.updated_at,
  }));
}

export async function cleanupStagedOperation(db: SQLiteDB, stagedId: string): Promise<void> {
  db.prepare('DELETE FROM staged_operations WHERE staged_id = ?').run(stagedId);
}
