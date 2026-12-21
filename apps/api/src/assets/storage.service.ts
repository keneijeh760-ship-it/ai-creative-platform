import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ENV, type Env } from '../config/env';

/** Tenant-scoped object keys. The billing account identifies the storage tenant. */
export function generationObjectKey(billingAccountId: string, projectId: string, generationId: string, variationIndex: number): string {
  return `tenants/${billingAccountId}/projects/${projectId}/generations/${generationId}/v${variationIndex}`;
}

export function uploadObjectKey(billingAccountId: string, projectId: string, uploadId: string): string {
  return `tenants/${billingAccountId}/projects/${projectId}/uploads/${uploadId}`;
}

export function exportObjectKey(billingAccountId: string, projectId: string, exportId: string): string {
  return `tenants/${billingAccountId}/projects/${projectId}/exports/${exportId}`;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly internal: S3Client;
  private readonly publicSigner: S3Client;

  constructor(@Inject(ENV) private readonly env: Env) {
    const base = {
      region: env.S3_REGION,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
    };
    this.internal = new S3Client({ ...base, endpoint: env.S3_ENDPOINT });
    this.publicSigner = new S3Client({ ...base, endpoint: env.S3_PUBLIC_ENDPOINT });
  }

  get bucket(): string {
    return this.env.S3_BUCKET;
  }

  async ensureBucket(): Promise<void> {
    if (!this.env.S3_AUTO_CREATE_BUCKET) return;
    try {
      await this.internal.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      await this.internal.send(new CreateBucketCommand({ Bucket: this.bucket }));
      this.logger.log({ bucket: this.bucket }, 'created bucket');
    }
  }

  async presignDownload(objectKey: string, fileName: string, ttlSeconds = this.env.DOWNLOAD_URL_TTL_SECONDS, inline = false): Promise<{ url: string; expiresAt: string }> {
    const safeName = fileName.replace(/[^A-Za-z0-9._-]/g, '_');
    const url = await getSignedUrl(
      this.publicSigner,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: objectKey,
        ResponseContentDisposition: `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`,
      }),
      { expiresIn: ttlSeconds },
    );
    return { url, expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString() };
  }

  async presignUpload(objectKey: string, mimeType: string, ttlSeconds = 15 * 60): Promise<{ url: string; expiresAt: string }> {
    const url = await getSignedUrl(
      this.publicSigner,
      new PutObjectCommand({ Bucket: this.bucket, Key: objectKey, ContentType: mimeType }),
      { expiresIn: ttlSeconds },
    );
    return { url, expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString() };
  }

  async headObject(objectKey: string): Promise<{ sizeBytes: number; contentType: string | null } | null> {
    try {
      const res = await this.internal.send(new HeadObjectCommand({ Bucket: this.bucket, Key: objectKey }));
      return { sizeBytes: res.ContentLength ?? 0, contentType: res.ContentType ?? null };
    } catch {
      return null;
    }
  }

  async putObject(objectKey: string, body: Buffer, mimeType: string): Promise<void> {
    await this.internal.send(new PutObjectCommand({ Bucket: this.bucket, Key: objectKey, Body: body, ContentType: mimeType }));
  }

  async getObjectBuffer(objectKey: string): Promise<Buffer> {
    const res = await this.internal.send(new GetObjectCommand({ Bucket: this.bucket, Key: objectKey }));
    const bytes = await res.Body?.transformToByteArray();
    if (!bytes) throw new Error(`Empty object ${objectKey}`);
    return Buffer.from(bytes);
  }

  async deleteObject(objectKey: string): Promise<void> {
    await this.internal.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: objectKey }));
  }
}
