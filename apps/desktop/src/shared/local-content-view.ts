import type { CompositionView } from '@acp/contracts';
import { parseLocalProjectId } from './local-project-view';

export interface LocalContentAssetView {
  id: string;
  kind: 'VIDEO' | 'AUDIO' | 'IMAGE';
  fileName: string;
  mimeType: string;
  sha256: string;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
}

export interface LocalProjectContentView {
  schemaVersion: 1;
  projectId: string;
  revision: number;
  composition: CompositionView;
  assets: LocalContentAssetView[];
  linkGroups: Array<{ id: string; clipIds: string[] }>;
}

export interface LocalAddClipResultView {
  content: LocalProjectContentView;
  clipId: string;
  revision: number;
}

export interface LocalHistoryView {
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  revision: number;
  retentionPolicy: 'retain-all-committed-operations';
}

export function parseLocalProjectContentView(value: unknown): LocalProjectContentView {
  if (!value || typeof value !== 'object') throw new Error('The desktop bridge returned invalid local project content.');
  const record = value as Record<string, unknown>;
  if (record.schemaVersion !== 1 || !Number.isInteger(record.revision) || !record.composition || !Array.isArray(record.assets)) {
    throw new Error('The desktop bridge returned invalid local project content.');
  }
  return {
    schemaVersion: 1,
    projectId: parseLocalProjectId(record.projectId),
    revision: record.revision as number,
    composition: record.composition as CompositionView,
    assets: record.assets as LocalContentAssetView[],
    linkGroups: Array.isArray(record.linkGroups) ? (record.linkGroups as Array<{ id: string; clipIds: string[] }>) : [],
  };
}

export function parseLocalAddClipResult(value: unknown): LocalAddClipResultView {
  if (!value || typeof value !== 'object') throw new Error('The desktop bridge returned an invalid local edit result.');
  const record = value as Record<string, unknown>;
  return {
    content: parseLocalProjectContentView(record.content),
    clipId: parseLocalProjectId(record.clipId),
    revision: Number(record.revision),
  };
}

export function parseAddClipInput(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') throw new Error('Invalid AddClip payload');
  return value as Record<string, unknown>;
}

export function parseLocalEditInput(value: unknown, command: string): Record<string, unknown> {
  if (!value || typeof value !== 'object') throw new Error(`Invalid ${command} payload`);
  return value as Record<string, unknown>;
}

export function parseLocalHistoryView(value: unknown): LocalHistoryView {
  if (!value || typeof value !== 'object') throw new Error('The desktop bridge returned invalid local history.');
  const record = value as Record<string, unknown>;
  if (
    typeof record.canUndo !== 'boolean' ||
    typeof record.canRedo !== 'boolean' ||
    !Number.isInteger(record.undoCount) ||
    !Number.isInteger(record.redoCount) ||
    !Number.isInteger(record.revision) ||
    record.retentionPolicy !== 'retain-all-committed-operations'
  ) {
    throw new Error('The desktop bridge returned invalid local history.');
  }
  return {
    canUndo: record.canUndo,
    canRedo: record.canRedo,
    undoCount: record.undoCount as number,
    redoCount: record.redoCount as number,
    revision: record.revision as number,
    retentionPolicy: 'retain-all-committed-operations',
  };
}

export function parseLocalCheckpointResult(value: unknown): { id: string; contentRevision: number } {
  if (!value || typeof value !== 'object') throw new Error('The desktop bridge returned an invalid local checkpoint.');
  const record = value as Record<string, unknown>;
  if (!Number.isInteger(record.contentRevision)) throw new Error('The desktop bridge returned an invalid local checkpoint.');
  return { id: parseLocalProjectId(record.id), contentRevision: record.contentRevision as number };
}

export function parseLocalAssetId(value: unknown): string {
  return parseLocalProjectId(value);
}

export function parseConfirmFlag(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new Error('Invalid relink confirmation');
  return value;
}
