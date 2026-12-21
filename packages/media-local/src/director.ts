import { promises as fs } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { generateText, Output } from 'ai';
import { z } from 'zod';
import { runLocalEditAgentLoop as runMockDirector } from './agent-tools';
import { resolveEditRange, type EditRangeContext } from './edit-range';
import type { LocalEditAction, LocalEditProposal, MediaIndex, ProjectMediaMap } from './types';

export const DIRECTOR_LIMITS = {
  maxInspectCalls: 4,
  maxFramesPerInspect: 6,
  maxWindowSeconds: 12,
  maxFrameBytes: 120_000,
  maxPackBytes: 400_000,
} as const;

export interface DirectorFrame {
  assetId: string;
  timeSeconds: number;
  bytes: Uint8Array;
}

export interface PortableDirectorAsset {
  id: string;
  fileName: string;
  kind: 'VIDEO' | 'AUDIO' | 'IMAGE';
  durationSeconds: number | null;
  keepRanges: { startSeconds: number; endSeconds: number }[];
}

export interface VisionDirectorProvider {
  readonly provider: string;
  readonly modelKey: string;
  propose(input: {
    instruction: string;
    assets: PortableDirectorAsset[];
    frames: DirectorFrame[];
  }): Promise<{ rationaleSummary: string; actions: LocalEditAction[] }>;
}

export interface DirectorRunOptions {
  mode?: 'mock' | 'vision';
  provider?: VisionDirectorProvider;
  fallbackToMock?: boolean;
}

export function redactPrivatePaths(value: string): string {
  return value
    .replace(/[a-zA-Z]:\\[^\s"'<>]*/g, '[local-path]')
    .replace(/\/(?:Users|home)\/[^\s"'<>]*/g, '[local-path]')
    .replace(/data:image\/[^\s]+/gi, '[image-payload]')
    .slice(0, 500);
}

export class FrameInspectionBudget {
  inspectCalls = 0;
  inspectedFrames = 0;
  egressBytes = 0;

  async inspect(index: MediaIndex, startSeconds: number, endSeconds: number): Promise<DirectorFrame[]> {
    if (this.inspectCalls >= DIRECTOR_LIMITS.maxInspectCalls) throw new Error('inspect_clip_frames budget exceeded');
    this.inspectCalls += 1;
    const boundedStart = Math.max(0, startSeconds);
    const boundedEnd = Math.min(
      index.durationSeconds,
      Math.max(boundedStart, Math.min(endSeconds, boundedStart + DIRECTOR_LIMITS.maxWindowSeconds)),
    );
    const candidates = index.frames.filter(
      (frame) => frame.timeSeconds >= boundedStart && frame.timeSeconds <= boundedEnd,
    );
    const source = candidates.length > 0 ? candidates : index.frames;
    const stride = Math.max(1, Math.ceil(source.length / DIRECTOR_LIMITS.maxFramesPerInspect));
    const selected = source.filter((_frame, i) => i % stride === 0).slice(0, DIRECTOR_LIMITS.maxFramesPerInspect);
    const frames: DirectorFrame[] = [];
    for (const frame of selected) {
      const bytes = await fs.readFile(frame.absolutePath);
      if (bytes.byteLength > DIRECTOR_LIMITS.maxFrameBytes) continue;
      if (this.egressBytes + bytes.byteLength > DIRECTOR_LIMITS.maxPackBytes) break;
      this.egressBytes += bytes.byteLength;
      this.inspectedFrames += 1;
      frames.push({ assetId: index.assetId, timeSeconds: frame.timeSeconds, bytes });
    }
    return frames;
  }
}

const LocalEditActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('KeepSegment'),
    localAssetId: z.string().min(1),
    inSeconds: z.number().nonnegative(),
    outSeconds: z.number().positive(),
    label: z.string().max(200).optional(),
  }).refine((value) => value.outSeconds > value.inSeconds),
  z.object({
    type: z.literal('InsertBroll'),
    localAssetId: z.string().min(1),
    inSeconds: z.number().nonnegative(),
    outSeconds: z.number().positive(),
    atTimelineSeconds: z.number().nonnegative(),
  }).refine((value) => value.outSeconds > value.inSeconds),
  z.object({
    type: z.literal('OrderClips'),
    localAssetIds: z.array(z.string().min(1)).min(1).max(100),
  }),
]);

const VisionProposalSchema = z.object({
  rationaleSummary: z.string().min(1).max(2000),
  actions: z.array(LocalEditActionSchema).min(1).max(40),
});

export class AiSdkVisionDirector implements VisionDirectorProvider {
  readonly provider = 'vercel-ai-gateway';

  constructor(readonly modelKey: string) {}

  async propose(input: {
    instruction: string;
    assets: PortableDirectorAsset[];
    frames: DirectorFrame[];
  }): Promise<{ rationaleSummary: string; actions: LocalEditAction[] }> {
    const result = await generateText({
      model: this.modelKey,
      output: Output.object({ schema: VisionProposalSchema }),
      system:
        'You are a professional video-editing director. Return a conservative, executable edit proposal using only supplied asset IDs. Never invent files or timestamps outside clip durations.',
      messages: [{
        role: 'user',
        content: [
          {
            type: 'text',
            text: `Instruction: ${input.instruction}\nMedia map: ${JSON.stringify(input.assets)}\nPropose the strongest concise edit after inspecting these sampled frames.`,
          },
          ...input.frames.map((frame) => ({
            type: 'image' as const,
            image: frame.bytes,
            mediaType: 'image/jpeg' as const,
          })),
        ],
      }],
    });
    if (!result.output) throw new Error('Vision director returned no structured proposal');
    const proposal = VisionProposalSchema.parse(result.output);
    const available = new Set(input.assets.map((asset) => asset.id));
    if (proposal.actions.some((action) =>
      action.type === 'OrderClips'
        ? action.localAssetIds.some((id) => !available.has(id))
        : !available.has(action.localAssetId),
    )) {
      throw new Error('Vision director referenced unavailable media');
    }
    return proposal;
  }
}

export async function runDirector(
  input: { instruction: string; map: ProjectMediaMap; range?: EditRangeContext | null },
  options: DirectorRunOptions = {},
): Promise<LocalEditProposal> {
  if (options.mode !== 'vision' || !options.provider) return runMockDirector(input);
  const budget = new FrameInspectionBudget();
  const range = resolveEditRange(input.instruction, input.range);
  const trace = [{
    tool: 'get_project_map',
    detail: `${input.map.assets.length} portable assets${
      range ? ` · range ${range.startSeconds.toFixed(1)}–${range.endSeconds.toFixed(1)}s` : ''
    }`,
  }];
  try {
    const frames: DirectorFrame[] = [];
    for (const asset of input.map.assets.filter((item) => item.kind === 'VIDEO' && item.index).slice(0, 2)) {
      const index = asset.index!;
      const middle = range ? (range.startSeconds + range.endSeconds) / 2 : index.durationSeconds / 2;
      const start = range ? range.startSeconds : Math.max(0, middle - 3);
      const end = range ? range.endSeconds : middle + 3;
      frames.push(...await budget.inspect(index, start, end));
    }
    trace.push({
      tool: 'inspect_clip_frames',
      detail: `${budget.inspectedFrames} frames across ${budget.inspectCalls} bounded request(s)`,
    });
    const assets: PortableDirectorAsset[] = input.map.assets.map((asset) => ({
      id: asset.id,
      fileName: asset.fileName,
      kind: asset.kind,
      durationSeconds: asset.index?.durationSeconds ?? null,
      keepRanges: asset.index?.keepRanges ?? [],
    }));
    const proposed = await options.provider.propose({ instruction: input.instruction, assets, frames });
    trace.push({ tool: 'propose_timeline_patch', detail: `${proposed.actions.length} schema-valid actions` });
    return {
      id: randomUUID(),
      isMock: false,
      provider: options.provider.provider,
      modelKey: options.provider.modelKey,
      directorMode: 'vision',
      fallbackReason: null,
      inspectCalls: budget.inspectCalls,
      inspectedFrames: budget.inspectedFrames,
      egressBytes: budget.egressBytes,
      instruction: input.instruction,
      rationaleSummary: proposed.rationaleSummary,
      toolTrace: trace,
      actions: proposed.actions,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    if (options.fallbackToMock === false) throw error;
    const fallback = await runMockDirector(input);
    return {
      ...fallback,
      directorMode: 'vision',
      fallbackReason: error instanceof Error ? redactPrivatePaths(error.message) : 'Vision director failed',
      toolTrace: [
        ...trace,
        { tool: 'vision_fallback', detail: 'Vision provider failed; used deterministic on-device director' },
        ...fallback.toolTrace,
      ],
    };
  }
}
