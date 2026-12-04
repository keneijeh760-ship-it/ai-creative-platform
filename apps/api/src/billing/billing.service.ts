import { Inject, Injectable } from '@nestjs/common';
import { type BillingAccount, type LedgerEntryType } from '@prisma/client';
import { ErrorCode } from '@acp/contracts';
import { AppError } from '../common/app-error';
import { ENV, type Env } from '../config/env';
import { type Tx, PrismaService } from '../prisma/prisma.service';

export interface ReserveInput {
  billingAccountId: string;
  generationId: string;
  projectId: string;
  actorUserId: string;
  amount: number;
}

export interface FinalizeInput {
  generationId: string;
  /** Credits for resources actually consumed and delivered. Must not exceed the reservation. */
  consumedCredits: number;
  description: string;
}

export interface FinalizeResult {
  settled: number;
  released: number;
  alreadyFinalized: boolean;
}

/**
 * Credit ledger. All balance changes happen inside a transaction holding a row lock on the billing account,
 * append exactly one ledger entry with a unique idempotency key, and keep cached balances non-negative
 * (also enforced by CHECK constraints). Corrections are new entries, never edits.
 */
@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async createAccountForUser(tx: Tx, userId: string): Promise<BillingAccount> {
    const account = await tx.billingAccount.create({ data: { ownerUserId: userId, planKey: 'free' } });
    await this.applyDevGrant(tx, account.id, userId);
    return account;
  }

  async createAccountForOrganization(tx: Tx, organizationId: string, actorUserId: string): Promise<BillingAccount> {
    const account = await tx.billingAccount.create({ data: { ownerOrganizationId: organizationId, planKey: 'free' } });
    await this.applyDevGrant(tx, account.id, actorUserId);
    return account;
  }

  private async applyDevGrant(tx: Tx, accountId: string, actorUserId: string): Promise<void> {
    if (this.env.NODE_ENV === 'production' || this.env.DEV_CREDIT_GRANT <= 0) return;
    await this.applyEntry(tx, {
      billingAccountId: accountId,
      type: 'DEV_GRANT',
      amount: this.env.DEV_CREDIT_GRANT,
      idempotencyKey: `dev-grant:${accountId}`,
      description: 'Development-only credit grant (not a plan allowance)',
      actorUserId,
    });
  }

  /** Reserves credits before dispatch. Throws INSUFFICIENT_CREDITS (hard limit, no overage). */
  async reserve(tx: Tx, input: ReserveInput): Promise<void> {
    if (input.amount <= 0) return;
    await tx.creditReservation.create({
      data: { billingAccountId: input.billingAccountId, generationId: input.generationId, amount: input.amount },
    });
    await this.applyEntry(tx, {
      billingAccountId: input.billingAccountId,
      type: 'RESERVE',
      amount: input.amount,
      idempotencyKey: `reserve:${input.generationId}`,
      description: 'Reserved for image generation',
      generationId: input.generationId,
      projectId: input.projectId,
      actorUserId: input.actorUserId,
    });
  }

  /** Settles consumed credits and releases the remainder. Idempotent: a second call is a no-op. */
  async finalize(input: FinalizeInput): Promise<FinalizeResult> {
    return this.prisma.transact(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM credit_reservations WHERE generation_id = ${input.generationId}::uuid FOR UPDATE`;
      if (rows.length === 0) return { settled: 0, released: 0, alreadyFinalized: true };
      const reservation = await tx.creditReservation.findUniqueOrThrow({ where: { generationId: input.generationId } });
      if (reservation.status === 'SETTLED') {
        return { settled: reservation.settledAmount, released: reservation.releasedAmount, alreadyFinalized: true };
      }
      if (input.consumedCredits < 0 || input.consumedCredits > reservation.amount) {
        throw new AppError(ErrorCode.INTERNAL, 'Consumed credits exceed reservation', {
          consumed: input.consumedCredits,
          reserved: reservation.amount,
        });
      }
      const settled = input.consumedCredits;
      const released = reservation.amount - settled;
      const common = {
        billingAccountId: reservation.billingAccountId,
        generationId: input.generationId,
      };
      if (settled > 0) {
        await this.applyEntry(tx, {
          ...common,
          type: 'SETTLE',
          amount: settled,
          idempotencyKey: `settle:${input.generationId}`,
          description: input.description,
        });
      }
      if (released > 0) {
        await this.applyEntry(tx, {
          ...common,
          type: 'RELEASE',
          amount: released,
          idempotencyKey: `release:${input.generationId}`,
          description: 'Unused reservation released',
        });
      }
      await tx.creditReservation.update({
        where: { id: reservation.id },
        data: { status: 'SETTLED', settledAmount: settled, releasedAmount: released, finalizedAt: new Date() },
      });
      return { settled, released, alreadyFinalized: false };
    });
  }

  private async applyEntry(
    tx: Tx,
    entry: {
      billingAccountId: string;
      type: LedgerEntryType;
      amount: number;
      idempotencyKey: string;
      description: string;
      generationId?: string;
      projectId?: string;
      actorUserId?: string;
    },
  ): Promise<void> {
    if (!Number.isInteger(entry.amount) || entry.amount <= 0) {
      throw new AppError(ErrorCode.INTERNAL, 'Ledger amounts must be positive integers');
    }
    // Lock first: the duplicate check must observe any concurrently committed entry (READ COMMITTED).
    await tx.$queryRaw`SELECT id FROM billing_accounts WHERE id = ${entry.billingAccountId}::uuid FOR UPDATE`;
    const existing = await tx.creditLedgerEntry.findUnique({ where: { idempotencyKey: entry.idempotencyKey } });
    if (existing) return;
    const account = await tx.billingAccount.findUniqueOrThrow({ where: { id: entry.billingAccountId } });

    let available = account.availableCredits;
    let reserved = account.reservedCredits;
    switch (entry.type) {
      case 'GRANT':
      case 'DEV_GRANT':
        available += entry.amount;
        break;
      case 'RESERVE':
        if (available < entry.amount) {
          throw new AppError(ErrorCode.INSUFFICIENT_CREDITS, 'Not enough credits for this operation', {
            required: entry.amount,
            available,
          });
        }
        available -= entry.amount;
        reserved += entry.amount;
        break;
      case 'SETTLE':
        reserved -= entry.amount;
        break;
      case 'RELEASE':
        reserved -= entry.amount;
        available += entry.amount;
        break;
      case 'EXPIRE':
        available -= entry.amount;
        break;
      case 'ADJUSTMENT':
        throw new AppError(ErrorCode.INTERNAL, 'Adjustments require an explicit signed correction flow (not implemented)');
    }
    if (available < 0 || reserved < 0) {
      throw new AppError(ErrorCode.INTERNAL, 'Ledger operation would make a balance negative', { entry: entry.type });
    }

    await tx.creditLedgerEntry.create({
      data: {
        billingAccountId: entry.billingAccountId,
        type: entry.type,
        amount: entry.amount,
        idempotencyKey: entry.idempotencyKey,
        description: entry.description,
        generationId: entry.generationId ?? null,
        projectId: entry.projectId ?? null,
        actorUserId: entry.actorUserId ?? null,
        availableAfter: available,
        reservedAfter: reserved,
      },
    });
    await tx.billingAccount.update({
      where: { id: entry.billingAccountId },
      data: { availableCredits: available, reservedCredits: reserved },
    });
  }
}
