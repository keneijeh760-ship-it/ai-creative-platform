import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  type CreateProjectRequest,
  ErrorCode,
  type OperationView,
  type ProjectDetailView,
  type ProjectPermission,
  type ProjectSummaryView,
} from '@acp/contracts';
import type { EditProposalPayload, EditProposalView, ExportJobView } from '@acp/contracts';
import { AccessService } from '../access/access.service';
import { StorageService } from '../assets/storage.service';
import { AppError } from '../common/app-error';
import { LeasesService } from '../leases/leases.service';
import { PrismaService } from '../prisma/prisma.service';
import { CompositionService, toCompositionView } from './composition.service';
import {
  assetFileName,
  toAgentRun,
  toAsset,
  toBrief,
  toDirection,
  toGeneration,
  toInterpretation,
  toProjectSummary,
} from './project.mapper';
import { PROPOSE_TIMELINE_EDITS_TASK } from '../commands/definitions/edit-agent.commands';

const PREVIEW_TTL_SECONDS = 15 * 60;

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly leases: LeasesService,
    private readonly storage: StorageService,
    private readonly compositions: CompositionService,
  ) {}

  /** Creates a project with explicit ownership. Recorded as revision 1 in the operation log. */
  async create(userId: string, req: CreateProjectRequest): Promise<ProjectDetailView> {
    const existing = await this.prisma.projectOperation.findFirst({
      where: { commandType: 'CreateProject', actorUserId: userId, idempotencyKey: req.idempotencyKey },
    });
    if (existing) return this.detail(userId, existing.projectId);

    if (req.owner.type === 'ORGANIZATION') {
      const perms = await this.access.getOrganizationPermissions(this.prisma, userId, req.owner.organizationId);
      if (!perms.has('org.projects.create')) throw AppError.forbidden('Your organisation role cannot create projects');
    }

    const project = await this.prisma.transact(async (tx) => {
      const created = await tx.project.create({
        data: {
          name: req.name,
          description: req.description,
          createdById: userId,
          ownerUserId: req.owner.type === 'USER' ? userId : null,
          ownerOrganizationId: req.owner.type === 'ORGANIZATION' ? req.owner.organizationId : null,
          revision: 1,
        },
      });
      await tx.projectOperation.create({
        data: {
          projectId: created.id,
          revision: 1,
          commandType: 'CreateProject',
          commandVersion: 1,
          actorType: 'USER',
          actorUserId: userId,
          idempotencyKey: req.idempotencyKey,
          payload: { name: req.name, description: req.description, owner: req.owner } as Prisma.InputJsonValue,
          result: {},
          summary: `Created project "${req.name}"`,
          riskLevel: 'LOW',
          reversible: false,
        },
      });
      return created;
    });
    return this.detail(userId, project.id);
  }

  async list(userId: string, includeArchived: boolean): Promise<ProjectSummaryView[]> {
    const memberships = await this.prisma.organizationMembership.findMany({
      where: { userId, status: 'ACTIVE' },
      include: { role: true },
    });
    const orgIds = memberships.filter((m) => m.role.permissions.includes('project.view')).map((m) => m.organizationId);
    const projects = await this.prisma.project.findMany({
      where: {
        deletedAt: null,
        ...(includeArchived ? {} : { archivedAt: null }),
        OR: [
          { ownerUserId: userId },
          ...(orgIds.length > 0 ? [{ ownerOrganizationId: { in: orgIds } }] : []),
          { shares: { some: { userId, revokedAt: null } } },
        ],
      },
      include: {
        ownerUser: true,
        ownerOrganization: true,
        assets: { where: { status: 'READY' }, orderBy: { createdAt: 'desc' }, take: 1, select: { id: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 200,
    });
    return projects.map((p) => toProjectSummary(p, p.assets[0]?.id ?? null));
  }

  async detail(userId: string, projectId: string, leaseToken?: string | null): Promise<ProjectDetailView> {
    const { permissions } = await this.access.getProjectAccess(this.prisma, userId, projectId);
    const p = await this.prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      include: {
        ownerUser: true,
        ownerOrganization: true,
        brief: true,
        interpretations: { orderBy: { createdAt: 'desc' }, take: 1 },
        directions: { where: { status: { not: 'SUPERSEDED' } }, orderBy: { createdAt: 'asc' } },
        agentRuns: { orderBy: { createdAt: 'desc' }, take: 10 },
        generations: {
          orderBy: { createdAt: 'desc' },
          take: 30,
          include: { attempts: true, outputs: { select: { id: true, status: true } } },
        },
        assets: { where: { status: 'READY' }, orderBy: { createdAt: 'desc' }, take: 200 },
        composition: { include: { tracks: { include: { clips: true }, orderBy: { sortIndex: 'asc' } } } },
        exportJobs: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    });
    const composition =
      p.composition ??
      (await this.prisma.transact((tx) => this.compositions.ensure(tx, projectId)));
    const mockKeys = new Set((await this.prisma.aiModel.findMany({ where: { isMock: true }, select: { key: true } })).map((m) => m.key));
    const assets = await Promise.all(
      p.assets.map(async (a) =>
        toAsset(
          a,
          a.objectKey
            ? await this.storage.presignDownload(a.objectKey, assetFileName(a), PREVIEW_TTL_SECONDS, true)
            : null,
        ),
      ),
    );
    const editRun = p.agentRuns.find((r) => r.task === PROPOSE_TIMELINE_EDITS_TASK) ?? null;
    const editProposal: EditProposalView | null = editRun
      ? {
          agentRunId: editRun.id,
          status: editRun.status,
          isMock: editRun.isMock,
          instruction: typeof (editRun.input as { instruction?: string })?.instruction === 'string' ? (editRun.input as { instruction: string }).instruction : '',
          proposal: editRun.status === 'SUCCEEDED' && editRun.output ? (editRun.output as unknown as EditProposalPayload) : null,
          rationaleSummary: editRun.rationaleSummary,
          createdAt: editRun.createdAt.toISOString(),
          completedAt: editRun.completedAt?.toISOString() ?? null,
        }
      : null;
    const exports: ExportJobView[] = p.exportJobs.map((e) => ({
      id: e.id,
      status: e.status,
      format: e.format,
      progress: e.progress,
      errorMessage: e.errorMessage,
      outputAssetId: e.outputAssetId,
      createdAt: e.createdAt.toISOString(),
      completedAt: e.completedAt?.toISOString() ?? null,
    }));
    return {
      ...toProjectSummary(p, p.assets[0]?.id ?? null),
      graphSchemaVersion: p.graphSchemaVersion,
      permissions: [...permissions] as ProjectPermission[],
      lease: await this.leases.view(this.prisma, projectId, userId, leaseToken),
      brief: p.brief ? toBrief(p.brief) : null,
      latestInterpretation: p.interpretations[0] ? toInterpretation(p.interpretations[0]) : null,
      directions: p.directions.map(toDirection),
      agentRuns: p.agentRuns.map(toAgentRun),
      generations: p.generations.map((g) => toGeneration(g, mockKeys)),
      assets,
      composition: toCompositionView(composition),
      editProposal,
      exports,
    };
  }

  async operations(userId: string, projectId: string): Promise<OperationView[]> {
    await this.access.getProjectAccess(this.prisma, userId, projectId);
    const ops = await this.prisma.projectOperation.findMany({
      where: { projectId },
      orderBy: { revision: 'desc' },
      take: 200,
    });
    const userIds = [...new Set(ops.map((o) => o.actorUserId).filter((id): id is string => !!id))];
    const users = await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, displayName: true } });
    const names = new Map(users.map((u) => [u.id, u.displayName]));
    return ops.map((o) => ({
      id: o.id,
      revision: o.revision,
      commandType: o.commandType,
      commandVersion: o.commandVersion,
      actorType: o.actorType,
      actorDisplayName: o.actorType === 'AGENT' ? 'Creative Director' : o.actorUserId ? (names.get(o.actorUserId) ?? null) : null,
      riskLevel: o.riskLevel,
      summary: o.summary,
      reversible: o.reversible,
      createdAt: o.createdAt.toISOString(),
    }));
  }

  assertPermission(permissions: Set<ProjectPermission>, perm: ProjectPermission): void {
    if (!permissions.has(perm)) throw new AppError(ErrorCode.FORBIDDEN, `Your role does not allow ${perm}`);
  }
}
