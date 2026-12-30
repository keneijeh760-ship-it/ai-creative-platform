import { type LocalProjectContent, type LocalProjectContentStore } from './local-project-content';
import { LOCAL_PROJECT_NAME_MAX, type LocalProjectManifest, type LocalProjectStore } from './local-projects';

const ANY_UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** "Trip", then "Trip copy", "Trip copy 2" and so on. A copy of a copy counts on. */
export function copyName(name: string, taken: readonly string[]): string {
  const base = name.replace(/ copy(?: \d+)?$/i, '').trim() || name;
  const used = new Set(taken.map((item) => item.toLowerCase()));
  for (let n = 1; ; n++) {
    const end = n === 1 ? ' copy' : ` copy ${n}`;
    const next = `${base.slice(0, LOCAL_PROJECT_NAME_MAX - end.length).trimEnd()}${end}`;
    if (!used.has(next.toLowerCase())) return next;
  }
}

/** Media belongs to one project, so that locating a file again in the copy does not change the original. */
export function withNewMedia(content: LocalProjectContent, createId: () => string): { content: LocalProjectContent; ids: Map<string, string> } {
  const ids = new Map(content.assets.map((asset) => [asset.id, createId()]));
  // Clips name media in more than one place, and newer features add places. An id is never anything else.
  const text = JSON.stringify(content).replace(ANY_UUID, (id) => ids.get(id.toLowerCase()) ?? id);
  return { content: JSON.parse(text) as LocalProjectContent, ids };
}

/**
 * A project with the same timeline and a history of its own. `media` gives the copy the same files under the new ids,
 * without writing them again.
 */
export async function copyProject(
  projectId: string,
  stores: { projects: LocalProjectStore; contents: LocalProjectContentStore; media: { copyProject(from: string, to: string, ids: ReadonlyMap<string, string>): Promise<void> }; createId: () => string },
): Promise<LocalProjectManifest> {
  const { projects, contents, media, createId } = stores;
  const { name } = await projects.get(projectId);
  const { content, ids } = withNewMedia(await contents.open(projectId), createId);
  const copy = await projects.create(copyName(name, (await projects.list()).projects.map((project) => project.name)));
  try {
    await media.copyProject(projectId, copy.projectId, ids);
    await contents.startAsCopy(copy.projectId, content);
  } catch (error) {
    await projects.discard(copy.projectId);
    throw error;
  }
  return copy;
}
