import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AssetProvenance, CommandPayload } from '@acp/contracts';
import { AccessService } from '../../access/access.service';
import { StorageService, uploadObjectKey } from '../../assets/storage.service';
import { AppError } from '../../common/app-error';
import { type AppliedCommand, type CommandContext, type CommandDefinition, LOW_RISK } from '../command.types';

@Injectable()
export class CompleteUploadCommand implements CommandDefinition<'CompleteUpload'> {
  readonly type = 'CompleteUpload' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(
    private readonly storage: StorageService,
    private readonly access: AccessService,
  ) {}

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'CompleteUpload'>): Promise<AppliedCommand> {
    const intent = await ctx.tx.uploadIntent.findUnique({ where: { id: p.uploadId } });
    if (!intent || intent.projectId !== ctx.project.id) throw AppError.notFound('Upload');
    if (intent.status !== 'PENDING') throw AppError.precondition('Upload is no longer pending');
    if (intent.expiresAt.getTime() < Date.now()) {
      await ctx.tx.uploadIntent.update({ where: { id: intent.id }, data: { status: 'EXPIRED' } });
      throw AppError.precondition('Upload intent expired; start a new upload');
    }
    const head = await this.storage.headObject(intent.objectKey);
    if (!head) throw AppError.precondition('Upload object not found in storage; complete the PUT first');
    if (head.sizeBytes > Number(intent.sizeBytes)) {
      throw AppError.precondition('Uploaded object is larger than the declared size');
    }
    const billingAccountId = await this.access.defaultBillingAccountId(ctx.tx, ctx.authorityUserId, ctx.project);
    const provenance: AssetProvenance = {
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
    const asset = await ctx.tx.asset.create({
      data: {
        projectId: ctx.project.id,
        billingAccountId,
        createdById: ctx.authorityUserId,
        kind: intent.kind,
        source: 'UPLOADED',
        locality: 'CLOUD_MASTER',
        status: 'READY',
        fileName: intent.fileName,
        bucket: intent.bucket,
        objectKey: intent.objectKey,
        mimeType: intent.mimeType,
        sizeBytes: BigInt(head.sizeBytes),
        width: p.width,
        height: p.height,
        sha256: p.sha256,
        countsTowardQuota: true,
        provenance: provenance as unknown as Prisma.InputJsonValue,
      },
    });
    await ctx.tx.uploadIntent.update({
      where: { id: intent.id },
      data: { status: 'COMPLETED', assetId: asset.id, completedAt: new Date() },
    });
    return {
      result: { assetId: asset.id, uploadId: intent.id },
      summary: `Uploaded ${intent.fileName}`,
      reversible: false,
      inverse: null,
    };
  }
}

/** Creates a pending upload intent + presigned PUT. Not a graph mutation command — lives on AssetsService. */
export function newUploadObjectKey(billingAccountId: string, projectId: string): string {
  return uploadObjectKey(billingAccountId, projectId, randomUUID());
}
