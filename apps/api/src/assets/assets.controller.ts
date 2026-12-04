import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import type { AssetDependenciesView, DownloadUrlView } from '@acp/contracts';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { type AuthUser, CurrentUser } from '../common/auth';
import { PrismaService } from '../prisma/prisma.service';
import { assetFileName } from '../projects/project.mapper';
import { StorageService } from './storage.service';

@Controller('v1/projects/:projectId/assets')
export class AssetsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  private async loadAsset(userId: string, projectId: string, assetId: string) {
    const access = await this.access.getProjectAccess(this.prisma, userId, projectId);
    const asset = await this.prisma.asset.findUnique({ where: { id: assetId } });
    if (!asset || asset.projectId !== projectId || asset.status !== 'READY') throw AppError.notFound('Asset');
    return { access, asset };
  }

  @Get(':assetId/download-url')
  async downloadUrl(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('assetId', ParseUUIDPipe) assetId: string,
  ): Promise<DownloadUrlView> {
    const { access, asset } = await this.loadAsset(user.id, projectId, assetId);
    this.access.require(access, 'asset.download');
    const fileName = assetFileName(asset);
    const signed = await this.storage.presignDownload(asset.objectKey, fileName);
    await this.audit.record({ actorUserId: user.id, action: 'asset.download_url_issued', targetType: 'asset', targetId: asset.id });
    return { ...signed, fileName };
  }

  @Get(':assetId/dependencies')
  async dependencies(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('assetId', ParseUUIDPipe) assetId: string,
  ): Promise<AssetDependenciesView> {
    const { asset } = await this.loadAsset(user.id, projectId, assetId);
    const uses = await this.prisma.generationInputAsset.findMany({
      where: { assetId: asset.id },
      include: { generation: { select: { id: true, prompt: true } } },
    });
    return {
      assetId: asset.id,
      dependents: uses.map((u) => ({
        type: 'GENERATION_INPUT' as const,
        id: u.generation.id,
        description: `Used as ${u.role} in generation "${u.generation.prompt.slice(0, 60)}"`,
      })),
    };
  }
}
