import { Injectable } from '@nestjs/common';
import { COMMAND_TYPES, type CommandPayload, type CommandType } from '@acp/contracts';
import { AppError } from '../../common/app-error';
import { type AppliedCommand, type CommandContext, type CommandDefinition } from '../command.types';

type InverseCommand = { type: CommandType; payload: unknown };

function parseInverse(value: unknown): InverseCommand[] {
  if (!value || typeof value !== 'object') throw AppError.precondition('This operation has no usable inverse');
  const record = value as Record<string, unknown>;
  if (Array.isArray(record.commands)) return record.commands.flatMap(parseInverse);
  return [record].map((candidate) => {
    if (!candidate || typeof candidate !== 'object') throw AppError.precondition('Operation inverse is malformed');
    const command = candidate as Record<string, unknown>;
    if (typeof command.type !== 'string' || !COMMAND_TYPES.includes(command.type as CommandType) || command.type === 'UndoOperation') {
      throw AppError.precondition('Operation inverse contains an unsupported command');
    }
    return { type: command.type as CommandType, payload: command.payload };
  });
}

@Injectable()
export class UndoOperationCommand implements CommandDefinition<'UndoOperation'> {
  readonly type = 'UndoOperation' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  async preconditions(ctx: CommandContext, p: CommandPayload<'UndoOperation'>): Promise<void> {
    const operation = await ctx.tx.projectOperation.findFirst({ where: { id: p.operationId, projectId: ctx.project.id } });
    if (!operation) throw AppError.notFound('Operation');
    if (!operation.reversible || !operation.inverse) throw AppError.precondition('This operation cannot be undone');
    if (operation.revision !== ctx.project.revision) {
      throw AppError.precondition('Only the latest project operation can be undone safely');
    }
    parseInverse(operation.inverse);
  }

  assessRisk() {
    return {
      level: 'MEDIUM' as const,
      reasons: ['Applies the recorded compensating changes for the latest operation'],
      requiresConfirmation: true,
    };
  }

  async apply(ctx: CommandContext, p: CommandPayload<'UndoOperation'>): Promise<AppliedCommand> {
    const operation = await ctx.tx.projectOperation.findUniqueOrThrow({ where: { id: p.operationId } });
    const commands = parseInverse(operation.inverse);
    const redo: Record<string, unknown>[] = [];
    for (const command of commands) {
      const applied = await ctx.applyNested(command.type, command.payload);
      if (!applied.inverse) throw AppError.precondition(`Undo command ${command.type} is not reversible`);
      redo.unshift(...parseInverse(applied.inverse));
    }
    return {
      result: { undoneOperationId: operation.id, commandCount: commands.length },
      summary: `Undid: ${operation.summary}`,
      reversible: true,
      inverse: { commands: redo },
    };
  }
}
