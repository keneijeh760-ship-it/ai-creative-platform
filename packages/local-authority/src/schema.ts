export const SCHEMA_VERSION = 1;

export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS project_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  project_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 0,
  schema_version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS compositions (
  composition_id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Main',
  frame_rate_num INTEGER NOT NULL DEFAULT 30,
  frame_rate_den INTEGER NOT NULL DEFAULT 1,
  width INTEGER NOT NULL DEFAULT 1920,
  height INTEGER NOT NULL DEFAULT 1080,
  FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tracks (
  track_id TEXT PRIMARY KEY,
  composition_id TEXT NOT NULL REFERENCES compositions(composition_id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('VIDEO', 'AUDIO')),
  role TEXT NOT NULL CHECK (role IN ('PRIMARY_VIDEO', 'BROLL', 'PRIMARY_AUDIO', 'MUSIC', 'SFX')),
  name TEXT NOT NULL,
  sort_index INTEGER NOT NULL DEFAULT 0,
  muted INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (composition_id) REFERENCES compositions(composition_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS assets (
  asset_id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('VIDEO', 'AUDIO', 'IMAGE', 'OTHER')),
  source TEXT NOT NULL DEFAULT 'LOCAL_IMPORT',
  locality TEXT NOT NULL DEFAULT 'LOCAL_ONLY',
  sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  width INTEGER,
  height INTEGER,
  duration_seconds REAL,
  codec TEXT,
  frame_rate TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS clips (
  clip_id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL REFERENCES tracks(track_id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES assets(asset_id) ON DELETE CASCADE,
  linked_clip_id TEXT,
  sort_index INTEGER NOT NULL DEFAULT 0,
  start_num INTEGER NOT NULL,
  start_den INTEGER NOT NULL DEFAULT 1,
  duration_num INTEGER NOT NULL,
  duration_den INTEGER NOT NULL DEFAULT 1,
  in_point_num INTEGER NOT NULL DEFAULT 0,
  in_point_den INTEGER NOT NULL DEFAULT 1,
  out_point_num INTEGER,
  out_point_den INTEGER,
  label TEXT,
  effects TEXT,
  FOREIGN KEY (track_id) REFERENCES tracks(track_id) ON DELETE CASCADE,
  FOREIGN KEY (asset_id) REFERENCES assets(asset_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS link_groups (
  link_group_id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS link_group_members (
  link_group_id TEXT NOT NULL REFERENCES link_groups(link_group_id) ON DELETE CASCADE,
  clip_id TEXT NOT NULL REFERENCES clips(clip_id) ON DELETE CASCADE,
  PRIMARY KEY (link_group_id, clip_id)
);

CREATE TABLE IF NOT EXISTS journal (
  operation_id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  command_type TEXT NOT NULL,
  command_version INTEGER NOT NULL DEFAULT 1,
  idempotency_key TEXT NOT NULL,
  expected_revision INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELED')),
  payload TEXT NOT NULL,
  inverse_payload TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT,
  UNIQUE (project_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_journal_project ON journal(project_id);
CREATE INDEX IF NOT EXISTS idx_journal_idempotency ON journal(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_journal_status ON journal(status);

CREATE TABLE IF NOT EXISTS checkpoints (
  checkpoint_id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  snapshot TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media_bindings (
  binding_id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES assets(asset_id) ON DELETE CASCADE,
  absolute_path TEXT NOT NULL,
  is_host_private INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staged_operations (
  staged_id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  operation_id TEXT NOT NULL,
  intent TEXT NOT NULL CHECK (intent IN ('STARTED', 'DB_COMMITTED', 'COMPLETED', 'FAILED')),
  temp_paths TEXT NOT NULL DEFAULT '[]',
  expected_hashes TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_staged_project ON staged_operations(project_id);
CREATE INDEX IF NOT EXISTS idx_staged_operation ON staged_operations(operation_id);
`;

export async function initSchema(db: { exec: (sql: string) => void }): Promise<void> {
  db.exec(SCHEMA_SQL);
}
