import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import {
  DEFAULT_COMPOSITION_FPS,
  DEFAULT_STILL_DURATION,
  addRational,
  compareRational,
  rationalSeconds,
  type ClipView,
  type CommandPayload,
  type CompositionView,
  type RationalTime,
  type TrackKind,
  type TrackRole,
  type TrackView,
} from '@acp/contracts';
import { assertLocalProjectId, LocalProjectError, type LocalProjectStore } from './local-projects';
import {
  applyAddTrack,
  applyLinkClips,
  applyLinkedMove,
  applyLinkedRemove,
  applyLinkedSplit,
  applyLinkedTrim,
  applyRemoveTrack,
  applyRenameTrack,
  applyReorderTracks,
  applyRepairLinks,
  applyUnlinkClips,
  parseAddTrackPayload,
  parseLinkClipsPayload,
  parseLinkGroups,
  parseRemoveTrackPayload,
  parseRenameTrackPayload,
  parseReorderTracksPayload,
  parseUnlinkClipsPayload,
  restoreTimeline,
  syncLinkedClipIds,
} from './local-timeline-ops';

export const LOCAL_CONTENT_SCHEMA_VERSION = 1;
export const LOCAL_JOURNAL_SCHEMA_VERSION = 1;
export const LOCAL_CHECKPOINT_SCHEMA_VERSION = 1;

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface LocalContentAsset {
  id: string;
  kind: 'VIDEO' | 'AUDIO' | 'IMAGE';
  fileName: string;
  mimeType: string;
  sha256: string;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
}

export interface LocalLinkGroup {
  id: string;
  clipIds: string[];
}

export interface LocalProjectContent {
  schemaVersion: 1;
  projectId: string;
  revision: number;
  composition: CompositionView;
  assets: LocalContentAsset[];
  linkGroups: LocalLinkGroup[];
}

export type LocalJournalCommandType =
  | 'AddClip'
  | 'RecordLocalAssets'
  | 'MoveClip'
  | 'TrimClip'
  | 'SplitClip'
  | 'RemoveClip'
  | 'AddTrack'
  | 'RenameTrack'
  | 'ReorderTracks'
  | 'RemoveTrack'
  | 'LinkClips'
  | 'UnlinkClips'
  | 'RepairLinks'
  | 'Undo'
  | 'Redo';

export const UNDOABLE_COMMANDS: readonly LocalJournalCommandType[] = [
  'AddClip',
  'MoveClip',
  'TrimClip',
  'SplitClip',
  'RemoveClip',
  'AddTrack',
  'RenameTrack',
  'ReorderTracks',
  'RemoveTrack',
  'LinkClips',
  'UnlinkClips',
  'RepairLinks',
];

/** Initial retention policy: keep the full committed journal. No numeric history cap is applied. */
export const LOCAL_HISTORY_RETENTION_POLICY = 'retain-all-committed-operations' as const;

export interface LocalJournalOperation {
  id: string;
  status: 'staged' | 'committed';
  commandType: LocalJournalCommandType;
  payload: Record<string, unknown>;
  inverse: Record<string, unknown> | null;
  baseRevision: number;
  revision: number;
  nextContent: LocalProjectContent;
}

export interface LocalProjectJournal {
  schemaVersion: 1;
  projectId: string;
  checkpointId: string | null;
  operations: LocalJournalOperation[];
  undoStack: string[];
  redoStack: string[];
}

export interface LocalProjectCheckpoint {
  schemaVersion: 1;
  projectId: string;
  id: string;
  status: 'complete';
  createdAt: string;
  contentRevision: number;
  content: LocalProjectContent;
  operations: LocalJournalOperation[];
  undoStack: string[];
  redoStack: string[];
}

export interface LocalHistoryView {
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  revision: number;
  retentionPolicy: typeof LOCAL_HISTORY_RETENTION_POLICY;
}

export interface LocalAddClipResult {
  content: LocalProjectContent;
  clipId: string;
  revision: number;
}

export interface LocalContentFs {
  mkdir(path: string, options?: { recursive?: boolean }): Promise<void>;
  readFile(path: string, encoding: 'utf8'): Promise<string>;
  writeSynced(path: string, data: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  rm(path: string, options?: { recursive?: boolean; force?: boolean }): Promise<void>;
  stat(path: string): Promise<{ isDirectory(): boolean; isFile(): boolean }>;
  syncDir(path: string): Promise<void>;
}

const nodeFs: LocalContentFs = {
  mkdir: (path, options) => fs.mkdir(path, options).then(() => undefined),
  readFile: (path, encoding) => fs.readFile(path, encoding),
  async writeSynced(path, data) {
    const handle = await fs.open(path, 'w');
    try {
      await handle.writeFile(data, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
  },
  rename: (from, to) => fs.rename(from, to),
  rm: (path, options) => fs.rm(path, options),
  stat: (path) => fs.stat(path),
  async syncDir(path) {
    try {
      const handle = await fs.open(path, 'r');
      try {
        await handle.sync();
      } finally {
        await handle.close();
      }
    } catch {
      // Directory fsync is unavailable on some platforms, including many Windows setups.
    }
  },
};

const projectQueues = new Map<string, Promise<unknown>>();

export class LocalProjectContentStore {
  constructor(
    private readonly projects: LocalProjectStore,
    private readonly rootDir: string,
    private readonly io: LocalContentFs = nodeFs,
    private readonly createId: () => string = () => randomUUID(),
  ) {}

  async open(projectIdInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      return this.readOrBootstrap(projectId);
    });
  }

  async recordImportedAssets(projectIdInput: unknown, assetsInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    const assets = parseImportedAssets(assetsInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const nextAssets = mergeAssets(current.assets, assets);
      if (sameAssets(current.assets, nextAssets) && (await this.exists(this.contentPath(projectId)))) {
        return current;
      }
      const next: LocalProjectContent = {
        ...current,
        revision: current.revision + 1,
        assets: nextAssets,
      };
      await this.commit(
        projectId,
        current,
        next,
        {
          commandType: 'RecordLocalAssets',
          payload: { assetIds: assets.map((asset) => asset.id) },
          inverse: { type: 'RemoveLocalAssets', payload: { assetIds: assets.map((asset) => asset.id) } },
        },
        { kind: 'none' },
      );
      return this.readValidContent(projectId);
    });
  }

  async addClip(projectIdInput: unknown, payloadInput: unknown): Promise<LocalAddClipResult> {
    const projectId = assertLocalProjectId(projectIdInput);
    const payload = parseAddClipPayload(payloadInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const applied = applyAddClip(current, payload, this.createId);
      await this.commit(
        projectId,
        current,
        applied.content,
        {
          commandType: 'AddClip',
          payload: { ...(payload as unknown as Record<string, unknown>), clipId: applied.clipId },
          inverse: { type: 'RemoveClip', payload: { clipId: applied.clipId } },
        },
        { kind: 'edit' },
      );
      const content = await this.readValidContent(projectId);
      return { content, clipId: applied.clipId, revision: content.revision };
    });
  }

  async moveClip(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'MoveClip', payloadInput, parseMoveClipPayload, (current, payload) =>
      applyLinkedMove(current, payload, applyMoveClip),
    );
  }

  async trimClip(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'TrimClip', payloadInput, parseTrimClipPayload, (current, payload) =>
      applyLinkedTrim(current, payload, applyTrimClip),
    );
  }

  async splitClip(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    const payload = parseSplitClipPayload(payloadInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const applied = applyLinkedSplit(current, payload, this.createId, applySplitClip);
      await this.commit(
        projectId,
        current,
        applied.content,
        {
          commandType: 'SplitClip',
          payload: {
            ...payload,
            rightClipId: applied.rightClipId,
            ...(applied.rightGroupId
              ? { partnerRightClipIds: applied.partnerRightClipIds, rightGroupId: applied.rightGroupId }
              : {}),
          } as unknown as Record<string, unknown>,
          inverse: applied.inverse,
        },
        { kind: 'edit' },
      );
      return this.readValidContent(projectId);
    });
  }

  async removeClip(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'RemoveClip', payloadInput, parseRemoveClipPayload, (current, payload) =>
      applyLinkedRemove(current, payload, applyRemoveClip),
    );
  }

  async addTrack(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    const payload = parseAddTrackPayload(payloadInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const applied = applyAddTrack(current, payload, this.createId);
      await this.commit(
        projectId,
        current,
        applied.content,
        { commandType: 'AddTrack', payload: { ...payload, trackId: applied.trackId }, inverse: applied.inverse },
        { kind: 'edit' },
      );
      return this.readValidContent(projectId);
    });
  }

  async renameTrack(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'RenameTrack', payloadInput, parseRenameTrackPayload, applyRenameTrack);
  }

  async reorderTracks(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'ReorderTracks', payloadInput, parseReorderTracksPayload, applyReorderTracks);
  }

  async removeTrack(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'RemoveTrack', payloadInput, parseRemoveTrackPayload, applyRemoveTrack);
  }

  async linkClips(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    const payload = parseLinkClipsPayload(payloadInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const applied = applyLinkClips(current, payload, this.createId);
      await this.commit(
        projectId,
        current,
        applied.content,
        { commandType: 'LinkClips', payload: { ...payload, groupId: applied.groupId }, inverse: applied.inverse },
        { kind: 'edit' },
      );
      return this.readValidContent(projectId);
    });
  }

  async unlinkClips(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'UnlinkClips', payloadInput, parseUnlinkClipsPayload, applyUnlinkClips);
  }

  async repairLinks(projectIdInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const applied = applyRepairLinks(current);
      await this.commit(
        projectId,
        current,
        applied.content,
        { commandType: 'RepairLinks', payload: {}, inverse: applied.inverse },
        { kind: 'edit' },
      );
      return this.readValidContent(projectId);
    });
  }

  async undo(projectIdInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const journal = await this.readCombinedJournal(projectId);
      const operationId = journal.undoStack.at(-1);
      if (!operationId) throw new LocalProjectError('There is nothing to undo.', 'INVALID_INPUT');
      const operation = journal.operations.find((item) => item.id === operationId && item.status === 'committed');
      if (!operation?.inverse) throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
      const next = applyInverse(current, operation.inverse, this.createId);
      next.revision = current.revision + 1;
      await this.commit(
        projectId,
        current,
        next,
        {
          commandType: 'Undo',
          payload: { operationId },
          inverse: { type: operation.commandType, payload: operation.payload },
        },
        { kind: 'undo', operationId },
      );
      return this.readValidContent(projectId);
    });
  }

  async redo(projectIdInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const journal = await this.readCombinedJournal(projectId);
      const operationId = journal.redoStack.at(-1);
      if (!operationId) throw new LocalProjectError('There is nothing to redo.', 'INVALID_INPUT');
      const operation = journal.operations.find((item) => item.id === operationId && item.status === 'committed');
      if (!operation) throw new LocalProjectError('The latest undone edit cannot be redone.', 'INVALID_INPUT');
      const next = reapplyOperation(current, operation, this.createId);
      next.revision = current.revision + 1;
      await this.commit(
        projectId,
        current,
        next,
        {
          commandType: 'Redo',
          payload: { operationId },
          inverse: operation.inverse,
        },
        { kind: 'redo', operationId },
      );
      return this.readValidContent(projectId);
    });
  }

  async history(projectIdInput: unknown): Promise<LocalHistoryView> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const content = await this.readOrBootstrap(projectId);
      const journal = await this.readCombinedJournal(projectId);
      return {
        canUndo: journal.undoStack.length > 0,
        canRedo: journal.redoStack.length > 0,
        undoCount: journal.undoStack.length,
        redoCount: journal.redoStack.length,
        revision: content.revision,
        retentionPolicy: LOCAL_HISTORY_RETENTION_POLICY,
      };
    });
  }

  private async applyEdit<T>(
    projectIdInput: unknown,
    commandType: LocalJournalCommandType,
    payloadInput: unknown,
    parse: (value: unknown) => T,
    apply: (current: LocalProjectContent, payload: T) => { content: LocalProjectContent; inverse: Record<string, unknown> },
  ): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    const payload = parse(payloadInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const applied = apply(current, payload);
      await this.commit(
        projectId,
        current,
        applied.content,
        {
          commandType,
          payload: payload as unknown as Record<string, unknown>,
          inverse: applied.inverse,
        },
        { kind: 'edit' },
      );
      return this.readValidContent(projectId);
    });
  }

  async checkpoint(projectIdInput: unknown): Promise<LocalProjectCheckpoint> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const content = await this.readOrBootstrap(projectId);
      const combined = await this.readCombinedJournal(projectId);
      if (combined.operations.some((operation) => operation.status !== 'committed')) {
        throw new LocalProjectError('The local journal still has an unfinished edit and was not checkpointed.', 'WRITE_FAILED');
      }
      const checkpoint: LocalProjectCheckpoint = {
        schemaVersion: 1,
        projectId,
        id: this.createId(),
        status: 'complete',
        createdAt: new Date().toISOString(),
        contentRevision: content.revision,
        content,
        operations: combined.operations.filter((operation) => operation.status === 'committed'),
        undoStack: [...combined.undoStack],
        redoStack: [...combined.redoStack],
      };
      const previousCheckpoint = (await this.exists(this.checkpointPath(projectId)))
        ? await this.io.readFile(this.checkpointPath(projectId), 'utf8')
        : null;
      const previousJournal = (await this.exists(this.journalPath(projectId)))
        ? await this.io.readFile(this.journalPath(projectId), 'utf8')
        : null;
      try {
        if (previousCheckpoint != null) {
          try {
            parseCheckpoint(previousCheckpoint, projectId);
            await this.io.writeSynced(this.previousCheckpointPath(projectId), previousCheckpoint);
          } catch {
            // A corrupt leftover checkpoint is replaced only when the live journal is still complete.
          }
        }
        await this.writePendingCheckpoint(projectId, checkpoint);
        parseCheckpoint(await this.io.readFile(this.pendingCheckpointPath(projectId), 'utf8'), projectId);
        await this.writeCheckpoint(projectId, checkpoint);
        await this.writeJournal(projectId, {
          schemaVersion: 1,
          projectId,
          checkpointId: checkpoint.id,
          operations: [],
          undoStack: checkpoint.undoStack,
          redoStack: checkpoint.redoStack,
        });
        await this.io.rm(this.pendingCheckpointPath(projectId), { force: true }).catch(() => undefined);
        await this.io.rm(this.previousCheckpointPath(projectId), { force: true }).catch(() => undefined);
        return parseCheckpoint(await this.io.readFile(this.checkpointPath(projectId), 'utf8'), projectId);
      } catch (error) {
        if (previousCheckpoint != null) {
          await this.io.writeSynced(this.checkpointPath(projectId), previousCheckpoint).catch(() => undefined);
        } else if (await this.exists(this.checkpointPath(projectId))) {
          const live = await this.io.readFile(this.checkpointPath(projectId), 'utf8').catch(() => null);
          if (live) {
            try {
              parseCheckpoint(live, projectId);
            } catch {
              await this.io.rm(this.checkpointPath(projectId), { force: true }).catch(() => undefined);
            }
          }
        }
        if (previousJournal != null) await this.io.writeSynced(this.journalPath(projectId), previousJournal).catch(() => undefined);
        await this.io.rm(this.pendingCheckpointPath(projectId), { force: true }).catch(() => undefined);
        await this.io.rm(this.previousCheckpointPath(projectId), { force: true }).catch(() => undefined);
        if (error instanceof LocalProjectError) throw error;
        throw new LocalProjectError('The local checkpoint could not be saved. The previous state was preserved.', 'WRITE_FAILED');
      }
    });
  }

  async recover(projectIdInput: unknown): Promise<LocalProjectContent | null> {
    const projectId = assertLocalProjectId(projectIdInput);
    await this.recoverCheckpoint(projectId);
    const journal = await this.readJournalIfPresent(projectId);
    if (!journal) {
      const checkpoint = await this.readCheckpointIfValid(projectId);
      if (!(await this.exists(this.contentPath(projectId))) && checkpoint) {
        await this.writeContent(projectId, checkpoint.content);
        return checkpoint.content;
      }
      return (await this.exists(this.contentPath(projectId))) ? this.readValidContent(projectId) : null;
    }

    let content = (await this.exists(this.contentPath(projectId))) ? await this.readValidContent(projectId) : null;
    if (!content) {
      const checkpoint = await this.readCheckpointIfValid(projectId);
      if (checkpoint && journal.checkpointId === checkpoint.id) {
        await this.writeContent(projectId, checkpoint.content);
        content = checkpoint.content;
      }
    }
    let changed = false;
    for (const operation of journal.operations) {
      if (operation.status !== 'staged') continue;
      if (content && content.revision === operation.revision) {
        operation.status = 'committed';
        changed = true;
        continue;
      }
      const baseRevision = content?.revision ?? 0;
      if (baseRevision !== operation.baseRevision) {
        throw new LocalProjectError('This local project has an interrupted edit that could not be recovered safely. Files were left unchanged.', 'WRITE_FAILED');
      }
      parseContent(JSON.stringify(operation.nextContent), projectId);
      await this.writeContent(projectId, operation.nextContent);
      content = operation.nextContent;
      operation.status = 'committed';
      changed = true;
    }
    if (changed) {
      applyRecoveredHistory(journal);
      await this.writeJournal(projectId, journal);
    }
    return content;
  }

  private async commit(
    projectId: string,
    current: LocalProjectContent,
    next: LocalProjectContent,
    operation: Pick<LocalJournalOperation, 'commandType' | 'payload' | 'inverse'>,
    history: HistoryChange,
  ): Promise<void> {
    parseContent(JSON.stringify(next), projectId);
    const journal = (await this.readJournalIfPresent(projectId)) ?? emptyJournal(projectId);
    const staged: LocalJournalOperation = {
      id: this.createId(),
      status: 'staged',
      commandType: operation.commandType,
      payload: operation.payload,
      inverse: operation.inverse,
      baseRevision: current.revision,
      revision: next.revision,
      nextContent: next,
    };
    const previousJournal = structuredClone(journal);
    journal.operations.push(staged);
    try {
      await this.writeJournal(projectId, journal);
      await this.writeContent(projectId, next);
      staged.status = 'committed';
      applyHistoryChange(journal, staged.id, history);
      await this.writeJournal(projectId, journal);
    } catch (error) {
      await this.writeJournal(projectId, previousJournal).catch(() => undefined);
      if (await this.exists(this.contentPath(projectId))) {
        const live = await this.io.readFile(this.contentPath(projectId), 'utf8').catch(() => null);
        if (live && current.revision > 0) {
          const parsed = safeParseContent(live, projectId);
          if (!parsed || parsed.revision !== current.revision) {
            await this.writeContent(projectId, current).catch(() => undefined);
          }
        } else if (current.revision === 0 && live) {
          await this.io.rm(this.contentPath(projectId), { force: true }).catch(() => undefined);
        }
      }
      if (error instanceof LocalProjectError) throw error;
      throw new LocalProjectError('The local edit could not be saved. The previous content was preserved.', 'WRITE_FAILED');
    }
  }

  private async readOrBootstrap(projectId: string): Promise<LocalProjectContent> {
    if (!(await this.exists(this.contentPath(projectId)))) return emptyContent(projectId, this.createId);
    return this.readValidContent(projectId);
  }

  private async readValidContent(projectId: string): Promise<LocalProjectContent> {
    return parseContent(await this.io.readFile(this.contentPath(projectId), 'utf8'), projectId);
  }

  private async readJournalIfPresent(projectId: string): Promise<LocalProjectJournal | null> {
    const path = this.journalPath(projectId);
    if (!(await this.exists(path))) return null;
    return parseJournal(await this.io.readFile(path, 'utf8'), projectId);
  }

  private async readCombinedJournal(projectId: string): Promise<LocalProjectJournal> {
    const live = (await this.readJournalIfPresent(projectId)) ?? emptyJournal(projectId);
    if (!live.checkpointId) return live;
    const checkpoint = await this.readRequiredCheckpoint(projectId, live.checkpointId);
    const operations = [...checkpoint.operations, ...live.operations];
    parseStack(live.undoStack, operations);
    parseStack(live.redoStack, operations);
    return {
      schemaVersion: 1,
      projectId,
      checkpointId: live.checkpointId,
      operations,
      undoStack: live.undoStack,
      redoStack: live.redoStack,
    };
  }

  private async recoverCheckpoint(projectId: string): Promise<void> {
    const pendingPath = this.pendingCheckpointPath(projectId);
    if (await this.exists(pendingPath)) {
      // Pending checkpoints are never adopted, even when they parse as complete.
      await this.io.rm(pendingPath, { force: true }).catch(() => undefined);
    }

    const journal = await this.readJournalIfPresent(projectId).catch(() => null);
    const current = await this.readCheckpointIfValid(projectId);
    const previous = await this.readPreviousCheckpointIfValid(projectId);

    if (!journal?.checkpointId) {
      if (await this.exists(this.checkpointPath(projectId))) {
        const raw = await this.io.readFile(this.checkpointPath(projectId), 'utf8');
        try {
          parseCheckpoint(raw, projectId);
        } catch {
          // Journal is still complete, so a corrupt checkpoint is not authoritative.
        }
      }
      return;
    }

    if (current && current.id === journal.checkpointId) {
      await this.io.rm(this.previousCheckpointPath(projectId), { force: true }).catch(() => undefined);
      return;
    }

    if (previous && previous.id === journal.checkpointId) {
      await this.writeCheckpoint(projectId, previous);
      return;
    }

    let content: LocalProjectContent | null = null;
    if (await this.exists(this.contentPath(projectId))) {
      try {
        content = await this.readValidContent(projectId);
      } catch {
        content = null;
      }
      if (!content) {
        throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
      }
    }
    if (current && this.canAdoptSuccessorCheckpoint(journal, current, content)) {
      await this.writeJournal(projectId, {
        schemaVersion: 1,
        projectId,
        checkpointId: current.id,
        operations: [],
        undoStack: current.undoStack,
        redoStack: current.redoStack,
      });
      await this.io.rm(this.previousCheckpointPath(projectId), { force: true }).catch(() => undefined);
      return;
    }

    if (!(await this.exists(this.checkpointPath(projectId)))) {
      throw new LocalProjectError('This local project checkpoint is missing and the compacted journal was left unchanged.', 'CORRUPT');
    }
    parseCheckpoint(await this.io.readFile(this.checkpointPath(projectId), 'utf8'), projectId);
    throw new LocalProjectError('This local project checkpoint does not match the journal and was left unchanged.', 'CORRUPT');
  }

  private canAdoptSuccessorCheckpoint(
    journal: LocalProjectJournal,
    checkpoint: LocalProjectCheckpoint,
    content: LocalProjectContent | null,
  ): boolean {
    if (content && content.revision !== checkpoint.contentRevision) return false;
    if (journal.undoStack.join('\0') !== checkpoint.undoStack.join('\0')) return false;
    if (journal.redoStack.join('\0') !== checkpoint.redoStack.join('\0')) return false;
    const checkpointIds = new Set(checkpoint.operations.map((operation) => operation.id));
    return journal.operations.every((operation) => checkpointIds.has(operation.id));
  }

  private async readPreviousCheckpointIfValid(projectId: string): Promise<LocalProjectCheckpoint | null> {
    if (!(await this.exists(this.previousCheckpointPath(projectId)))) return null;
    try {
      return parseCheckpoint(await this.io.readFile(this.previousCheckpointPath(projectId), 'utf8'), projectId);
    } catch {
      return null;
    }
  }

  private async readCheckpointIfValid(projectId: string): Promise<LocalProjectCheckpoint | null> {
    if (!(await this.exists(this.checkpointPath(projectId)))) return null;
    try {
      return parseCheckpoint(await this.io.readFile(this.checkpointPath(projectId), 'utf8'), projectId);
    } catch {
      return null;
    }
  }

  private async readRequiredCheckpoint(projectId: string, checkpointId: string): Promise<LocalProjectCheckpoint> {
    if (!(await this.exists(this.checkpointPath(projectId)))) {
      throw new LocalProjectError('This local project checkpoint is missing and the compacted journal was left unchanged.', 'CORRUPT');
    }
    const checkpoint = parseCheckpoint(await this.io.readFile(this.checkpointPath(projectId), 'utf8'), projectId);
    if (checkpoint.id !== checkpointId) {
      throw new LocalProjectError('This local project checkpoint does not match the journal and was left unchanged.', 'CORRUPT');
    }
    return checkpoint;
  }

  private async writePendingCheckpoint(projectId: string, checkpoint: LocalProjectCheckpoint): Promise<void> {
    await this.io.writeSynced(this.pendingCheckpointPath(projectId), `${JSON.stringify(checkpoint, null, 2)}\n`);
  }

  private async writeCheckpoint(projectId: string, checkpoint: LocalProjectCheckpoint): Promise<void> {
    parseCheckpoint(JSON.stringify(checkpoint), projectId);
    await this.replaceFile(this.projectDir(projectId), 'checkpoint.json', `${JSON.stringify(checkpoint, null, 2)}\n`, (raw) => parseCheckpoint(raw, projectId));
  }

  private async writeContent(projectId: string, content: LocalProjectContent): Promise<void> {
    await this.replaceFile(this.projectDir(projectId), 'content.json', `${JSON.stringify(content, null, 2)}\n`, (raw) => parseContent(raw, projectId));
  }

  private async writeJournal(projectId: string, journal: LocalProjectJournal): Promise<void> {
    parseJournal(JSON.stringify(journal), projectId);
    await this.replaceFile(this.projectDir(projectId), 'journal.json', `${JSON.stringify(journal, null, 2)}\n`, (raw) => parseJournal(raw, projectId));
  }

  private async replaceFile(dir: string, name: string, payload: string, validate: (raw: string) => unknown): Promise<void> {
    const target = join(dir, name);
    const tempPath = join(dir, `${name}.${randomUUID()}.tmp`);
    const backupPath = join(dir, `${name}.${randomUUID()}.bak`);
    await this.io.writeSynced(tempPath, payload);
    validate(await this.io.readFile(tempPath, 'utf8'));
    try {
      await this.replaceAtomically(tempPath, target, backupPath);
      await this.io.syncDir(dir);
    } catch (error) {
      await this.io.rm(tempPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  private async replaceAtomically(tempPath: string, target: string, backupPath: string): Promise<void> {
    try {
      await this.io.rename(tempPath, target);
      return;
    } catch {
      // Windows cannot always rename over an existing file.
    }
    if (await this.exists(target)) await this.io.rename(target, backupPath);
    try {
      await this.io.rename(tempPath, target);
    } catch (error) {
      if (await this.exists(backupPath)) await this.io.rename(backupPath, target);
      throw error;
    }
    await this.io.rm(backupPath, { force: true }).catch(() => undefined);
  }

  private serial<T>(projectId: string, work: () => Promise<T>): Promise<T> {
    const key = resolve(this.projectDir(projectId));
    const next = (projectQueues.get(key) ?? Promise.resolve()).then(work, work);
    projectQueues.set(
      key,
      next.then(
        () => undefined,
        () => undefined,
      ),
    );
    return next;
  }

  private projectDir(projectId: string): string {
    const root = resolve(this.rootDir);
    const dir = resolve(root, projectId);
    if (dir !== root && !dir.startsWith(root.endsWith(sep) ? root : `${root}${sep}`)) {
      throw new LocalProjectError('Invalid local project id', 'INVALID_INPUT');
    }
    return dir;
  }

  private contentPath(projectId: string): string {
    return join(this.projectDir(projectId), 'content.json');
  }

  private journalPath(projectId: string): string {
    return join(this.projectDir(projectId), 'journal.json');
  }

  private checkpointPath(projectId: string): string {
    return join(this.projectDir(projectId), 'checkpoint.json');
  }

  private pendingCheckpointPath(projectId: string): string {
    return join(this.projectDir(projectId), 'checkpoint.pending.json');
  }

  private previousCheckpointPath(projectId: string): string {
    return join(this.projectDir(projectId), 'checkpoint.prev.json');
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

export function emptyContent(projectId: string, createId: () => string = () => randomUUID()): LocalProjectContent {
  return {
    schemaVersion: 1,
    projectId,
    revision: 0,
    composition: {
      id: createId(),
      name: 'Main',
      frameRate: DEFAULT_COMPOSITION_FPS,
      width: 1920,
      height: 1080,
      tracks: [
        emptyTrack(createId(), 'VIDEO', 'PRIMARY_VIDEO', 'V1', 0),
        emptyTrack(createId(), 'AUDIO', 'PRIMARY_AUDIO', 'A1', 1),
        emptyTrack(createId(), 'VIDEO', 'BROLL', 'V2 · B-roll', 2),
      ],
    },
    assets: [],
    linkGroups: [],
  };
}

function emptyTrack(id: string, kind: TrackKind, role: TrackRole, name: string, sortIndex: number): TrackView {
  return { id, kind, role, name, sortIndex, muted: false, locked: false, clips: [] };
}

function emptyJournal(projectId: string): LocalProjectJournal {
  return { schemaVersion: 1, projectId, checkpointId: null, operations: [], undoStack: [], redoStack: [] };
}

type HistoryChange =
  | { kind: 'none' }
  | { kind: 'edit' }
  | { kind: 'undo'; operationId: string }
  | { kind: 'redo'; operationId: string };

function applyHistoryChange(journal: LocalProjectJournal, stagedId: string, history: HistoryChange): void {
  if (history.kind === 'none') return;
  if (history.kind === 'edit') {
    journal.undoStack.push(stagedId);
    journal.redoStack = [];
    return;
  }
  if (history.kind === 'undo') {
    if (journal.undoStack.at(-1) !== history.operationId) {
      throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
    }
    journal.undoStack.pop();
    journal.redoStack.push(history.operationId);
    return;
  }
  if (journal.redoStack.at(-1) !== history.operationId) {
    throw new LocalProjectError('The latest undone edit cannot be redone.', 'INVALID_INPUT');
  }
  journal.redoStack.pop();
  journal.undoStack.push(history.operationId);
}

function applyRecoveredHistory(journal: LocalProjectJournal): void {
  for (const operation of journal.operations) {
    if (operation.status !== 'committed') continue;
    if (operation.commandType === 'Undo') {
      const operationId = typeof operation.payload.operationId === 'string' ? operation.payload.operationId.toLowerCase() : null;
      if (!operationId) continue;
      if (journal.undoStack.at(-1) === operationId) {
        journal.undoStack.pop();
        if (!journal.redoStack.includes(operationId)) journal.redoStack.push(operationId);
      }
      continue;
    }
    if (operation.commandType === 'Redo') {
      const operationId = typeof operation.payload.operationId === 'string' ? operation.payload.operationId.toLowerCase() : null;
      if (!operationId) continue;
      if (journal.redoStack.at(-1) === operationId) {
        journal.redoStack.pop();
        if (!journal.undoStack.includes(operationId)) journal.undoStack.push(operationId);
      }
      continue;
    }
    if (!UNDOABLE_COMMANDS.includes(operation.commandType)) continue;
    if (!journal.undoStack.includes(operation.id) && !journal.redoStack.includes(operation.id)) {
      journal.undoStack.push(operation.id);
      journal.redoStack = [];
    }
  }
}

export function parseAddClipPayload(value: unknown): CommandPayload<'AddClip'> {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid AddClip payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  const assetId = assertUuid(record.assetId, 'Invalid asset id');
  const trackKind = record.trackKind === undefined ? 'VIDEO' : record.trackKind;
  if (trackKind !== 'VIDEO' && trackKind !== 'AUDIO') throw new LocalProjectError('Invalid track type', 'INVALID_INPUT');
  const payload: CommandPayload<'AddClip'> = { assetId, trackKind };
  if (record.trackRole !== undefined) {
    if (!isTrackRole(record.trackRole)) throw new LocalProjectError('Invalid track identity', 'INVALID_INPUT');
    payload.trackRole = record.trackRole;
  }
  if (record.start !== undefined) payload.start = parseRational(record.start, 'Invalid timeline position');
  if (record.duration !== undefined) payload.duration = parseRational(record.duration, 'Invalid clip duration');
  if (record.inPoint !== undefined) payload.inPoint = parseRational(record.inPoint, 'Invalid clip in point');
  if (record.outPoint !== undefined) payload.outPoint = parseRational(record.outPoint, 'Invalid clip out point');
  if (payload.start && payload.start.numerator < 0) throw new LocalProjectError('Invalid timeline position', 'INVALID_INPUT');
  if (payload.duration && compareRational(payload.duration, { numerator: 0, denominator: 1 }) <= 0) {
    throw new LocalProjectError('Clip duration must be greater than zero', 'INVALID_INPUT');
  }
  return payload;
}

export function applyAddClip(
  current: LocalProjectContent,
  payload: CommandPayload<'AddClip'>,
  createId: () => string,
  clipIdInput?: string,
): { content: LocalProjectContent; clipId: string } {
  const asset = current.assets.find((item) => item.id === payload.assetId);
  if (!asset) throw new LocalProjectError('That local media is not in this project.', 'NOT_FOUND');
  if (asset.kind !== 'VIDEO' && asset.kind !== 'AUDIO' && asset.kind !== 'IMAGE') {
    throw new LocalProjectError('Unsupported media type', 'INVALID_INPUT');
  }
  const track = payload.trackRole
    ? current.composition.tracks.find((item) => item.role === payload.trackRole)
    : current.composition.tracks.find((item) => item.kind === payload.trackKind);
  if (!track) throw new LocalProjectError('That track was not found.', 'NOT_FOUND');
  if (track.kind !== payload.trackKind) throw new LocalProjectError(`${payload.trackRole} is not a ${payload.trackKind} track`, 'INVALID_INPUT');
  if (track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  if (asset.kind === 'AUDIO' && track.kind !== 'AUDIO') throw new LocalProjectError('Audio media must be placed on an audio track', 'INVALID_INPUT');
  if (asset.kind !== 'AUDIO' && track.kind !== 'VIDEO') throw new LocalProjectError('Video and image media must be placed on a video track', 'INVALID_INPUT');

  const duration = payload.duration ?? durationForAsset(asset);
  const start = payload.start ?? trackEnd(track);
  const clipId = assertUuid(clipIdInput ?? createId(), 'Invalid clip id');
  if (current.composition.tracks.some((item) => item.clips.some((clip) => clip.id === clipId))) {
    throw new LocalProjectError('A clip with this id already exists.', 'DUPLICATE');
  }
  const clip: ClipView = {
    id: clipId,
    trackId: track.id,
    assetId: asset.id,
    linkedClipId: null,
    sortIndex: track.clips.length === 0 ? 0 : Math.max(...track.clips.map((item) => item.sortIndex)) + 1,
    start,
    duration,
    inPoint: payload.inPoint ?? { numerator: 0, denominator: 1 },
    outPoint: payload.outPoint ?? null,
    label: asset.fileName,
    effects: null,
  };
  const composition: CompositionView = {
    ...current.composition,
    tracks: current.composition.tracks.map((item) => (item.id === track.id ? { ...item, clips: [...item.clips, clip] } : item)),
  };
  return {
    clipId,
    content: { ...current, revision: current.revision + 1, composition },
  };
}

function durationForAsset(asset: LocalContentAsset): RationalTime {
  if (asset.kind === 'IMAGE') return DEFAULT_STILL_DURATION;
  if (asset.durationSeconds == null || !(asset.durationSeconds > 0)) {
    throw new LocalProjectError('This media has no valid duration and cannot be added to the timeline.', 'INVALID_INPUT');
  }
  return rationalSeconds(asset.durationSeconds);
}

function trackEnd(track: TrackView): RationalTime {
  let end: RationalTime = { numerator: 0, denominator: 1 };
  for (const clip of track.clips) {
    const clipEnd = addRational(clip.start, clip.duration);
    if (compareRational(clipEnd, end) > 0) end = clipEnd;
  }
  return end;
}

function parseImportedAssets(value: unknown): LocalContentAsset[] {
  if (!Array.isArray(value)) throw new LocalProjectError('Invalid local media list', 'INVALID_INPUT');
  return value.map((item) => parseAsset(item));
}

function mergeAssets(current: LocalContentAsset[], incoming: LocalContentAsset[]): LocalContentAsset[] {
  const next = [...current];
  for (const asset of incoming) {
    const index = next.findIndex((item) => item.id === asset.id);
    if (index >= 0) next[index] = asset;
    else next.push(asset);
  }
  return next;
}

function sameAssets(a: LocalContentAsset[], b: LocalContentAsset[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function parseContent(raw: string, expectedProjectId: string): LocalProjectContent {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!parsed || typeof parsed !== 'object') throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
  const record = parsed as Record<string, unknown>;
  if (record.schemaVersion !== LOCAL_CONTENT_SCHEMA_VERSION) {
    throw new LocalProjectError('This local project content uses an unsupported schema version and was left unchanged.', 'UNSUPPORTED');
  }
  if (typeof record.projectId !== 'string' || record.projectId.toLowerCase() !== expectedProjectId) {
    throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!Number.isInteger(record.revision) || (record.revision as number) < 0) {
    throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
  }
  const composition = parseComposition(record.composition);
  const clipIds = new Set(composition.tracks.flatMap((track) => track.clips.map((clip) => clip.id)));
  return syncLinkedClipIds({
    schemaVersion: 1,
    projectId: expectedProjectId,
    revision: record.revision as number,
    composition,
    assets: Array.isArray(record.assets) ? record.assets.map(parseAsset) : invalidContent(),
    linkGroups: parseLinkGroups(record.linkGroups, clipIds),
  });
}

export function parseJournal(raw: string, expectedProjectId: string): LocalProjectJournal {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!parsed || typeof parsed !== 'object') throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  const record = parsed as Record<string, unknown>;
  if (record.schemaVersion !== LOCAL_JOURNAL_SCHEMA_VERSION) {
    throw new LocalProjectError('This local project journal uses an unsupported schema version and was left unchanged.', 'UNSUPPORTED');
  }
  if (typeof record.projectId !== 'string' || record.projectId.toLowerCase() !== expectedProjectId) {
    throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!Array.isArray(record.operations)) throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  const operations = record.operations.map((operation) => parseJournalOperation(operation, expectedProjectId));
  const checkpointId = record.checkpointId == null ? null : assertUuid(record.checkpointId, 'This local project journal is corrupt and was left unchanged.');
  const undoStack =
    record.undoStack === undefined
      ? deriveUndoStack(operations)
      : checkpointId
        ? parseStackIds(record.undoStack)
        : parseStack(record.undoStack, operations);
  const redoStack = record.redoStack === undefined ? [] : checkpointId ? parseStackIds(record.redoStack) : parseStack(record.redoStack, operations);
  return {
    schemaVersion: 1,
    projectId: expectedProjectId,
    checkpointId,
    operations,
    undoStack,
    redoStack,
  };
}

export function parseCheckpoint(raw: string, expectedProjectId: string): LocalProjectCheckpoint {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new LocalProjectError('This local project checkpoint is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!parsed || typeof parsed !== 'object') throw new LocalProjectError('This local project checkpoint is corrupt and was left unchanged.', 'CORRUPT');
  const record = parsed as Record<string, unknown>;
  if (record.schemaVersion !== LOCAL_CHECKPOINT_SCHEMA_VERSION) {
    throw new LocalProjectError('This local project checkpoint uses an unsupported schema version and was left unchanged.', 'UNSUPPORTED');
  }
  if (record.status !== 'complete') {
    throw new LocalProjectError('This local project checkpoint is incomplete and was not adopted.', 'CORRUPT');
  }
  if (typeof record.projectId !== 'string' || record.projectId.toLowerCase() !== expectedProjectId) {
    throw new LocalProjectError('This local project checkpoint is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!Number.isInteger(record.contentRevision) || (record.contentRevision as number) < 0 || typeof record.createdAt !== 'string') {
    throw new LocalProjectError('This local project checkpoint is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!Array.isArray(record.operations)) throw new LocalProjectError('This local project checkpoint is corrupt and was left unchanged.', 'CORRUPT');
  const content = parseContent(JSON.stringify(record.content), expectedProjectId);
  if (content.revision !== record.contentRevision) {
    throw new LocalProjectError('This local project checkpoint is corrupt and was left unchanged.', 'CORRUPT');
  }
  const operations = record.operations.map((operation) => parseJournalOperation(operation, expectedProjectId));
  if (operations.some((operation) => operation.status !== 'committed')) {
    throw new LocalProjectError('This local project checkpoint is corrupt and was left unchanged.', 'CORRUPT');
  }
  return {
    schemaVersion: 1,
    projectId: expectedProjectId,
    id: assertUuid(record.id, 'This local project checkpoint is corrupt and was left unchanged.'),
    status: 'complete',
    createdAt: record.createdAt,
    contentRevision: record.contentRevision as number,
    content,
    operations,
    undoStack: parseStack(record.undoStack, operations),
    redoStack: parseStack(record.redoStack ?? [], operations),
  };
}

function parseStackIds(value: unknown): string[] {
  if (!Array.isArray(value)) throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  const ids = value.map((item) => assertUuid(item, 'This local project journal is corrupt and was left unchanged.'));
  if (new Set(ids).size !== ids.length) throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  return ids;
}

function parseStack(value: unknown, operations: LocalJournalOperation[]): string[] {
  if (!Array.isArray(value)) throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  const ids = value.map((item) => assertUuid(item, 'This local project journal is corrupt and was left unchanged.'));
  if (new Set(ids).size !== ids.length) throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  for (const id of ids) {
    const operation = operations.find((item) => item.id === id);
    if (!operation || operation.status !== 'committed' || !UNDOABLE_COMMANDS.includes(operation.commandType)) {
      throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
    }
  }
  return ids;
}

function deriveUndoStack(operations: LocalJournalOperation[]): string[] {
  return operations.filter((operation) => operation.status === 'committed' && UNDOABLE_COMMANDS.includes(operation.commandType)).map((operation) => operation.id);
}

function parseJournalOperation(value: unknown, projectId: string): LocalJournalOperation {
  if (!value || typeof value !== 'object') throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  const record = value as Record<string, unknown>;
  if (record.status !== 'staged' && record.status !== 'committed') {
    throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!isJournalCommandType(record.commandType)) {
    throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!record.payload || typeof record.payload !== 'object' || !Number.isInteger(record.baseRevision) || !Number.isInteger(record.revision)) {
    throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  }
  return {
    id: assertUuid(record.id, 'This local project journal is corrupt and was left unchanged.'),
    status: record.status,
    commandType: record.commandType,
    payload: record.payload as Record<string, unknown>,
    inverse: record.inverse === null ? null : ((record.inverse && typeof record.inverse === 'object' ? record.inverse : invalidJournal()) as Record<string, unknown>),
    baseRevision: record.baseRevision as number,
    revision: record.revision as number,
    nextContent: parseContent(JSON.stringify(record.nextContent), projectId),
  };
}

function parseComposition(value: unknown): CompositionView {
  if (!value || typeof value !== 'object') invalidContent();
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.tracks) || typeof record.name !== 'string' || !Number.isInteger(record.width) || !Number.isInteger(record.height)) {
    invalidContent();
  }
  return {
    id: assertUuid(record.id, 'This local project content is corrupt and was left unchanged.'),
    name: record.name as string,
    frameRate: parseRational(record.frameRate, 'This local project content is corrupt and was left unchanged.'),
    width: record.width as number,
    height: record.height as number,
    tracks: (record.tracks as unknown[]).map(parseTrack),
  };
}

function parseTrack(value: unknown): TrackView {
  if (!value || typeof value !== 'object') invalidContent();
  const record = value as Record<string, unknown>;
  if ((record.kind !== 'VIDEO' && record.kind !== 'AUDIO') || !isTrackRole(record.role) || typeof record.name !== 'string' || !Array.isArray(record.clips)) {
    invalidContent();
  }
  return {
    id: assertUuid(record.id, 'This local project content is corrupt and was left unchanged.'),
    kind: record.kind as TrackKind,
    role: record.role as TrackRole,
    name: record.name as string,
    sortIndex: Number(record.sortIndex),
    muted: Boolean(record.muted),
    locked: Boolean(record.locked),
    clips: (record.clips as unknown[]).map(parseClip),
  };
}

function parseClip(value: unknown): ClipView {
  if (!value || typeof value !== 'object') invalidContent();
  const record = value as Record<string, unknown>;
  return {
    id: assertUuid(record.id, 'This local project content is corrupt and was left unchanged.'),
    trackId: assertUuid(record.trackId, 'This local project content is corrupt and was left unchanged.'),
    assetId: assertUuid(record.assetId, 'This local project content is corrupt and was left unchanged.'),
    linkedClipId: record.linkedClipId == null ? null : assertUuid(record.linkedClipId, 'This local project content is corrupt and was left unchanged.'),
    sortIndex: Number(record.sortIndex),
    start: parseRational(record.start, 'This local project content is corrupt and was left unchanged.'),
    duration: parseRational(record.duration, 'This local project content is corrupt and was left unchanged.'),
    inPoint: parseRational(record.inPoint, 'This local project content is corrupt and was left unchanged.'),
    outPoint: record.outPoint == null ? null : parseRational(record.outPoint, 'This local project content is corrupt and was left unchanged.'),
    label: typeof record.label === 'string' ? record.label : null,
    effects: null,
  };
}

function parseAsset(value: unknown): LocalContentAsset {
  if (!value || typeof value !== 'object') invalidContent();
  const record = value as Record<string, unknown>;
  if (record.kind !== 'VIDEO' && record.kind !== 'AUDIO' && record.kind !== 'IMAGE') invalidContent();
  if (typeof record.fileName !== 'string' || typeof record.mimeType !== 'string' || typeof record.sha256 !== 'string') invalidContent();
  return {
    id: assertUuid(record.id, 'This local project content is corrupt and was left unchanged.'),
    kind: record.kind,
    fileName: record.fileName,
    mimeType: record.mimeType,
    sha256: record.sha256,
    durationSeconds: typeof record.durationSeconds === 'number' ? record.durationSeconds : null,
    width: typeof record.width === 'number' ? record.width : null,
    height: typeof record.height === 'number' ? record.height : null,
  };
}

function parseRational(value: unknown, message: string): RationalTime {
  if (!value || typeof value !== 'object') throw new LocalProjectError(message, message.includes('corrupt') ? 'CORRUPT' : 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  if (!Number.isInteger(record.numerator) || !Number.isInteger(record.denominator) || (record.denominator as number) <= 0) {
    throw new LocalProjectError(message, message.includes('corrupt') ? 'CORRUPT' : 'INVALID_INPUT');
  }
  return { numerator: record.numerator as number, denominator: record.denominator as number };
}

function assertUuid(value: unknown, message: string): string {
  if (typeof value !== 'string' || !UUID_V4.test(value)) {
    throw new LocalProjectError(message, message.includes('corrupt') || message.includes('journal') ? 'CORRUPT' : 'INVALID_INPUT');
  }
  return value.toLowerCase();
}

function isTrackRole(value: unknown): value is TrackRole {
  return value === 'PRIMARY_VIDEO' || value === 'BROLL' || value === 'PRIMARY_AUDIO' || value === 'MUSIC' || value === 'SFX';
}

function isJournalCommandType(value: unknown): value is LocalJournalCommandType {
  return (
    value === 'AddClip' ||
    value === 'RecordLocalAssets' ||
    value === 'MoveClip' ||
    value === 'TrimClip' ||
    value === 'SplitClip' ||
    value === 'RemoveClip' ||
    value === 'AddTrack' ||
    value === 'RenameTrack' ||
    value === 'ReorderTracks' ||
    value === 'RemoveTrack' ||
    value === 'LinkClips' ||
    value === 'UnlinkClips' ||
    value === 'RepairLinks' ||
    value === 'Undo' ||
    value === 'Redo'
  );
}

function invalidContent(): never {
  throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
}

function invalidJournal(): never {
  throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
}

function safeParseContent(raw: string, projectId: string): LocalProjectContent | null {
  try {
    return parseContent(raw, projectId);
  } catch {
    return null;
  }
}

const ZERO: RationalTime = { numerator: 0, denominator: 1 };

export interface LocalMoveClipPayload {
  clipId: string;
  start: RationalTime;
  trackId?: string;
}

export interface LocalTrimClipPayload {
  clipId: string;
  start?: RationalTime;
  duration?: RationalTime;
  inPoint?: RationalTime;
  outPoint?: RationalTime | null;
}

export function parseMoveClipPayload(value: unknown): LocalMoveClipPayload {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid MoveClip payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  const payload: LocalMoveClipPayload = {
    clipId: assertUuid(record.clipId, 'Invalid clip id'),
    start: parseRational(record.start, 'Invalid timeline position'),
  };
  if (payload.start.numerator < 0) throw new LocalProjectError('Invalid timeline position', 'INVALID_INPUT');
  if (record.trackId !== undefined) payload.trackId = assertUuid(record.trackId, 'Invalid track id');
  return payload;
}

export function parseTrimClipPayload(value: unknown): LocalTrimClipPayload {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid TrimClip payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  const payload: LocalTrimClipPayload = { clipId: assertUuid(record.clipId, 'Invalid clip id') };
  if (record.start !== undefined) payload.start = parseRational(record.start, 'Invalid timeline position');
  if (record.duration !== undefined) payload.duration = parseRational(record.duration, 'Invalid clip duration');
  if (record.inPoint !== undefined) payload.inPoint = parseRational(record.inPoint, 'Invalid clip in point');
  if (record.outPoint === null) payload.outPoint = null;
  else if (record.outPoint !== undefined) payload.outPoint = parseRational(record.outPoint, 'Invalid clip out point');
  if (payload.start === undefined && payload.duration === undefined && payload.inPoint === undefined && payload.outPoint === undefined) {
    throw new LocalProjectError('Provide a trim or move field', 'INVALID_INPUT');
  }
  return payload;
}

export function parseSplitClipPayload(value: unknown): CommandPayload<'SplitClip'> {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid SplitClip payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  return {
    clipId: assertUuid(record.clipId, 'Invalid clip id'),
    at: parseRational(record.at, 'Invalid split position'),
  };
}

export function parseRemoveClipPayload(value: unknown): CommandPayload<'RemoveClip'> {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid RemoveClip payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  return { clipId: assertUuid(record.clipId, 'Invalid clip id') };
}

export function applyMoveClip(
  current: LocalProjectContent,
  payload: LocalMoveClipPayload,
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const found = findClip(current, payload.clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  if (found.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  const target = payload.trackId ? current.composition.tracks.find((track) => track.id === payload.trackId) : found.track;
  if (!target) throw new LocalProjectError('That track was not found.', 'NOT_FOUND');
  if (target.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  assertTrackCompatible(current, found.clip, target);
  const moved: ClipView = { ...found.clip, trackId: target.id, start: payload.start };
  const tracks =
    target.id === found.track.id
      ? current.composition.tracks.map((track) =>
          track.id === found.track.id ? { ...track, clips: track.clips.map((clip) => (clip.id === moved.id ? moved : clip)) } : track,
        )
      : current.composition.tracks.map((track) => {
          if (track.id === found.track.id) {
            return { ...track, clips: track.clips.filter((clip) => clip.id !== found.clip.id).map((clip, index) => ({ ...clip, sortIndex: index })) };
          }
          if (track.id === target.id) {
            const nextIndex = track.clips.length === 0 ? 0 : Math.max(...track.clips.map((clip) => clip.sortIndex)) + 1;
            return { ...track, clips: [...track.clips, { ...moved, sortIndex: nextIndex }] };
          }
          return track;
        });
  return {
    content: { ...current, revision: current.revision + 1, composition: { ...current.composition, tracks } },
    inverse: { type: 'MoveClip', payload: { clipId: found.clip.id, start: found.clip.start, trackId: found.track.id } },
  };
}

export function applyTrimClip(
  current: LocalProjectContent,
  payload: LocalTrimClipPayload,
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const found = findClip(current, payload.clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  if (found.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  const start = payload.start ?? found.clip.start;
  const inPoint = payload.inPoint ?? found.clip.inPoint;
  let duration = payload.duration ?? found.clip.duration;
  let outPoint = payload.outPoint === undefined ? found.clip.outPoint : payload.outPoint;
  if (payload.outPoint != null && payload.duration === undefined) duration = subtractRational(payload.outPoint, inPoint);
  if (payload.duration && payload.outPoint === undefined) outPoint = addRational(inPoint, duration);
  if (payload.outPoint != null && payload.duration && compareRational(payload.duration, subtractRational(payload.outPoint, inPoint)) !== 0) {
    throw new LocalProjectError('Trim duration must match the source in and out points.', 'INVALID_INPUT');
  }
  if (compareRational(start, ZERO) < 0) throw new LocalProjectError('Invalid timeline position', 'INVALID_INPUT');
  if (compareRational(duration, ZERO) <= 0) throw new LocalProjectError('Clip duration must be greater than zero', 'INVALID_INPUT');
  if (compareRational(inPoint, ZERO) < 0) throw new LocalProjectError('Invalid clip in point', 'INVALID_INPUT');
  if (outPoint && compareRational(outPoint, inPoint) <= 0) throw new LocalProjectError('Clip duration must be greater than zero', 'INVALID_INPUT');
  assertSourceBounds(current, found.clip.assetId, inPoint, duration, outPoint);
  const trimmed: ClipView = { ...found.clip, start, duration, inPoint, outPoint };
  return {
    content: replaceClip(current, trimmed),
    inverse: {
      type: 'TrimClip',
      payload: {
        clipId: found.clip.id,
        start: found.clip.start,
        duration: found.clip.duration,
        inPoint: found.clip.inPoint,
        outPoint: found.clip.outPoint,
      },
    },
  };
}

export function applySplitClip(
  current: LocalProjectContent,
  payload: CommandPayload<'SplitClip'>,
  createId: () => string,
  rightClipIdInput?: string,
): { content: LocalProjectContent; inverse: Record<string, unknown>; rightClipId: string } {
  const found = findClip(current, payload.clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  if (found.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  const end = addRational(found.clip.start, found.clip.duration);
  if (compareRational(payload.at, found.clip.start) <= 0 || compareRational(payload.at, end) >= 0) {
    throw new LocalProjectError('Split point must be inside the clip', 'INVALID_INPUT');
  }
  const leftDuration = subtractRational(payload.at, found.clip.start);
  const rightDuration = subtractRational(end, payload.at);
  if (compareRational(leftDuration, ZERO) <= 0 || compareRational(rightDuration, ZERO) <= 0) {
    throw new LocalProjectError('Split point must be inside the clip', 'INVALID_INPUT');
  }
  const rightInPoint = addRational(found.clip.inPoint, leftDuration);
  const rightClipId = assertUuid(rightClipIdInput ?? createId(), 'Invalid clip id');
  if (current.composition.tracks.some((track) => track.clips.some((clip) => clip.id === rightClipId))) {
    throw new LocalProjectError('A clip with this id already exists.', 'DUPLICATE');
  }
  const left: ClipView = { ...found.clip, duration: leftDuration, outPoint: rightInPoint };
  const right: ClipView = {
    ...found.clip,
    id: rightClipId,
    start: payload.at,
    duration: rightDuration,
    inPoint: rightInPoint,
    outPoint: found.clip.outPoint,
    sortIndex: found.clip.sortIndex + 1,
  };
  const tracks = current.composition.tracks.map((track) => {
    if (track.id !== found.track.id) return track;
    const clips = track.clips
      .flatMap((clip) => {
        if (clip.id === found.clip.id) return [left, right];
        if (clip.sortIndex > found.clip.sortIndex) return [{ ...clip, sortIndex: clip.sortIndex + 1 }];
        return [clip];
      })
      .sort((a, b) => a.sortIndex - b.sortIndex || compareRational(a.start, b.start))
      .map((clip, index) => ({ ...clip, sortIndex: index }));
    return { ...track, clips };
  });
  return {
    rightClipId,
    content: { ...current, revision: current.revision + 1, composition: { ...current.composition, tracks } },
    inverse: { type: 'UnsplitClip', payload: { leftClip: snapshotClip(found.clip), rightClipId } },
  };
}

export function applyRemoveClip(
  current: LocalProjectContent,
  payload: CommandPayload<'RemoveClip'>,
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const found = findClip(current, payload.clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  if (found.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  const tracks = current.composition.tracks.map((track) => {
    if (track.id !== found.track.id) return track;
    return { ...track, clips: track.clips.filter((clip) => clip.id !== found.clip.id).map((clip, index) => ({ ...clip, sortIndex: index })) };
  });
  return {
    content: { ...current, revision: current.revision + 1, composition: { ...current.composition, tracks } },
    inverse: { type: 'RestoreClip', payload: { clip: snapshotClip(found.clip) } },
  };
}

function applyInverse(current: LocalProjectContent, inverse: Record<string, unknown>, createId: () => string): LocalProjectContent {
  const type = inverse.type;
  const payload = inverse.payload;
  if (type === 'RemoveClip') return applyLinkedRemove(current, parseRemoveClipPayload(payload), applyRemoveClip).content;
  if (type === 'MoveClip') return applyLinkedMove(current, parseMoveClipPayload(payload), applyMoveClip).content;
  if (type === 'TrimClip') return applyLinkedTrim(current, parseTrimClipPayload(payload), applyTrimClip).content;
  if (type === 'RestoreClip') return restoreClip(current, payload);
  if (type === 'UnsplitClip') return unsplitClip(current, payload);
  if (type === 'RestoreTimeline') return restoreTimeline(current, payload);
  if (type === 'RemoveTrack') return applyRemoveTrack(current, parseRemoveTrackPayload(payload)).content;
  if (type === 'RenameTrack') return applyRenameTrack(current, parseRenameTrackPayload(payload)).content;
  if (type === 'ReorderTracks') return applyReorderTracks(current, parseReorderTracksPayload(payload)).content;
  if (type === 'UnlinkClips') return applyUnlinkClips(current, parseUnlinkClipsPayload(payload)).content;
  if (type === 'AddTrack') {
    const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
    return applyAddTrack(current, parseAddTrackPayload(record), createId).content;
  }
  if (type === 'LinkClips') {
    const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
    return applyLinkClips(current, parseLinkClipsPayload(record), createId).content;
  }
  if (type === 'AddClip') {
    const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
    return applyAddClip(current, parseAddClipPayload(record), createId, typeof record.clipId === 'string' ? record.clipId : undefined).content;
  }
  throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
}

function reapplyOperation(current: LocalProjectContent, operation: LocalJournalOperation, createId: () => string): LocalProjectContent {
  if (operation.commandType === 'AddClip') {
    const clipId = typeof operation.payload.clipId === 'string' ? operation.payload.clipId : removeClipId(operation.inverse);
    return applyAddClip(current, parseAddClipPayload(operation.payload), createId, clipId).content;
  }
  if (operation.commandType === 'MoveClip') return applyLinkedMove(current, parseMoveClipPayload(operation.payload), applyMoveClip).content;
  if (operation.commandType === 'TrimClip') return applyLinkedTrim(current, parseTrimClipPayload(operation.payload), applyTrimClip).content;
  if (operation.commandType === 'SplitClip') {
    const rightClipId = typeof operation.payload.rightClipId === 'string' ? operation.payload.rightClipId : undefined;
    const partnerRightClipIds =
      operation.payload.partnerRightClipIds && typeof operation.payload.partnerRightClipIds === 'object'
        ? (operation.payload.partnerRightClipIds as Record<string, string>)
        : undefined;
    const rightGroupId = typeof operation.payload.rightGroupId === 'string' ? operation.payload.rightGroupId : undefined;
    return applyLinkedSplit(current, parseSplitClipPayload(operation.payload), createId, applySplitClip, {
      rightClipId,
      partnerRightClipIds,
      rightGroupId,
    }).content;
  }
  if (operation.commandType === 'RemoveClip') return applyLinkedRemove(current, parseRemoveClipPayload(operation.payload), applyRemoveClip).content;
  if (operation.commandType === 'AddTrack') {
    const trackId = typeof operation.payload.trackId === 'string' ? operation.payload.trackId : undefined;
    return applyAddTrack(current, { ...parseAddTrackPayload(operation.payload), trackId }, createId).content;
  }
  if (operation.commandType === 'RenameTrack') return applyRenameTrack(current, parseRenameTrackPayload(operation.payload)).content;
  if (operation.commandType === 'ReorderTracks') return applyReorderTracks(current, parseReorderTracksPayload(operation.payload)).content;
  if (operation.commandType === 'RemoveTrack') return applyRemoveTrack(current, parseRemoveTrackPayload(operation.payload)).content;
  if (operation.commandType === 'LinkClips') {
    const groupId = typeof operation.payload.groupId === 'string' ? operation.payload.groupId : undefined;
    return applyLinkClips(current, { ...parseLinkClipsPayload(operation.payload), groupId }, createId).content;
  }
  if (operation.commandType === 'UnlinkClips') return applyUnlinkClips(current, parseUnlinkClipsPayload(operation.payload)).content;
  if (operation.commandType === 'RepairLinks') return applyRepairLinks(current).content;
  throw new LocalProjectError('The latest undone edit cannot be redone.', 'INVALID_INPUT');
}

function restoreClip(current: LocalProjectContent, payload: unknown): LocalProjectContent {
  if (!payload || typeof payload !== 'object') throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
  const clip = parseClip((payload as Record<string, unknown>).clip);
  if (current.composition.tracks.some((track) => track.clips.some((item) => item.id === clip.id))) {
    throw new LocalProjectError('A clip with this id already exists.', 'DUPLICATE');
  }
  const track = current.composition.tracks.find((item) => item.id === clip.trackId);
  if (!track) throw new LocalProjectError('That track was not found.', 'NOT_FOUND');
  const clips = [
    ...track.clips.map((item) => (item.sortIndex >= clip.sortIndex ? { ...item, sortIndex: item.sortIndex + 1 } : item)),
    clip,
  ]
    .sort((a, b) => a.sortIndex - b.sortIndex)
    .map((item, index) => ({ ...item, sortIndex: index }));
  return {
    ...current,
    revision: current.revision + 1,
    composition: {
      ...current.composition,
      tracks: current.composition.tracks.map((item) => (item.id === track.id ? { ...item, clips } : item)),
    },
  };
}

function unsplitClip(current: LocalProjectContent, payload: unknown): LocalProjectContent {
  if (!payload || typeof payload !== 'object') throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
  const record = payload as Record<string, unknown>;
  const leftClip = parseClip(record.leftClip);
  const rightClipId = assertUuid(record.rightClipId, 'Invalid clip id');
  const withoutRight = applyRemoveClip(current, { clipId: rightClipId }).content;
  return replaceClip({ ...withoutRight, revision: current.revision }, leftClip);
}

function replaceClip(current: LocalProjectContent, clip: ClipView): LocalProjectContent {
  return {
    ...current,
    revision: current.revision + 1,
    composition: {
      ...current.composition,
      tracks: current.composition.tracks.map((track) =>
        track.id === clip.trackId ? { ...track, clips: track.clips.map((item) => (item.id === clip.id ? clip : item)) } : track,
      ),
    },
  };
}

function findClip(current: LocalProjectContent, clipId: string): { track: TrackView; clip: ClipView } | null {
  for (const track of current.composition.tracks) {
    const clip = track.clips.find((item) => item.id === clipId);
    if (clip) return { track, clip };
  }
  return null;
}

function snapshotClip(clip: ClipView): ClipView {
  return { ...clip, effects: null };
}

function assertTrackCompatible(current: LocalProjectContent, clip: ClipView, track: TrackView): void {
  const asset = current.assets.find((item) => item.id === clip.assetId);
  if (!asset) throw new LocalProjectError('That local media is not in this project.', 'NOT_FOUND');
  if (asset.kind === 'AUDIO' && track.kind !== 'AUDIO') throw new LocalProjectError('Audio media must stay on an audio track', 'INVALID_INPUT');
  if (asset.kind !== 'AUDIO' && track.kind !== 'VIDEO') throw new LocalProjectError('Video and image media must stay on a video track', 'INVALID_INPUT');
}

function assertSourceBounds(
  current: LocalProjectContent,
  assetId: string,
  inPoint: RationalTime,
  duration: RationalTime,
  outPoint: RationalTime | null,
): void {
  const asset = current.assets.find((item) => item.id === assetId);
  if (!asset) throw new LocalProjectError('That local media is not in this project.', 'NOT_FOUND');
  if (asset.durationSeconds == null || !(asset.durationSeconds > 0)) return;
  const mediaEnd = rationalSeconds(asset.durationSeconds);
  const sourceEnd = outPoint ?? addRational(inPoint, duration);
  if (compareRational(inPoint, mediaEnd) > 0 || compareRational(sourceEnd, mediaEnd) > 0) {
    throw new LocalProjectError('Trim exceeds the source media boundaries.', 'INVALID_INPUT');
  }
}

function subtractRational(a: RationalTime, b: RationalTime): RationalTime {
  return {
    numerator: a.numerator * b.denominator - b.numerator * a.denominator,
    denominator: a.denominator * b.denominator,
  };
}

function removeClipId(inverse: Record<string, unknown> | null): string | undefined {
  if (!inverse || inverse.type !== 'RemoveClip' || !inverse.payload || typeof inverse.payload !== 'object') return undefined;
  const clipId = (inverse.payload as Record<string, unknown>).clipId;
  return typeof clipId === 'string' ? clipId : undefined;
}
