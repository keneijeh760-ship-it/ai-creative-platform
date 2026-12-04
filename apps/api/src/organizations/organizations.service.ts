import { Injectable } from '@nestjs/common';
import type { OrganizationView } from '@acp/contracts';
import { AuditService } from '../audit/audit.service';
import { BillingService } from '../billing/billing.service';
import { AppError } from '../common/app-error';
import { PrismaService } from '../prisma/prisma.service';

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'org'
  );
}

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly billing: BillingService,
    private readonly audit: AuditService,
  ) {}

  async list(userId: string): Promise<OrganizationView[]> {
    const memberships = await this.prisma.organizationMembership.findMany({
      where: { userId, status: 'ACTIVE' },
      include: { organization: true, role: true },
      orderBy: { createdAt: 'asc' },
    });
    return memberships.map((m) => ({
      id: m.organization.id,
      name: m.organization.name,
      slug: m.organization.slug,
      roleKey: m.role.key,
      permissions: m.role.permissions,
    }));
  }

  /** Creates an organisation with the creator as Owner and a dedicated shared billing account. */
  async create(userId: string, name: string): Promise<OrganizationView> {
    const ownerRole = await this.prisma.organizationRole.findFirst({ where: { organizationId: null, key: 'OWNER', isSystem: true } });
    if (!ownerRole) throw AppError.precondition('System roles are not seeded; run the database seed');
    const base = slugify(name);
    return this.prisma.transact(async (tx) => {
      let slug = base;
      for (let i = 2; await tx.organization.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;
      const org = await tx.organization.create({ data: { name, slug } });
      await tx.organizationMembership.create({ data: { organizationId: org.id, userId, roleId: ownerRole.id } });
      await this.billing.createAccountForOrganization(tx, org.id, userId);
      await this.audit.record({ actorUserId: userId, action: 'organization.created', targetType: 'organization', targetId: org.id }, tx);
      return { id: org.id, name: org.name, slug: org.slug, roleKey: ownerRole.key, permissions: ownerRole.permissions };
    });
  }
}
