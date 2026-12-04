import { Injectable } from '@nestjs/common';
import { ErrorCode, type LeaseView } from '@acp/contracts';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { randomToken, safeEqualHex, sha256Hex } from '../common/crypto';
import { type Db, PrismaService } from '../prisma/prisma.service';

export const LEASE_TTL_MS = 90_000;
export const LEASE_HEARTBEAT_MS = 30_000;

export interface AcquiredLease {
  leaseToken: string;
  expiresAt: string;
  heartbeatIntervalMs: number;
}

/**
 * Whole-project exclusive editing lease (one editing session per project). Other sessions are read-only.
 * Expired leases can be taken over; stale tokens are rejected.
 */
@Injectable()
export class LeasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async acquire(userId: string, projectId: string, sessionId: string): Promise<AcquiredLease> {
    return this.prisma.transact(async (tx) => {
      const access = await this.access.getProjectAccess(tx, userId, projectId);
      this.access.require(access, 'project.edit');
      await tx.$queryRaw`SELECT id FROM projects WHERE id = ${projectId}::uuid FOR UPDATE`;

      const now = new Date();
      const existing = await tx.projectEditLease.findUnique({ where: { projectId } });
      if (existing && existing.expiresAt > now && !(existing.userId === userId && existing.sessionId === sessionId)) {
        const holder = await tx.user.findUnique({ where: { id: existing.userId }, select: { displayName: true } });
        throw new AppError(ErrorCode.LEASE_HELD_BY_OTHER, 'This project is being edited in another session', {
          holderDisplayName: existing.userId === userId ? 'You (another window or device)' : (holder?.displayName ?? 'Another user'),
          expiresAt: existing.expiresAt.toISOString(),
        });
      }
      if (existing && existing.expiresAt <= now && existing.sessionId !== sessionId) {
        await this.audit.record(
          { actorUserId: userId, action: 'lease.expired_takeover', targetType: 'project', targetId: projectId, metadata: { previousUserId: existing.userId } },
          tx,
        );
      }

      const token = randomToken();
      const expiresAt = new Date(now.getTime() + LEASE_TTL_MS);
      await tx.projectEditLease.upsert({
        where: { projectId },
        create: { projectId, userId, sessionId, tokenHash: sha256Hex(token), heartbeatAt: now, expiresAt },
        update: { userId, sessionId, tokenHash: sha256Hex(token), acquiredAt: now, heartbeatAt: now, expiresAt },
      });
      return { leaseToken: token, expiresAt: expiresAt.toISOString(), heartbeatIntervalMs: LEASE_HEARTBEAT_MS };
    });
  }

  async heartbeat(userId: string, projectId: string, leaseToken: string): Promise<{ expiresAt: string }> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + LEASE_TTL_MS);
    const updated = await this.prisma.projectEditLease.updateMany({
      where: { projectId, userId, tokenHash: sha256Hex(leaseToken), expiresAt: { gt: now } },
      data: { heartbeatAt: now, expiresAt },
    });
    if (updated.count !== 1) {
      throw new AppError(ErrorCode.LEASE_REQUIRED, 'Your editing session has expired; reopen the project to continue editing');
    }
    return { expiresAt: expiresAt.toISOString() };
  }

  async release(userId: string, projectId: string, leaseToken: string): Promise<void> {
    await this.prisma.projectEditLease.deleteMany({ where: { projectId, userId, tokenHash: sha256Hex(leaseToken) } });
  }

  /** Called inside command transactions. */
  async assertValid(db: Db, projectId: string, userId: string, leaseToken: string | null): Promise<void> {
    const lease = await db.projectEditLease.findUnique({ where: { projectId } });
    const valid =
      !!leaseToken &&
      !!lease &&
      lease.userId === userId &&
      lease.expiresAt > new Date() &&
      safeEqualHex(lease.tokenHash, sha256Hex(leaseToken));
    if (!valid) {
      throw new AppError(ErrorCode.LEASE_REQUIRED, 'An active editing session is required for this change');
    }
  }

  async view(db: Db, projectId: string, userId: string, leaseToken?: string | null): Promise<LeaseView> {
    const lease = await db.projectEditLease.findUnique({ where: { projectId } });
    if (!lease || lease.expiresAt <= new Date()) {
      return { held: false, heldByMe: false, holderDisplayName: null, expiresAt: null };
    }
    const holder = await db.user.findUnique({ where: { id: lease.userId }, select: { displayName: true } });
    const heldByMe = !!leaseToken && lease.userId === userId && safeEqualHex(lease.tokenHash, sha256Hex(leaseToken));
    return { held: true, heldByMe, holderDisplayName: holder?.displayName ?? null, expiresAt: lease.expiresAt.toISOString() };
  }
}
