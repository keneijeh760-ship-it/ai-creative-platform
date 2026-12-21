import { createHash, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AssetProvenance, CommandPayload, CompositionView, InterchangeFormat } from '@acp/contracts';
import { rationalToSeconds } from '@acp/contracts';
import { AccessService } from '../../access/access.service';
import { exportObjectKey, StorageService } from '../../assets/storage.service';
import { AppError } from '../../common/app-error';
import { CompositionService, toCompositionView } from '../../projects/composition.service';
import { type AppliedCommand, type CommandContext, type CommandDefinition, LOW_RISK } from '../command.types';

function buildCapCutJson(projectName: string, composition: CompositionView): string {
  return JSON.stringify(
    {
      version: 1,
      format: 'acp-capcut-json',
      projectName,
      composition: {
        id: composition.id,
        name: composition.name,
        width: composition.width,
        height: composition.height,
        frameRate: composition.frameRate,
        tracks: composition.tracks.map((t) => ({
          id: t.id,
          kind: t.kind,
          name: t.name,
          clips: t.clips.map((c) => ({
            id: c.id,
            assetId: c.assetId,
            startSeconds: rationalToSeconds(c.start),
            durationSeconds: rationalToSeconds(c.duration),
            inPointSeconds: rationalToSeconds(c.inPoint),
          })),
        })),
      },
    },
    null,
    2,
  );
}

function buildFcpxml(projectName: string, composition: CompositionView): string {
  const fps = composition.frameRate.numerator / composition.frameRate.denominator;
  const clips = composition.tracks
    .filter((t) => t.kind === 'VIDEO')
    .flatMap((t) => t.clips)
    .map((c, i) => {
      const start = rationalToSeconds(c.start);
      const dur = rationalToSeconds(c.duration);
      return `      <asset-clip name="clip-${i + 1}" ref="r${i + 1}" offset="${start}s" duration="${dur}s" start="0s"/>`;
    })
    .join('\n');
  const assets = composition.tracks
    .filter((t) => t.kind === 'VIDEO')
    .flatMap((t) => t.clips)
    .map(
      (c, i) =>
        `    <asset id="r${i + 1}" name="${c.assetId}" src="file://asset/${c.assetId}" start="0s" duration="${rationalToSeconds(c.duration)}s" hasVideo="1"/>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
  <resources>
${assets}
  </resources>
  <library>
    <event name="${escapeXml(projectName)}">
      <project name="${escapeXml(composition.name)}">
        <sequence format="r0" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
          <spine>
${clips}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
  <!-- ACP export stub; fps≈${fps}. Structural package for interchange testing. -->
</fcpxml>
`;
}

function buildPremiereXml(projectName: string, composition: CompositionView): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<xmeml version="5">
  <project>
    <name>${escapeXml(projectName)}</name>
    <children>
      <sequence>
        <name>${escapeXml(composition.name)}</name>
        <rate><timebase>${composition.frameRate.numerator}</timebase><ntsc>FALSE</ntsc></rate>
        <media>
          <video>
            <format>
              <samplecharacteristics>
                <width>${composition.width}</width>
                <height>${composition.height}</height>
              </samplecharacteristics>
            </format>
${composition.tracks
  .filter((t) => t.kind === 'VIDEO')
  .flatMap((t) =>
    t.clips.map(
      (c, i) => `            <track>
              <clipitem id="clip-${i}">
                <name>${c.assetId}</name>
                <start>${Math.round(rationalToSeconds(c.start) * 30)}</start>
                <end>${Math.round((rationalToSeconds(c.start) + rationalToSeconds(c.duration)) * 30)}</end>
                <in>0</in>
                <out>${Math.round(rationalToSeconds(c.duration) * 30)}</out>
              </clipitem>
            </track>`,
    ),
  )
  .join('\n')}
          </video>
        </media>
      </sequence>
    </children>
  </project>
</xmeml>
`;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function mimeFor(format: InterchangeFormat): { mime: string; ext: string } {
  switch (format) {
    case 'FCPXML':
      return { mime: 'application/xml', ext: 'fcpxml' };
    case 'PREMIERE_XML':
      return { mime: 'application/xml', ext: 'xml' };
    case 'CAPCUT_JSON':
      return { mime: 'application/json', ext: 'json' };
    case 'STILLS_ZIP':
      return { mime: 'application/zip', ext: 'zip' };
  }
}

/** Minimal ZIP (store only) for stills/manifest packages without external deps. */
function zipStore(files: { name: string; data: Buffer }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(0, 14); // crc filled below
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    name.copy(local, 30);
    const crc = crc32(file.data);
    local.writeUInt32LE(crc, 14);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.data.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    locals.push(local, file.data);
    centrals.push(central);
    offset += local.length + file.data.length;
  }
  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, centralDir, end]);
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

@Injectable()
export class ExportCompositionCommand implements CommandDefinition<'ExportComposition'> {
  readonly type = 'ExportComposition' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(
    private readonly compositions: CompositionService,
    private readonly storage: StorageService,
    private readonly access: AccessService,
  ) {}

  async preconditions(ctx: CommandContext): Promise<void> {
    const composition = await this.compositions.ensure(ctx.tx, ctx.project.id);
    const hasClips = composition.tracks.some((t) => t.clips.length > 0);
    if (!hasClips) throw AppError.precondition('Add clips to the timeline before exporting');
  }

  assessRisk(_ctx: CommandContext, _p: CommandPayload<'ExportComposition'>, estimatedCredits: number) {
    return estimatedCredits > 0
      ? { level: 'MEDIUM' as const, reasons: ['Creates an export package stored in your project'], requiresConfirmation: false }
      : LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'ExportComposition'>): Promise<AppliedCommand> {
    const composition = await this.compositions.ensure(ctx.tx, ctx.project.id);
    const view = toCompositionView(composition);
    const jobId = randomUUID();
    const billingAccountId = await this.access.defaultBillingAccountId(ctx.tx, ctx.authorityUserId, ctx.project);
    const { mime, ext } = mimeFor(p.format);
    const objectKey = exportObjectKey(billingAccountId, ctx.project.id, jobId);

    let body: Buffer;
    if (p.format === 'STILLS_ZIP') {
      const files: { name: string; data: Buffer }[] = [
        { name: 'manifest.json', data: Buffer.from(buildCapCutJson(ctx.project.name, view), 'utf8') },
      ];
      const videoClips = view.tracks.filter((t) => t.kind === 'VIDEO').flatMap((t) => t.clips);
      for (let i = 0; i < videoClips.length; i++) {
        const clip = videoClips[i]!;
        const asset = await ctx.tx.asset.findUniqueOrThrow({ where: { id: clip.assetId } });
        if (!asset.objectKey) {
          throw AppError.precondition('STILLS_ZIP cloud export cannot include device-only media');
        }
        const bytes = await this.storage.getObjectBuffer(asset.objectKey);
        const extName = asset.mimeType.includes('png') ? 'png' : asset.mimeType.includes('jpeg') ? 'jpg' : 'bin';
        files.push({ name: `clips/${String(i + 1).padStart(3, '0')}.${extName}`, data: bytes });
      }
      body = zipStore(files);
    } else if (p.format === 'FCPXML') {
      body = Buffer.from(buildFcpxml(ctx.project.name, view), 'utf8');
    } else if (p.format === 'PREMIERE_XML') {
      body = Buffer.from(buildPremiereXml(ctx.project.name, view), 'utf8');
    } else {
      body = Buffer.from(buildCapCutJson(ctx.project.name, view), 'utf8');
    }

    await this.storage.putObject(objectKey, body, mime);
    const sha256 = createHash('sha256').update(body).digest('hex');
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
        kind: 'OTHER',
        source: 'GENERATED',
        status: 'READY',
        bucket: this.storage.bucket,
        objectKey,
        mimeType: mime,
        sizeBytes: BigInt(body.length),
        sha256,
        countsTowardQuota: true,
        provenance: provenance as unknown as Prisma.InputJsonValue,
      },
    });
    await ctx.tx.exportJob.create({
      data: {
        id: jobId,
        projectId: ctx.project.id,
        requestedById: ctx.authorityUserId,
        status: 'SUCCEEDED',
        format: p.format,
        progress: 100,
        outputAssetId: asset.id,
        startedAt: new Date(),
        completedAt: new Date(),
      },
    });
    return {
      result: { exportJobId: jobId, outputAssetId: asset.id, format: p.format, fileName: `export.${ext}` },
      summary: `Exported composition as ${p.format}`,
      reversible: false,
      inverse: null,
    };
  }
}
