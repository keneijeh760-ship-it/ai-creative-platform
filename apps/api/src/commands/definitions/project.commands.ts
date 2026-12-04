import { Injectable } from '@nestjs/common';
import type { CommandPayload } from '@acp/contracts';
import { type AppliedCommand, type CommandContext, type CommandDefinition, LOW_RISK } from '../command.types';

@Injectable()
export class UpdateProjectMetadataCommand implements CommandDefinition<'UpdateProjectMetadata'> {
  readonly type = 'UpdateProjectMetadata' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.manage' as const;
  readonly requiresLease = true;

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'UpdateProjectMetadata'>): Promise<AppliedCommand> {
    const before = { name: ctx.project.name, description: ctx.project.description };
    await ctx.tx.project.update({
      where: { id: ctx.project.id },
      data: { ...(p.name !== undefined && { name: p.name }), ...(p.description !== undefined && { description: p.description }) },
    });
    return {
      result: {},
      summary: p.name !== undefined && p.name !== before.name ? `Renamed project to "${p.name}"` : 'Updated project details',
      reversible: true,
      inverse: { type: 'UpdateProjectMetadata', payload: before },
    };
  }
}

@Injectable()
export class ArchiveProjectCommand implements CommandDefinition<'ArchiveProject'> {
  readonly type = 'ArchiveProject' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.manage' as const;
  readonly requiresLease = true;

  assessRisk() {
    return { level: 'MEDIUM' as const, reasons: ['Archived projects are hidden and read-only until unarchived'], requiresConfirmation: false };
  }

  async apply(ctx: CommandContext): Promise<AppliedCommand> {
    await ctx.tx.project.update({ where: { id: ctx.project.id }, data: { archivedAt: new Date() } });
    return { result: {}, summary: 'Archived project', reversible: true, inverse: { type: 'UnarchiveProject', payload: {} } };
  }
}

@Injectable()
export class UnarchiveProjectCommand implements CommandDefinition<'UnarchiveProject'> {
  readonly type = 'UnarchiveProject' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.manage' as const;
  readonly requiresLease = true;
  readonly allowOnArchived = true;

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext): Promise<AppliedCommand> {
    await ctx.tx.project.update({ where: { id: ctx.project.id }, data: { archivedAt: null } });
    return { result: {}, summary: 'Unarchived project', reversible: true, inverse: { type: 'ArchiveProject', payload: {} } };
  }
}

@Injectable()
export class UpdateBriefCommand implements CommandDefinition<'UpdateBrief'> {
  readonly type = 'UpdateBrief' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'UpdateBrief'>): Promise<AppliedCommand> {
    const existing = await ctx.tx.projectBrief.findUnique({ where: { projectId: ctx.project.id } });
    const data = {
      text: p.text,
      audience: p.audience,
      tone: p.tone,
      format: p.format,
      aspectRatio: p.aspectRatio,
      mustInclude: p.mustInclude,
      avoid: p.avoid,
      updatedById: ctx.authorityUserId,
    };
    const brief = existing
      ? await ctx.tx.projectBrief.update({ where: { projectId: ctx.project.id }, data: { ...data, version: existing.version + 1 } })
      : await ctx.tx.projectBrief.create({ data: { ...data, projectId: ctx.project.id, version: 1 } });
    return {
      result: { briefVersion: brief.version },
      summary: existing ? `Updated brief (version ${brief.version})` : 'Wrote the creative brief',
      reversible: !!existing,
      inverse: existing
        ? {
            type: 'UpdateBrief',
            payload: {
              text: existing.text,
              audience: existing.audience,
              tone: existing.tone,
              format: existing.format,
              aspectRatio: existing.aspectRatio,
              mustInclude: existing.mustInclude,
              avoid: existing.avoid,
            },
          }
        : null,
    };
  }
}
