export interface EditRangeContext {
  playheadSeconds: number;
  /** Inclusive timeline selection in seconds (from selected clip or explicit UI range). */
  selectionStartSeconds?: number;
  selectionEndSeconds?: number;
  selectedClipId?: string | null;
}

export interface ResolvedEditRange {
  startSeconds: number;
  endSeconds: number;
  source: 'instruction' | 'selection' | 'playhead';
}

/** Parse "from 2s to 5s", "2-5s", "between 1.5 and 3" style ranges from chat. */
export function parseInstructionRange(instruction: string): { startSeconds: number; endSeconds: number } | null {
  const text = instruction.toLowerCase();
  const patterns = [
    /from\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds)?\s*(?:to|-|–|—)\s*(\d+(?:\.\d+)?)\s*(?:s|sec|seconds)?/,
    /between\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds)?\s+and\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds)?/,
    /(\d+(?:\.\d+)?)\s*(?:s|sec|seconds)?\s*[-–—]\s*(\d+(?:\.\d+)?)\s*(?:s|sec|seconds)?/,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const startSeconds = Number(match[1]);
    const endSeconds = Number(match[2]);
    if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || endSeconds <= startSeconds) continue;
    return { startSeconds, endSeconds };
  }
  return null;
}

export function resolveEditRange(
  instruction: string,
  context?: EditRangeContext | null,
): ResolvedEditRange | null {
  const parsed = parseInstructionRange(instruction);
  if (parsed) return { ...parsed, source: 'instruction' };
  if (
    context &&
    typeof context.selectionStartSeconds === 'number' &&
    typeof context.selectionEndSeconds === 'number' &&
    context.selectionEndSeconds > context.selectionStartSeconds
  ) {
    return {
      startSeconds: context.selectionStartSeconds,
      endSeconds: context.selectionEndSeconds,
      source: 'selection',
    };
  }
  if (context && /playhead|here|this moment|around (the )?playhead/i.test(instruction)) {
    const startSeconds = Math.max(0, context.playheadSeconds - 1);
    const endSeconds = context.playheadSeconds + 2;
    return { startSeconds, endSeconds, source: 'playhead' };
  }
  return null;
}
