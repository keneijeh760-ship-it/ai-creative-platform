import type { Project } from '@prisma/client';
import type { ActorType, CommandPayload, CommandType, ProjectPermission, RiskLevel } from '@acp/contracts';
import type { Tx } from '../prisma/prisma.service';

export interface Actor {
  type: ActorType;
  /** Human user for USER actors; null for AGENT/SYSTEM. */
  userId: string | null;
  agentRunId: string | null;
}

export interface CommandContext {
  tx: Tx;
  /** Row locked FOR UPDATE for the duration of the command. */
  project: Project;
  actor: Actor;
  /** The human on whose authority the command runs (the user, or the user who started the agent run). */
  authorityUserId: string;
  permissions: Set<ProjectPermission>;
  /** Applies a validated nested command in the same transaction (used by composite edits and undo). */
  applyNested(type: CommandType, payload: unknown): Promise<AppliedCommand>;
}

export interface RiskAssessment {
  level: RiskLevel;
  reasons: string[];
  requiresConfirmation: boolean;
}

export interface OutboxMessage {
  type: string;
  payload: Record<string, unknown>;
}

export interface AppliedCommand {
  result: Record<string, unknown>;
  summary: string;
  reversible: boolean;
  /** Data required to build a compensating command; null if irreversible. */
  inverse: Record<string, unknown> | null;
  outbox?: OutboxMessage[];
}

export interface CommandDefinition<T extends CommandType = CommandType> {
  readonly type: T;
  readonly version: number;
  readonly allowedActors: readonly ActorType[];
  readonly permission: ProjectPermission;
  /** USER actors must hold the project edit lease. */
  readonly requiresLease: boolean;
  readonly allowOnArchived?: boolean;
  preconditions?(ctx: CommandContext, payload: CommandPayload<T>): Promise<void>;
  estimateCredits?(ctx: CommandContext, payload: CommandPayload<T>): Promise<number>;
  assessRisk(ctx: CommandContext, payload: CommandPayload<T>, estimatedCredits: number): Promise<RiskAssessment> | RiskAssessment;
  apply(ctx: CommandContext, payload: CommandPayload<T>, estimatedCredits: number): Promise<AppliedCommand>;
}

export const LOW_RISK: RiskAssessment = { level: 'LOW', reasons: [], requiresConfirmation: false };
