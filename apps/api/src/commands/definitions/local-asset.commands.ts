import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  containsPrivateMediaPayload,
  ErrorCode,
  MEDIA_INDEX_QUOTA,
  type AssetProvenance,
  type CommandPayload,
} from '@acp/contracts';
import { AccessService } from '../../access/access.service';
import { AppError } from '../../common/app-error';
import { type AppliedCommand, type CommandContext, type CommandDefinition, LOW_RISK } from '../command.types';

const LOCAL_PROVENANCE: AssetProvenance = {
  generationId: null,
  prompt: null,
  negativePrompt: null,
  provider: null,
  modelKey: null,
  isMock: false,
  creativeDirectionId: null,
  aspectRatio: null,
  seed: null,
  variationIndex: null,
  revisedPrompt: null,
  creditsCharged: null,
};

@Injectable()
export class RegisterLocalAssetCommand implements CommandDefinition<'RegisterLocalAsset'> {
  readonly type = 'RegisterLocalAsset' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(private readonly access: AccessService) {}

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'RegisterLocalAsset'>): Promise<AppliedCommand> {
    const existing = await ctx.tx.asset.findUnique({ where: { id: p.clientAssetId } });
    if (existing) {
      if (existing.projectId !== ctx.project.id || existing.locality !== 'LOCAL_ONLY' || existing.sha256 !== p.sha256) {
        throw new AppError(ErrorCode.CONFLICT, 'Local asset identity is already in use');
      }
      return {
        result: { assetId: existing.id, locality: existing.locality },
        summary: `Re-linked local media ${p.fileName}`,
        reversible: false,
        inverse: null,
      };
    }

    const billingAccountId = await this.access.defaultBillingAccountId(ctx.tx, ctx.authorityUserId, ctx.project);
    const asset = await ctx.tx.asset.create({
      data: {
        id: p.clientAssetId,
        projectId: ctx.project.id,
        billingAccountId,
        createdById: ctx.authorityUserId,
        kind: p.kind,
        source: 'LOCAL_IMPORT',
        locality: 'LOCAL_ONLY',
        status: 'READY',
        fileName: p.fileName,
        bucket: null,
        objectKey: null,
        mimeType: p.mimeType,
        sizeBytes: BigInt(p.sizeBytes),
        width: p.width,
        height: p.height,
        sha256: p.sha256,
        durationSeconds: p.durationSeconds,
        codec: p.codec,
        frameRate: p.frameRate,
        countsTowardQuota: false,
        provenance: LOCAL_PROVENANCE as unknown as Prisma.InputJsonValue,
      },
    });
    return {
      result: { assetId: asset.id, locality: asset.locality },
      summary: `Registered local media ${p.fileName}`,
      reversible: true,
      inverse: { type: 'DeleteAsset', payload: { assetId: asset.id, acknowledgeDependencies: false } },
    };
  }
}

@Injectable()
export class SyncMediaIndexCommand implements CommandDefinition<'SyncMediaIndex'> {
  readonly type = 'SyncMediaIndex' as const;
  readonly version = 1;
  readonly allowedActors = ['USER', 'AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'SyncMediaIndex'>): Promise<AppliedCommand> {
    if (p.index.assetId !== p.assetId) throw AppError.precondition('Media index asset identity does not match');
    if (containsPrivateMediaPayload(p.index)) throw AppError.precondition('Media index contains private device data');
    const serializedBytes = Buffer.byteLength(JSON.stringify(p.index), 'utf8');
    if (serializedBytes > MEDIA_INDEX_QUOTA.maxSerializedBytes) {
      throw AppError.precondition(
        `Media index exceeds private-alpha size quota (${serializedBytes} > ${MEDIA_INDEX_QUOTA.maxSerializedBytes} bytes)`,
      );
    }
    const asset = await ctx.tx.asset.findFirst({
      where: { id: p.assetId, projectId: ctx.project.id, deletedAt: null },
    });
    if (!asset) throw AppError.notFound('Asset');
    if (asset.locality === 'CLOUD_MASTER') throw AppError.precondition('Cloud masters use server-side indexing');

    if (!asset.mediaIndex) {
      const indexedCount = await ctx.tx.asset.count({
        where: {
          projectId: ctx.project.id,
          deletedAt: null,
          mediaIndex: { not: Prisma.DbNull },
          id: { not: asset.id },
        },
      });
      if (indexedCount >= MEDIA_INDEX_QUOTA.maxIndexedCloudAssetsPerProject) {
        throw AppError.precondition(
          `Project already has ${MEDIA_INDEX_QUOTA.maxIndexedCloudAssetsPerProject} synced indexes (private-alpha quota)`,
        );
      }
    }

    const previous = asset.mediaIndex
      ? { version: asset.mediaIndexVersion, index: asset.mediaIndex }
      : null;
    await ctx.tx.asset.update({
      where: { id: asset.id },
      data: {
        mediaIndexVersion: p.index.version,
        mediaIndex: p.index as unknown as Prisma.InputJsonValue,
      },
    });
    return {
      result: { assetId: asset.id, mediaIndexVersion: p.index.version },
      summary: `Updated on-device media index for ${asset.fileName ?? asset.id}`,
      reversible: previous !== null,
      inverse:
        previous === null
          ? null
          : {
              type: 'SyncMediaIndex',
              payload: { assetId: asset.id, index: previous.index },
            },
    };
  }
}
