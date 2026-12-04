import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { type Db, PrismaService } from '../prisma/prisma.service';

export interface AuditInput {
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
}

/** Security- and governance-relevant events. Project mutations are additionally recorded in project_operations. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: AuditInput, db: Db = this.prisma): Promise<void> {
    await db.auditEvent.create({
      data: {
        actorUserId: input.actorUserId,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId ?? null,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  }
}
