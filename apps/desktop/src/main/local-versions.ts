import type { ProjectVersionView } from '@acp/ui';
import { type LocalProjectContent, parseContent } from './local-project-content';
import { LocalProjectError } from './local-projects';

/** Whole timelines, so a long project must not grow without end. */
export const MAX_VERSIONS = 50;
export const VERSION_NAME_MAX = 60;

export interface LocalVersion extends ProjectVersionView {
  content: LocalProjectContent;
}

export interface LocalVersions {
  schemaVersion: 1;
  projectId: string;
  /** The oldest first. */
  versions: LocalVersion[];
}

export function parseVersionName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > VERSION_NAME_MAX) throw new LocalProjectError(`Give the version a name of up to ${VERSION_NAME_MAX} characters.`, 'INVALID_INPUT');
  return name;
}

export function parseVersions(raw: string, projectId: string): LocalVersions {
  try {
    const stored = JSON.parse(raw) as LocalVersions;
    if (stored.schemaVersion !== 1 || stored.projectId !== projectId) throw new Error('header');
    return {
      schemaVersion: 1,
      projectId,
      versions: stored.versions.map(({ id, name, createdAt, content }) => {
        if (typeof id !== 'string' || Number.isNaN(Date.parse(createdAt))) throw new Error('version');
        return { id, name: parseVersionName(name), createdAt, content: parseContent(JSON.stringify(content), projectId) };
      }),
    };
  } catch {
    throw new LocalProjectError('The saved versions of this project could not be read and were left unchanged.', 'CORRUPT');
  }
}

/** The timeline as it was then. Media that came later stays in the project. */
export function withVersion(current: LocalProjectContent, { content }: LocalVersion): LocalProjectContent {
  const known = new Set(current.assets.map((asset) => asset.id));
  return {
    ...content,
    revision: current.revision + 1,
    assets: [...current.assets, ...content.assets.filter((asset) => !known.has(asset.id))],
  };
}
