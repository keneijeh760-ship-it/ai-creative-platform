import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { resolveEditRange, type EditRangeContext } from './edit-range';
import type { LocalEditAction, LocalEditProposal, MediaIndex, ProjectMediaMap } from './types';

export function getProjectMap(map: ProjectMediaMap): ProjectMediaMap {
  return map;
}

export async function inspectClipFrames(
  index: MediaIndex,
  startSec: number,
  endSec: number,
  maxFrames = 6,
): Promise<{ timeSeconds: number; absolutePath: string; base64Jpeg?: string }[]> {
  const inRange = index.frames.filter((f) => f.timeSeconds >= startSec && f.timeSeconds <= endSec);
  const picked = (inRange.length > 0 ? inRange : index.frames).slice(0, maxFrames);
  const out = [];
  for (const f of picked) {
    try {
      const buf = await fs.readFile(f.absolutePath);
      out.push({ timeSeconds: f.timeSeconds, absolutePath: f.absolutePath, base64Jpeg: buf.toString('base64') });
    } catch {
      out.push({ timeSeconds: f.timeSeconds, absolutePath: f.absolutePath });
    }
  }
  return out;
}

/** Deterministic mock director: uses the media map + optional frame inspect. Labelled mock. */
export async function runLocalEditAgentLoop(input: {
  instruction: string;
  map: ProjectMediaMap;
  range?: EditRangeContext | null;
}): Promise<LocalEditProposal> {
  const toolTrace: { tool: string; detail: string }[] = [];
  const map = getProjectMap(input.map);
  const range = resolveEditRange(input.instruction, input.range);
  toolTrace.push({
    tool: 'get_project_map',
    detail: `${map.assets.length} assets · ${map.compositionSummary}${
      range ? ` · range ${range.startSeconds.toFixed(1)}–${range.endSeconds.toFixed(1)}s (${range.source})` : ''
    }`,
  });

  const videoAssets = map.assets.filter((a) => a.kind === 'VIDEO' && a.index);
  const talking = videoAssets[0];
  const broll = videoAssets[1] ?? videoAssets[0];

  if (talking?.index?.frames.length) {
    const mid = range
      ? (range.startSeconds + range.endSeconds) / 2
      : talking.index.durationSeconds / 2;
    const windowStart = range ? range.startSeconds : Math.max(0, mid - 1);
    const windowEnd = range ? range.endSeconds : mid + 1;
    const frames = await inspectClipFrames(talking.index, windowStart, windowEnd, 3);
    toolTrace.push({
      tool: 'inspect_clip_frames',
      detail: `asset=${talking.id.slice(0, 8)} frames=${frames.length} around ${mid.toFixed(1)}s`,
    });
  }

  const text = input.instruction.toLowerCase();
  const actions: LocalEditAction[] = [];

  if (talking?.index) {
    const dropSilence = text.includes('silence') || text.includes('tighten') || text.includes('drop') || text.includes('clean');
    let ranges =
      dropSilence && talking.index.keepRanges.length > 0
        ? talking.index.keepRanges
        : [{ startSeconds: 0, endSeconds: Math.min(talking.index.durationSeconds, 8) }];
    if (range) {
      ranges = ranges
        .map((candidate) => ({
          startSeconds: Math.max(candidate.startSeconds, range.startSeconds),
          endSeconds: Math.min(candidate.endSeconds, range.endSeconds),
        }))
        .filter((candidate) => candidate.endSeconds - candidate.startSeconds >= 0.2);
      if (ranges.length === 0) {
        ranges = [{ startSeconds: range.startSeconds, endSeconds: Math.min(range.endSeconds, range.startSeconds + 3) }];
      }
    }
    for (const r of ranges.slice(0, 6)) {
      actions.push({
        type: 'KeepSegment',
        localAssetId: talking.id,
        inSeconds: r.startSeconds,
        outSeconds: r.endSeconds,
        label: dropSilence ? 'speech' : 'clip',
      });
    }
  }

  if (broll?.index && (text.includes('b-roll') || text.includes('broll') || text.includes('middle') || text.includes('cutaway'))) {
    const dur = Math.min(2.5, broll.index.durationSeconds || 2);
    const at = range
      ? range.startSeconds
      : Math.max(1, (talking?.index?.durationSeconds ?? 6) * 0.33);
    actions.push({
      type: 'InsertBroll',
      localAssetId: broll.id,
      inSeconds: 0,
      outSeconds: dur,
      atTimelineSeconds: at,
    });
  }

  if (videoAssets.length > 1 && (text.includes('order') || text.includes('first') || text.includes('talking'))) {
    actions.unshift({ type: 'OrderClips', localAssetIds: videoAssets.map((a) => a.id) });
  }

  if (actions.length === 0 && talking) {
    const fallbackEnd = range
      ? Math.min(range.endSeconds, range.startSeconds + 5)
      : Math.min(talking.index?.durationSeconds ?? 3, 5);
    actions.push({
      type: 'KeepSegment',
      localAssetId: talking.id,
      inSeconds: range?.startSeconds ?? 0,
      outSeconds: fallbackEnd,
      label: 'fallback',
    });
  }

  toolTrace.push({ tool: 'propose_timeline_patch', detail: `${actions.length} actions` });

  return {
    id: randomUUID(),
    isMock: true,
    provider: 'local-device',
    modelKey: 'local-deterministic-mock',
    directorMode: 'mock',
    fallbackReason: null,
    inspectCalls: talking?.index?.frames.length ? 1 : 0,
    inspectedFrames: talking?.index?.frames.length ? Math.min(3, talking.index.frames.length) : 0,
    egressBytes: 0,
    instruction: input.instruction,
    rationaleSummary: `Mock local edit plan for: "${input.instruction.slice(0, 140)}"${
      range ? ` scoped to ${range.startSeconds.toFixed(1)}–${range.endSeconds.toFixed(1)}s (${range.source})` : ''
    }. Inspected map${talking ? ' + frames' : ''}; review before compile.`,
    toolTrace,
    actions,
    createdAt: new Date().toISOString(),
  };
}

export function proposalFingerprint(proposal: LocalEditProposal): string {
  return createHash('sha256').update(JSON.stringify({ actions: proposal.actions, instruction: proposal.instruction })).digest('hex').slice(0, 16);
}
