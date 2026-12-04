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
import { CancelGenerationCommand, DeleteAssetCommand, GenerateImageCommand } from './definitions/generation.commands';
import {
  ArchiveProjectCommand,
  UnarchiveProjectCommand,
  UpdateBriefCommand,
  UpdateProjectMetadataCommand,
} from './definitions/project.commands';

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
];
