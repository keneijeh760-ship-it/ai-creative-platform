import { DatabaseSync as SQLiteClient } from 'node:sqlite';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';

export type SQLiteDB = SQLiteClient;

export interface ProjectDBConfig {
  dbPath: string;
  walMode?: boolean;
  synchronous?: 'FULL' | 'NORMAL' | 'OFF';
  busyTimeoutMs?: number;
}

export async function openProjectDB(config: ProjectDBConfig): Promise<SQLiteDB> {
  const db = new SQLiteClient(config.dbPath, { readOnly: false });
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`PRAGMA synchronous = ${config.synchronous ?? 'FULL'}`);
  db.exec(`PRAGMA busy_timeout = ${config.busyTimeoutMs ?? 5000}`);
  db.exec('PRAGMA foreign_keys = ON');
  return db;
}

export async function closeProjectDB(db: SQLiteDB): Promise<void> {
  db.close();
}

export async function ensureDirectory(dbPath: string): Promise<void> {
  const dir = join(dbPath, '..');
  await fs.mkdir(dir, { recursive: true });
}
