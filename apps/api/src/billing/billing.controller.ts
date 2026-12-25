import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import type { BillingAccountView, LedgerEntryView } from '@acp/contracts';
import { AccessService } from '../access/access.service';
import { type AuthUser, CurrentUser } from '../common/auth';
import { PrismaService } from '../prisma/prisma.service';

@Controller('v1/billing')
export class BillingController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  /** Funding accounts the user may charge: their own plus organisations where they hold org.billing.use. */
  @Get('accounts')
  async accounts(@CurrentUser() user: AuthUser): Promise<BillingAccountView[]> {
    const memberships = await this.prisma.organizationMembership.findMany({
      where: { userId: user.id, status: 'ACTIVE' },
      include: { role: true, organization: { include: { billingAccount: true } } },
    });
    const own = await this.prisma.billingAccount.findUnique({ where: { ownerUserId: user.id } });
    const views: BillingAccountView[] = [];
    if (own) {
      views.push({
        id: own.id,
        owner: { type: 'USER', id: user.id, name: user.displayName },
        planKey: own.planKey,
        availableCredits: own.availableCredits,
        reservedCredits: own.reservedCredits,
      });
    }
    for (const m of memberships) {
      const acct = m.organization.billingAccount;
      if (!acct || !m.role.permissions.includes('org.billing.use')) continue;
      views.push({
        id: acct.id,
        owner: { type: 'ORGANIZATION', id: m.organization.id, name: m.organization.name },
        planKey: acct.planKey,
        availableCredits: acct.availableCredits,
        reservedCredits: acct.reservedCredits,
      });
    }
    return views;
  }

  @Get('accounts/:id/ledger')
  async ledger(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<LedgerEntryView[]> {
    await this.access.assertCanUseBillingAccount(this.prisma, user.id, id);
    const entries = await this.prisma.creditLedgerEntry.findMany({
      where: { billingAccountId: id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return entries.map((e) => ({
      id: e.id,
      type: e.type,
      amount: e.amount,
      generationId: e.generationId,
      description: e.description,
      createdAt: e.createdAt.toISOString(),
    }));
  }
}
