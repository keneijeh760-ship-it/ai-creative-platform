import type {
  AgentRun,
  Asset,
  BriefInterpretation,
  CreativeDirection,
  Generation,
  GenerationAttempt,
  Organization,
  Project,
  ProjectBrief,
  User,
} from '@prisma/client';
import type {
  AgentRunView,
  AspectRatio,
  AssetProvenance,
  AssetView,
  BriefInterpretation as BriefInterpretationContent,
  BriefInterpretationView,
  BriefView,
  CreativeDirectionView,
  GenerationView,
  OwnerView,
  ProjectSummaryView,
} from '@acp/contracts';

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

export type ProjectWithOwner = Project & { ownerUser: User | null; ownerOrganization: Organization | null };

export function toOwner(p: ProjectWithOwner): OwnerView {
  if (p.ownerOrganization) return { type: 'ORGANIZATION', id: p.ownerOrganization.id, name: p.ownerOrganization.name };
  return { type: 'USER', id: p.ownerUser?.id ?? '', name: p.ownerUser?.displayName ?? 'Unknown' };
}

export function toProjectSummary(p: ProjectWithOwner, thumbnailAssetId: string | null): ProjectSummaryView {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    owner: toOwner(p),
    revision: p.revision,
    archived: !!p.archivedAt,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    thumbnailAssetId,
  };
}

export function toBrief(b: ProjectBrief): BriefView {
  return {
    version: b.version,
    text: b.text,
    audience: b.audience,
    tone: b.tone,
    format: b.format,
    aspectRatio: b.aspectRatio as AspectRatio | null,
    mustInclude: b.mustInclude,
    avoid: b.avoid,
    updatedAt: b.updatedAt.toISOString(),
  };
}

export function toInterpretation(i: BriefInterpretation): BriefInterpretationView {
  return {
    id: i.id,
    briefVersion: i.briefVersion,
    agentRunId: i.agentRunId,
    interpretation: i.interpretation as unknown as BriefInterpretationContent,
    createdAt: i.createdAt.toISOString(),
  };
}

export function toDirection(d: CreativeDirection): CreativeDirectionView {
  return {
    id: d.id,
    interpretationId: d.interpretationId,
    status: d.status,
    title: d.title,
    summary: d.summary,
    visualStyle: d.visualStyle,
    mood: d.mood,
    palette: d.palette,
    composition: d.composition,
    promptSeed: d.promptSeed,
    rationaleSummary: d.rationaleSummary,
    editedByUser: d.editedByUser,
    approvedAt: iso(d.approvedAt),
    createdAt: d.createdAt.toISOString(),
  };
}

export function toAgentRun(r: AgentRun): AgentRunView {
  return {
    id: r.id,
    agent: r.agent,
    task: r.task,
    status: r.status,
    provider: r.provider,
    modelKey: r.modelKey,
    isMock: r.isMock,
    rationaleSummary: r.rationaleSummary,
    errorMessage: r.errorMessage,
    createdAt: r.createdAt.toISOString(),
    startedAt: iso(r.startedAt),
    completedAt: iso(r.completedAt),
  };
}

export function toGeneration(
  g: Generation & { attempts: GenerationAttempt[]; outputs: Pick<Asset, 'id' | 'status'>[] },
  mockModelKeys: Set<string>,
): GenerationView {
  const succeeded = g.attempts.filter((a) => a.status === 'SUCCEEDED');
  const usedModelKeys = [...new Set(succeeded.map((a) => a.modelKey))];
  const relevantKeys = usedModelKeys.length > 0 ? usedModelKeys : g.candidateModelKeys.slice(0, 1);
  return {
    id: g.id,
    status: g.status,
    prompt: g.prompt,
    negativePrompt: g.negativePrompt,
    aspectRatio: g.aspectRatio as AspectRatio,
    variations: g.variations,
    creativeDirectionId: g.creativeDirectionId,
    selectionMode: g.selectionMode,
    modelLocked: g.modelLocked,
    requestedModelKey: g.requestedModelKey,
    candidateModelKeys: g.candidateModelKeys,
    usedModelKeys,
    isMock: relevantKeys.some((k) => mockModelKeys.has(k)),
    billingAccountId: g.billingAccountId,
    estimatedCredits: g.estimatedCredits,
    settledCredits: g.settledCredits,
    progress: g.progress,
    progressMessage: g.progressMessage,
    errorCode: g.errorCode,
    errorMessage: g.errorMessage,
    cancelRequested: !!g.cancelRequestedAt,
    createdAt: g.createdAt.toISOString(),
    completedAt: iso(g.completedAt),
    outputAssetIds: g.outputs.filter((o) => o.status === 'READY').map((o) => o.id),
    attempts: g.attempts
      .sort((a, b) => a.variationIndex - b.variationIndex || a.attemptNumber - b.attemptNumber)
      .map((a) => ({
        id: a.id,
        variationIndex: a.variationIndex,
        attemptNumber: a.attemptNumber,
        provider: a.provider,
        modelKey: a.modelKey,
        status: a.status,
        errorCode: a.errorCode,
        errorMessage: a.errorMessage,
        createdAt: a.createdAt.toISOString(),
      })),
  };
}

export function toAsset(a: Asset, preview: { url: string; expiresAt: string } | null): AssetView {
  return {
    id: a.id,
    kind: a.kind,
    source: a.source,
    locality: a.locality,
    fileName: a.fileName,
    mimeType: a.mimeType,
    sizeBytes: Number(a.sizeBytes),
    width: a.width,
    height: a.height,
    sha256: a.sha256,
    durationSeconds: a.durationSeconds,
    codec: a.codec,
    frameRate: a.frameRate,
    mediaIndexVersion: a.mediaIndexVersion,
    createdAt: a.createdAt.toISOString(),
    provenance: a.provenance as unknown as AssetProvenance,
    previewUrl: preview?.url ?? null,
    previewUrlExpiresAt: preview?.expiresAt ?? null,
  };
}

export function assetFileName(a: Pick<Asset, 'id' | 'mimeType'>): string {
  const ext = a.mimeType === 'image/png' ? 'png' : a.mimeType === 'image/jpeg' ? 'jpg' : a.mimeType === 'image/webp' ? 'webp' : 'bin';
  return `asset-${a.id.slice(0, 8)}.${ext}`;
}
