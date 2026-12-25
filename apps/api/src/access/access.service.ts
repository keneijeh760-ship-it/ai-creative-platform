import { Injectable } from '@nestjs/common';
import type { Project } from '@prisma/client';
import {
  PROJECT_PERMISSIONS,
  PROJECT_SHARE_ROLE_PERMISSIONS,
  type OrganizationPermission,
  type ProjectPermission,
} from '@acp/contracts';
import { AppError } from '../common/app-error';
import type { Db } from '../prisma/prisma.service';

export interface ProjectAccess {
  project: Project;
  permissions: Set<ProjectPermission>;
}

const projectPermissionSet = new Set<string>(PROJECT_PERMISSIONS);

/**
 * Resolves effective permissions server-side for every request. Never trusts client- or agent-supplied claims.
 * Users with no access at all receive NOT_FOUND so project existence is not leaked across tenants.
 */
@Injectable()
export class AccessService {
  async getProjectAccess(db: Db, userId: string, projectId: string): Promise<ProjectAccess> {
    const project = await db.project.findUnique({ where: { id: projectId } });
    if (!project || project.deletedAt) throw AppError.notFound('Project');

    const permissions = new Set<ProjectPermission>();
    if (project.ownerUserId === userId) {
      PROJECT_PERMISSIONS.forEach((p) => permissions.add(p));
    }
    if (project.ownerOrganizationId) {
      const membership = await db.organizationMembership.findUnique({
        where: { organizationId_userId: { organizationId: project.ownerOrganizationId, userId } },
        include: { role: true },
      });
      if (membership?.status === 'ACTIVE') {
        for (const p of membership.role.permissions) {
          if (projectPermissionSet.has(p)) permissions.add(p as ProjectPermission);
        }
      }
    }
    const share = await db.projectShare.findUnique({ where: { projectId_userId: { projectId, userId } } });
    if (share && !share.revokedAt) {
      PROJECT_SHARE_ROLE_PERMISSIONS[share.role].forEach((p) => permissions.add(p));
    }

    if (!permissions.has('project.view')) throw AppError.notFound('Project');
    return { project, permissions };
  }

  require(access: ProjectAccess, permission: ProjectPermission): void {
    if (!access.permissions.has(permission)) {
      throw AppError.forbidden(`Your role does not allow ${permission}`);
    }
  }

  async getOrganizationPermissions(db: Db, userId: string, organizationId: string): Promise<Set<OrganizationPermission | ProjectPermission>> {
    const membership = await db.organizationMembership.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      include: { role: true },
    });
    if (!membership || membership.status !== 'ACTIVE') throw AppError.notFound('Organisation');
    return new Set(membership.role.permissions as (OrganizationPermission | ProjectPermission)[]);
  }

  /** A user may charge their own account, or an organisation account if their role grants org.billing.use. */
  async assertCanUseBillingAccount(db: Db, userId: string, billingAccountId: string): Promise<void> {
    const account = await db.billingAccount.findUnique({ where: { id: billingAccountId } });
    if (!account) throw AppError.notFound('Billing account');
    if (account.ownerUserId === userId) return;
    if (account.ownerOrganizationId) {
      const perms = await this.getOrganizationPermissions(db, userId, account.ownerOrganizationId).catch(() => new Set());
      if (perms.has('org.billing.use')) return;
    }
    throw AppError.forbidden('You cannot use this funding account');
  }

  /** Default funding account: the owning organisation's for organisation projects, otherwise the requester's own. */
  async defaultBillingAccountId(db: Db, userId: string, project: Project): Promise<string> {
    const account = project.ownerOrganizationId
      ? await db.billingAccount.findUnique({ where: { ownerOrganizationId: project.ownerOrganizationId } })
      : await db.billingAccount.findUnique({ where: { ownerUserId: userId } });
    if (!account) throw AppError.precondition('No funding account is available for this project');
    return account.id;
  }
}
