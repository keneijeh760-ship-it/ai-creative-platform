import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join, resolve, sep } from 'node:path';

export const LOCAL_PROJECT_SCHEMA_VERSION = 1;
export const LOCAL_PROJECT_NAME_MAX = 120;

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface LocalProjectManifest {
  schemaVersion: 1;
  projectId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalProjectIssue {
  projectId: string;
  reason: 'corrupt' | 'unsupported' | 'incomplete';
  message: string;
}

export interface LocalProjectList {
  projects: LocalProjectManifest[];
  issues: LocalProjectIssue[];
}

export interface LocalProjectFs {
  mkdir(path: string, options?: { recursive?: boolean }): Promise<void>;
  readdir(path: string): Promise<string[]>;
  readFile(path: string, encoding: 'utf8'): Promise<string>;
  writeFile(path: string, data: string, encoding: 'utf8'): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  rm(path: string, options?: { recursive?: boolean; force?: boolean }): Promise<void>;
  stat(path: string): Promise<{ isDirectory(): boolean; isFile(): boolean; mtimeMs?: number }>;
}

const nodeFs: LocalProjectFs = {
  mkdir: (path, options) => fs.mkdir(path, options).then(() => undefined),
  readdir: (path) => fs.readdir(path),
  readFile: (path, encoding) => fs.readFile(path, encoding),
  writeFile: (path, data, encoding) => fs.writeFile(path, data, encoding),
  rename: (from, to) => fs.rename(from, to),
  rm: (path, options) => fs.rm(path, options),
  stat: (path) => fs.stat(path),
};

export class LocalProjectError extends Error {
  constructor(
    message: string,
    readonly code: 'INVALID_INPUT' | 'NOT_FOUND' | 'CORRUPT' | 'UNSUPPORTED' | 'INCOMPLETE' | 'DUPLICATE' | 'WRITE_FAILED',
  ) {
    super(message);
    this.name = 'LocalProjectError';
  }
}

export function assertLocalProjectId(value: unknown): string {
  if (typeof value !== 'string' || !UUID_V4.test(value)) {
    throw new LocalProjectError('Invalid local project id', 'INVALID_INPUT');
  }
  return value.toLowerCase();
}

export function assertLocalProjectName(value: unknown): string {
  if (typeof value !== 'string') throw new LocalProjectError('Project name is required', 'INVALID_INPUT');
  const name = value.trim();
  if (!name) throw new LocalProjectError('Project name is required', 'INVALID_INPUT');
  if (name.length > LOCAL_PROJECT_NAME_MAX) {
    throw new LocalProjectError(`Project name must be ${LOCAL_PROJECT_NAME_MAX} characters or fewer`, 'INVALID_INPUT');
  }
  return name;
}

export function parseLocalProjectManifest(raw: string, expectedProjectId: string): LocalProjectManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new LocalProjectError('This local project manifest is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new LocalProjectError('This local project manifest is corrupt and was left unchanged.', 'CORRUPT');
  }
  const record = parsed as Record<string, unknown>;
  if (record.schemaVersion !== LOCAL_PROJECT_SCHEMA_VERSION) {
    throw new LocalProjectError('This local project uses an unsupported schema version and was left unchanged.', 'UNSUPPORTED');
  }
  if (typeof record.projectId !== 'string' || record.projectId.toLowerCase() !== expectedProjectId) {
    throw new LocalProjectError('This local project manifest is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (typeof record.name !== 'string' || !record.name.trim() || record.name.trim().length > LOCAL_PROJECT_NAME_MAX) {
    throw new LocalProjectError('This local project manifest is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (typeof record.createdAt !== 'string' || Number.isNaN(Date.parse(record.createdAt))) {
    throw new LocalProjectError('This local project manifest is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (typeof record.updatedAt !== 'string' || Number.isNaN(Date.parse(record.updatedAt))) {
    throw new LocalProjectError('This local project manifest is corrupt and was left unchanged.', 'CORRUPT');
  }
  return {
    schemaVersion: 1,
    projectId: expectedProjectId,
    name: record.name.trim(),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class LocalProjectStore {
  constructor(
    private readonly rootDir: string,
    private readonly io: LocalProjectFs = nodeFs,
    private readonly createId: () => string = () => randomUUID(),
  ) {}

  async init(): Promise<void> {
    await this.io.mkdir(this.rootDir, { recursive: true });
  }

  async list(): Promise<LocalProjectList> {
    await this.init();
    const entries = await this.io.readdir(this.rootDir);
    const projects: LocalProjectManifest[] = [];
    const issues: LocalProjectIssue[] = [];
    for (const entry of entries) {
      if (!UUID_V4.test(entry)) continue;
      const projectId = entry.toLowerCase();
      try {
        const project = await this.readValid(projectId);
        projects.push({ ...project, updatedAt: await this.lastEditedAt(projectId, project.updatedAt) });
      } catch (error) {
        issues.push(issueFromError(projectId, error));
      }
    }
    projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name));
    return { projects, issues };
  }

  async create(nameInput: unknown): Promise<LocalProjectManifest> {
    const name = assertLocalProjectName(nameInput);
    await this.init();
    const projectId = assertLocalProjectId(this.createId());
    return this.createAt(projectId, name);
  }

  async createAt(projectIdInput: unknown, nameInput: unknown): Promise<LocalProjectManifest> {
    const projectId = assertLocalProjectId(projectIdInput);
    const name = assertLocalProjectName(nameInput);
    await this.init();
    const projectDir = this.projectDir(projectId);
    if (await this.exists(projectDir)) {
      throw new LocalProjectError('A local project with this id already exists.', 'DUPLICATE');
    }
    try {
      await this.io.mkdir(projectDir);
    } catch (error) {
      if (await this.exists(projectDir)) {
        throw new LocalProjectError('A local project with this id already exists.', 'DUPLICATE');
      }
      throw error;
    }
    const now = new Date().toISOString();
    const manifest: LocalProjectManifest = {
      schemaVersion: 1,
      projectId,
      name,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await this.writeNewManifest(projectDir, manifest);
      return await this.readValid(projectId);
    } catch (error) {
      await this.io.rm(projectDir, { recursive: true, force: true }).catch(() => undefined);
      if (error instanceof LocalProjectError) throw error;
      throw new LocalProjectError('The local project could not be created.', 'WRITE_FAILED');
    }
  }

  async get(projectIdInput: unknown): Promise<LocalProjectManifest> {
    const projectId = assertLocalProjectId(projectIdInput);
    await this.init();
    return this.readValid(projectId);
  }

  async updateName(projectIdInput: unknown, nameInput: unknown): Promise<LocalProjectManifest> {
    const projectId = assertLocalProjectId(projectIdInput);
    const name = assertLocalProjectName(nameInput);
    const current = await this.get(projectId);
    const next: LocalProjectManifest = { ...current, name, updatedAt: new Date().toISOString() };
    await this.replaceManifest(this.projectDir(projectId), next);
    return this.readValid(projectId);
  }

  /** Takes back a project that could not be finished. */
  async discard(projectIdInput: unknown): Promise<void> {
    await this.io.rm(this.projectDir(assertLocalProjectId(projectIdInput)), { recursive: true, force: true });
  }

  /** The manifest only changes on rename, so timeline edits are dated from the content file. */
  private async lastEditedAt(projectId: string, manifestUpdatedAt: string): Promise<string> {
    const stat = await this.io.stat(join(this.projectDir(projectId), 'content.json')).catch(() => null);
    const edited = stat?.mtimeMs ? new Date(stat.mtimeMs).toISOString() : manifestUpdatedAt;
    return edited > manifestUpdatedAt ? edited : manifestUpdatedAt;
  }

  private async readValid(projectId: string): Promise<LocalProjectManifest> {
    const projectDir = this.projectDir(projectId);
    if (!(await this.exists(projectDir))) {
      throw new LocalProjectError('That local project was not found.', 'NOT_FOUND');
    }
    const manifestPath = join(projectDir, 'project.json');
    let raw: string;
    try {
      raw = await this.io.readFile(manifestPath, 'utf8');
    } catch {
      throw new LocalProjectError('This local project is incomplete and was left unchanged.', 'INCOMPLETE');
    }
    return parseLocalProjectManifest(raw, projectId);
  }

  private async writeNewManifest(projectDir: string, manifest: LocalProjectManifest): Promise<void> {
    const tempPath = join(projectDir, `project.json.${randomUUID()}.tmp`);
    const payload = serializeManifest(manifest);
    await this.io.writeFile(tempPath, payload, 'utf8');
    parseLocalProjectManifest(await this.io.readFile(tempPath, 'utf8'), manifest.projectId);
    await this.io.rename(tempPath, join(projectDir, 'project.json'));
  }

  private async replaceManifest(projectDir: string, manifest: LocalProjectManifest): Promise<void> {
    const manifestPath = join(projectDir, 'project.json');
    const previous = await this.io.readFile(manifestPath, 'utf8');
    parseLocalProjectManifest(previous, manifest.projectId);
    const tempPath = join(projectDir, `project.json.${randomUUID()}.tmp`);
    const backupPath = join(projectDir, `project.json.${randomUUID()}.bak`);
    try {
      await this.io.writeFile(tempPath, serializeManifest(manifest), 'utf8');
      parseLocalProjectManifest(await this.io.readFile(tempPath, 'utf8'), manifest.projectId);
      await this.replaceAtomically(tempPath, manifestPath, backupPath);
    } catch (error) {
      await this.io.rm(tempPath, { force: true }).catch(() => undefined);
      const current = await this.io.readFile(manifestPath, 'utf8').catch(() => null);
      if (current !== previous) {
        await this.io.writeFile(manifestPath, previous, 'utf8').catch(() => undefined);
      }
      if (error instanceof LocalProjectError) throw error;
      throw new LocalProjectError('The local project could not be updated. The previous manifest was preserved.', 'WRITE_FAILED');
    }
  }

  private async replaceAtomically(tempPath: string, manifestPath: string, backupPath: string): Promise<void> {
    try {
      await this.io.rename(tempPath, manifestPath);
      return;
    } catch {
      // Windows cannot always rename over an existing file.
    }
    await this.io.rename(manifestPath, backupPath);
    try {
      await this.io.rename(tempPath, manifestPath);
    } catch (error) {
      await this.io.rename(backupPath, manifestPath);
      throw error;
    }
    await this.io.rm(backupPath, { force: true }).catch(() => undefined);
  }

  private projectDir(projectId: string): string {
    const root = resolve(this.rootDir);
    const dir = resolve(root, projectId);
    if (dir !== root && !dir.startsWith(root.endsWith(sep) ? root : `${root}${sep}`)) {
      throw new LocalProjectError('Invalid local project id', 'INVALID_INPUT');
    }
    return dir;
  }

  private async exists(path: string): Promise<boolean> {
    try {
      await this.io.stat(path);
      return true;
    } catch {
      return false;
    }
  }
}

function serializeManifest(manifest: LocalProjectManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

function issueFromError(projectId: string, error: unknown): LocalProjectIssue {
  if (error instanceof LocalProjectError) {
    const reason = error.code === 'UNSUPPORTED' ? 'unsupported' : error.code === 'INCOMPLETE' ? 'incomplete' : 'corrupt';
    return { projectId, reason, message: error.message };
  }
  return { projectId, reason: 'corrupt', message: 'This local project could not be read and was left unchanged.' };
}
