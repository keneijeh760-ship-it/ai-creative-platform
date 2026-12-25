import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  CommandEnvelope,
  CommandPayloads,
  type CommandResult,
  type CommandType,
  type ConfirmationDetails,
  ErrorCode,
  type ProjectPermission,
} from '@acp/contracts';
import { AccessService } from '../access/access.service';
import { AppError } from '../common/app-error';
import { parseOrThrow } from '../common/validation';
import { LeasesService } from '../leases/leases.service';
import { PrismaService, type Tx, isUniqueViolation } from '../prisma/prisma.service';
import type { Actor, CommandContext, CommandDefinition } from './command.types';
import { CommandRegistry } from './command.registry';

/**
 * The single mutation path for project state, shared by desktop, web and agents.
 * Validation, authorisation, lease, revision, risk, confirmation, application, operation log, revision increment
 * and outbox writes all happen in one transaction holding a row lock on the project.
 */
@Injectable()
export class CommandBus {
  private readonly logger = new Logger(CommandBus.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: CommandRegistry,
    private readonly access: AccessService,
    private readonly leases: LeasesService,
  ) {}

  async execute(projectId: string, rawEnvelope: unknown, actor: Actor): Promise<CommandResult> {
    const envelope = parseOrThrow(CommandEnvelope, rawEnvelope);
    const definition = this.registry.get(envelope.type);
    if (envelope.version !== definition.version) {
      throw new AppError(ErrorCode.VALIDATION_FAILED, `Unsupported version ${envelope.version} for ${envelope.type}`, {
        supportedVersion: definition.version,
      });
    }
    const payload = parseOrThrow(CommandPayloads[envelope.type], envelope.payload);

    try {
      return await this.prisma.transact((tx) => this.run(tx, projectId, envelope, payload, actor, definition));
    } catch (err) {
      // Two identical requests raced: the loser returns the winner's committed result.
      if (isUniqueViolation(err, 'idempotency_key')) {
        const replay = await this.findReplay(this.prisma, projectId, envelope.idempotencyKey, envelope.type, actor);
        if (replay) return replay;
      }
      throw err;
    }
  }

  private async run(
    tx: Tx,
    projectId: string,
    envelope: CommandEnvelope,
    payload: unknown,
    actor: Actor,
    definition: CommandDefinition,
  ): Promise<CommandResult> {
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM projects WHERE id = ${projectId}::uuid AND deleted_at IS NULL FOR UPDATE`;
    if (locked.length === 0) throw AppError.notFound('Project');

    const replay = await this.findReplay(tx, projectId, envelope.idempotencyKey, envelope.type, actor);
    if (replay) return replay;

    if (!definition.allowedActors.includes(actor.type)) {
      throw new AppError(ErrorCode.ACTOR_NOT_ALLOWED, `${envelope.type} cannot be issued by ${actor.type.toLowerCase()} actors`);
    }

    const authorityUserId = await this.resolveAuthority(tx, projectId, actor);
    const access = await this.access.getProjectAccess(tx, authorityUserId, projectId);
    this.access.require(access, definition.permission);
    const project = access.project;

    if (actor.type === 'USER') {
      if (definition.requiresLease) await this.leases.assertValid(tx, projectId, authorityUserId, envelope.leaseToken);
      if (envelope.expectedRevision !== project.revision) {
        throw new AppError(ErrorCode.REVISION_CONFLICT, 'The project changed since you last loaded it', {
          currentRevision: project.revision,
        });
      }
    }
    if (project.archivedAt && !definition.allowOnArchived) {
      throw new AppError(ErrorCode.PROJECT_ARCHIVED, 'Unarchive the project before changing it');
    }

    const ctx = {} as CommandContext;
    Object.assign(ctx, {
      tx,
      project,
      actor,
      authorityUserId,
      permissions: access.permissions as Set<ProjectPermission>,
      applyNested: (type: CommandType, nestedPayload: unknown) => this.applyNested(ctx, type, nestedPayload),
    });
    const typed = definition as CommandDefinition<CommandType>;
    const typedPayload = payload as never;

    await typed.preconditions?.(ctx, typedPayload);
    const estimatedCredits = (await typed.estimateCredits?.(ctx, typedPayload)) ?? 0;
    const risk = await typed.assessRisk(ctx, typedPayload, estimatedCredits);

    if (risk.level === 'HIGH' && actor.type !== 'USER') {
      throw new AppError(ErrorCode.ACTOR_NOT_ALLOWED, 'High-impact operations require a person to confirm them');
    }
    if (risk.requiresConfirmation && !envelope.confirmed) {
      const details: ConfirmationDetails = {
        risk: risk.level === 'LOW' ? 'MEDIUM' : risk.level,
        reasons: risk.reasons,
        estimatedCredits,
      };
      throw new AppError(ErrorCode.CONFIRMATION_REQUIRED, 'This change needs your confirmation', details);
    }

    const applied = await typed.apply(ctx, typedPayload, estimatedCredits);
    const revision = project.revision + 1;
    await tx.project.update({ where: { id: projectId }, data: { revision } });
    const operation = await tx.projectOperation.create({
      data: {
        projectId,
        revision,
        commandType: envelope.type,
        commandVersion: envelope.version,
        actorType: actor.type,
        actorUserId: actor.userId,
        agentRunId: actor.agentRunId,
        idempotencyKey: envelope.idempotencyKey,
        payload: payload as Prisma.InputJsonValue,
        result: applied.result as Prisma.InputJsonValue,
        summary: applied.summary,
        riskLevel: risk.level,
        confirmed: envelope.confirmed,
        reversible: applied.reversible,
        inverse: applied.inverse === null ? Prisma.DbNull : (applied.inverse as Prisma.InputJsonValue),
      },
    });
    for (const message of applied.outbox ?? []) {
      await tx.outboxEvent.create({ data: { type: message.type, payload: message.payload as Prisma.InputJsonValue } });
    }
    this.logger.log({ projectId, type: envelope.type, revision, actor: actor.type, risk: risk.level }, 'command applied');
    return { operationId: operation.id, revision, replayed: false, result: applied.result };
  }

  private async applyNested(ctx: CommandContext, type: CommandType, rawPayload: unknown) {
    const definition = this.registry.get(type) as CommandDefinition<CommandType>;
    if (!definition.allowedActors.includes(ctx.actor.type)) {
      throw new AppError(ErrorCode.ACTOR_NOT_ALLOWED, `${type} cannot be applied by this actor`);
    }
    if (!ctx.permissions.has(definition.permission)) {
      throw new AppError(ErrorCode.FORBIDDEN, `Missing permission: ${definition.permission}`);
    }
    const payload = parseOrThrow(CommandPayloads[type], rawPayload) as never;
    await definition.preconditions?.(ctx, payload);
    const estimatedCredits = (await definition.estimateCredits?.(ctx, payload)) ?? 0;
    const risk = await definition.assessRisk(ctx, payload, estimatedCredits);
    if (risk.level === 'HIGH') throw AppError.precondition('High-risk commands cannot be nested');
    return definition.apply(ctx, payload, estimatedCredits);
  }

  private async resolveAuthority(tx: Tx, projectId: string, actor: Actor): Promise<string> {
    if (actor.type === 'USER') {
      if (!actor.userId) throw new AppError(ErrorCode.UNAUTHENTICATED, 'Sign in required');
      return actor.userId;
    }
    if (actor.type === 'AGENT') {
      if (!actor.agentRunId) throw new AppError(ErrorCode.ACTOR_NOT_ALLOWED, 'Agent commands must reference an agent run');
      const run = await tx.agentRun.findUnique({ where: { id: actor.agentRunId } });
      if (!run || run.projectId !== projectId || run.status !== 'RUNNING') {
        throw new AppError(ErrorCode.ACTOR_NOT_ALLOWED, 'Agent run is not active for this project');
      }
      // Agents act with (at most) the authority of the person who started them; re-checked now, not at start.
      return run.requestedById;
    }
    throw new AppError(ErrorCode.ACTOR_NOT_ALLOWED, 'System commands are not exposed through the command bus yet');
  }

  private async findReplay(
    db: Tx | PrismaService,
    projectId: string,
    idempotencyKey: string,
    type: CommandType,
    actor: Actor,
  ): Promise<CommandResult | null> {
    const existing = await db.projectOperation.findUnique({
      where: { projectId_idempotencyKey: { projectId, idempotencyKey } },
    });
    if (!existing) return null;
    if (existing.commandType !== type || existing.actorType !== actor.type || existing.actorUserId !== actor.userId) {
      throw new AppError(ErrorCode.IDEMPOTENCY_MISMATCH, 'This idempotency key was already used for a different request');
    }
    return { operationId: existing.id, revision: existing.revision, replayed: true, result: existing.result };
  }
}
