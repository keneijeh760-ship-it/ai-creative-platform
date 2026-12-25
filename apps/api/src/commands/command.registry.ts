import { Injectable } from '@nestjs/common';
import { COMMAND_TYPES, type CommandType } from '@acp/contracts';
import { AppError } from '../common/app-error';
import type { CommandDefinition } from './command.types';
import {
  ApproveCreativeDirectionCommand,
  InterpretBriefCommand,
  RecordBriefInterpretationCommand,
  RejectCreativeDirectionCommand,
  UpdateCreativeDirectionCommand,
} from './definitions/creative-direction.commands';
import {
  ApplyEditProposalCommand,
  PersistLocalEditProposalCommand,
  ProposeTimelineEditsCommand,
  RecordEditProposalCommand,
} from './definitions/edit-agent.commands';
import { ExportCompositionCommand } from './definitions/export.commands';
import { CancelGenerationCommand, DeleteAssetCommand, GenerateImageCommand } from './definitions/generation.commands';
import { RegisterLocalAssetCommand, SyncMediaIndexCommand } from './definitions/local-asset.commands';
import {
  ArchiveProjectCommand,
  UnarchiveProjectCommand,
  UpdateBriefCommand,
  UpdateProjectMetadataCommand,
} from './definitions/project.commands';
import {
  AddClipCommand,
  ApplyPrimitiveCommand,
  MoveClipCommand,
  RemoveClipCommand,
  ReorderClipsCommand,
  RestoreTrackSnapshotCommand,
  RippleDeleteRangeCommand,
  SetClipEffectsCommand,
  SetJCutCommand,
  SetLCutCommand,
  SplitClipCommand,
  TrimClipCommand,
} from './definitions/timeline.commands';
import { CompleteUploadCommand } from './definitions/upload.commands';
import { UndoOperationCommand } from './definitions/undo.commands';

@Injectable()
export class CommandRegistry {
  private readonly definitions = new Map<CommandType, CommandDefinition>();

  constructor(
    updateProjectMetadata: UpdateProjectMetadataCommand,
    archiveProject: ArchiveProjectCommand,
    unarchiveProject: UnarchiveProjectCommand,
    updateBrief: UpdateBriefCommand,
    interpretBrief: InterpretBriefCommand,
    recordBriefInterpretation: RecordBriefInterpretationCommand,
    updateCreativeDirection: UpdateCreativeDirectionCommand,
    approveCreativeDirection: ApproveCreativeDirectionCommand,
    rejectCreativeDirection: RejectCreativeDirectionCommand,
    generateImage: GenerateImageCommand,
    cancelGeneration: CancelGenerationCommand,
    deleteAsset: DeleteAssetCommand,
    registerLocalAsset: RegisterLocalAssetCommand,
    syncMediaIndex: SyncMediaIndexCommand,
    completeUpload: CompleteUploadCommand,
    addClip: AddClipCommand,
    trimClip: TrimClipCommand,
    moveClip: MoveClipCommand,
    splitClip: SplitClipCommand,
    removeClip: RemoveClipCommand,
    reorderClips: ReorderClipsCommand,
    restoreTrackSnapshot: RestoreTrackSnapshotCommand,
    rippleDeleteRange: RippleDeleteRangeCommand,
    setJCut: SetJCutCommand,
    setLCut: SetLCutCommand,
    setClipEffects: SetClipEffectsCommand,
    applyPrimitive: ApplyPrimitiveCommand,
    proposeTimelineEdits: ProposeTimelineEditsCommand,
    persistLocalEditProposal: PersistLocalEditProposalCommand,
    recordEditProposal: RecordEditProposalCommand,
    applyEditProposal: ApplyEditProposalCommand,
    undoOperation: UndoOperationCommand,
    exportComposition: ExportCompositionCommand,
  ) {
    const all: CommandDefinition[] = [
      updateProjectMetadata,
      archiveProject,
      unarchiveProject,
      updateBrief,
      interpretBrief,
      recordBriefInterpretation,
      updateCreativeDirection,
      approveCreativeDirection,
      rejectCreativeDirection,
      generateImage,
      cancelGeneration,
      deleteAsset,
      registerLocalAsset,
      syncMediaIndex,
      completeUpload,
      addClip,
      trimClip,
      moveClip,
      splitClip,
      removeClip,
      reorderClips,
      restoreTrackSnapshot,
      rippleDeleteRange,
      setJCut,
      setLCut,
      setClipEffects,
      applyPrimitive,
      proposeTimelineEdits,
      persistLocalEditProposal,
      recordEditProposal,
      applyEditProposal,
      undoOperation,
      exportComposition,
    ] as CommandDefinition[];
    for (const d of all) this.definitions.set(d.type, d);
    const missing = COMMAND_TYPES.filter((t) => !this.definitions.has(t));
    if (missing.length > 0) throw new Error(`Command definitions missing for: ${missing.join(', ')}`);
  }

  get(type: CommandType): CommandDefinition {
    const def = this.definitions.get(type);
    if (!def) throw AppError.notFound(`Command ${type}`);
    return def;
  }
}

export const COMMAND_DEFINITION_PROVIDERS = [
  UpdateProjectMetadataCommand,
  ArchiveProjectCommand,
  UnarchiveProjectCommand,
  UpdateBriefCommand,
  InterpretBriefCommand,
  RecordBriefInterpretationCommand,
  UpdateCreativeDirectionCommand,
  ApproveCreativeDirectionCommand,
  RejectCreativeDirectionCommand,
  GenerateImageCommand,
  CancelGenerationCommand,
  DeleteAssetCommand,
  RegisterLocalAssetCommand,
  SyncMediaIndexCommand,
  CompleteUploadCommand,
  AddClipCommand,
  TrimClipCommand,
  MoveClipCommand,
  SplitClipCommand,
  RemoveClipCommand,
  ReorderClipsCommand,
  RestoreTrackSnapshotCommand,
  RippleDeleteRangeCommand,
  SetJCutCommand,
  SetLCutCommand,
  SetClipEffectsCommand,
  ApplyPrimitiveCommand,
  ProposeTimelineEditsCommand,
  PersistLocalEditProposalCommand,
  RecordEditProposalCommand,
  ApplyEditProposalCommand,
  UndoOperationCommand,
  ExportCompositionCommand,
];
