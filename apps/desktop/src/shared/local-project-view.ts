import type { LocalProjectIssue, LocalProjectList, LocalProjectManifest } from './bridge';

export const LOCAL_PROJECT_NAME_MAX = 120;

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseLocalProjectId(value: unknown): string {
  if (typeof value !== 'string' || !UUID_V4.test(value)) throw new Error('Invalid local project id');
  return value.toLowerCase();
}

export function parseLocalProjectName(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Project name is required');
  const name = value.trim();
  if (!name) throw new Error('Project name is required');
  if (name.length > LOCAL_PROJECT_NAME_MAX) {
    throw new Error(`Project name must be ${LOCAL_PROJECT_NAME_MAX} characters or fewer`);
  }
  return name;
}

const MANIFEST_KEYS = ['schemaVersion', 'projectId', 'name', 'createdAt', 'updatedAt'];

export function parseLocalProjectView(value: unknown): LocalProjectManifest {
  if (!value || typeof value !== 'object') throw new Error('The desktop bridge returned an invalid local project.');
  const record = value as Record<string, unknown>;
  if (Object.keys(record).some((key) => !MANIFEST_KEYS.includes(key))) {
    throw new Error('The desktop bridge returned an invalid local project.');
  }
  if (record.schemaVersion !== 1) throw new Error('The desktop bridge returned an invalid local project.');
  let projectId: string;
  let name: string;
  try {
    projectId = parseLocalProjectId(record.projectId);
    name = parseLocalProjectName(record.name);
  } catch {
    throw new Error('The desktop bridge returned an invalid local project.');
  }
  if (typeof record.createdAt !== 'string' || Number.isNaN(Date.parse(record.createdAt))) {
    throw new Error('The desktop bridge returned an invalid local project.');
  }
  if (typeof record.updatedAt !== 'string' || Number.isNaN(Date.parse(record.updatedAt))) {
    throw new Error('The desktop bridge returned an invalid local project.');
  }
  return {
    schemaVersion: 1,
    projectId,
    name,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function parseLocalProjectList(value: unknown): LocalProjectList {
  if (!value || typeof value !== 'object') throw new Error('The desktop bridge returned an invalid local project list.');
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.projects) || !Array.isArray(record.issues)) {
    throw new Error('The desktop bridge returned an invalid local project list.');
  }
  return {
    projects: record.projects.map(parseLocalProjectView),
    issues: record.issues.map(parseLocalProjectIssue),
  };
}

function parseLocalProjectIssue(value: unknown): LocalProjectIssue {
  if (!value || typeof value !== 'object') throw new Error('The desktop bridge returned an invalid local project list.');
  const record = value as Record<string, unknown>;
  const projectId = parseLocalProjectId(record.projectId);
  if (record.reason !== 'corrupt' && record.reason !== 'unsupported' && record.reason !== 'incomplete') {
    throw new Error('The desktop bridge returned an invalid local project list.');
  }
  if (typeof record.message !== 'string' || !record.message.trim()) {
    throw new Error('The desktop bridge returned an invalid local project list.');
  }
  return { projectId, reason: record.reason, message: record.message };
}
