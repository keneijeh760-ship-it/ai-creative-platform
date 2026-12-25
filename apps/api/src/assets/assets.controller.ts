import { randomUUID } from 'node:crypto';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  type AssetDependenciesView,
  CreateUploadIntentRequest,
  type DownloadUrlView,
  type UploadIntentView,
} from '@acp/contracts';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { type AuthUser, CurrentUser } from '../common/auth';
import { parseOrThrow } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { assetFileName } from '../projects/project.mapper';
import { StorageService, uploadObjectKey } from './storage.service';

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

  @Post('upload-intents')
  async createUploadIntent(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() body: unknown,
  ): Promise<UploadIntentView> {
    const parsed = parseOrThrow(CreateUploadIntentRequest, body);
    const { permissions, project } = await this.access.getProjectAccess(this.prisma, user.id, projectId);
    this.access.require({ permissions, project }, 'project.edit');
    if (project.archivedAt) throw AppError.precondition('Archived projects are read-only');
    const billingAccountId = await this.access.defaultBillingAccountId(this.prisma, user.id, project);
    const uploadId = randomUUID();
    const objectKey = uploadObjectKey(billingAccountId, projectId, uploadId);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await this.prisma.uploadIntent.create({
      data: {
        id: uploadId,
        projectId,
        billingAccountId,
        createdById: user.id,
        fileName: parsed.fileName,
        mimeType: parsed.mimeType,
        kind: parsed.kind,
        sizeBytes: BigInt(parsed.sizeBytes),
        bucket: this.storage.bucket,
        objectKey,
        expiresAt,
      },
    });
    const signed = await this.storage.presignUpload(objectKey, parsed.mimeType);
    await this.audit.record({
      actorUserId: user.id,
      action: 'asset.upload_intent_created',
      targetType: 'upload_intent',
      targetId: uploadId,
    });
    return {
      uploadId,
      putUrl: signed.url,
      putUrlExpiresAt: signed.expiresAt,
      objectKey,
      mimeType: parsed.mimeType,
      maxBytes: parsed.sizeBytes,
    };
  }

  @Get(':assetId/download-url')
  async downloadUrl(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('assetId', ParseUUIDPipe) assetId: string,
  ): Promise<DownloadUrlView> {
    const { access, asset } = await this.loadAsset(user.id, projectId, assetId);
    this.access.require(access, 'asset.download');
    if (!asset.objectKey) throw AppError.precondition('This asset is available only on its linked device');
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
    const clips = await this.prisma.clip.findMany({ where: { assetId: asset.id }, select: { id: true } });
    return {
      assetId: asset.id,
      dependents: [
        ...uses.map((u) => ({
          type: 'GENERATION_INPUT' as const,
          id: u.generation.id,
          description: `Used as ${u.role} in generation "${u.generation.prompt.slice(0, 60)}"`,
        })),
        ...clips.map((c) => ({
          type: 'CLIP' as const,
          id: c.id,
          description: 'Used on the timeline',
        })),
      ],
    };
  }
}
