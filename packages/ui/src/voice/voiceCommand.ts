export type VoiceCommand = 'apply' | 'reject' | 'undo' | 'end';

const WORDS: Record<VoiceCommand, RegExp> = {
  apply:
    /^(yes|yeah|yep|ok|okay|apply|do it|go ahead|yes apply|okay apply|looks good)( it| that| this| them)?$/,
  reject: /^(no|nope|reject|cancel|don't|do not|no don't|don't apply)( it| that| this| them)?$/,
  undo: /^(undo|take it back|undo the last edit|undo this edit)( it| that| this)?$/,
  end: /^(stop listening|stop voice|that's all|that is all|goodbye)$/,
};

/** Only a phrase that is nothing but the command counts, so "apply a zoom to this clip" stays a request. */
export function voiceCommand(
  text: string,
  now: { proposalOpen: boolean; canUndo: boolean },
): VoiceCommand | null {
  const said = text
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[^a-z' ]+/g, ' ')
    .replace(/\b(please|thanks|thank you)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (WORDS.end.test(said)) return 'end';
  if (now.proposalOpen && WORDS.apply.test(said)) return 'apply';
  if (now.proposalOpen && WORDS.reject.test(said)) return 'reject';
  if (now.canUndo && WORDS.undo.test(said)) return 'undo';
  return null;
}

/** Decides when someone has finished speaking, from the loudness (0 to 1) measured every `stepMs`. */
export class EndOfSpeech {
  private floor = 1;
  private loudMs = 0;
  private quietMs = 0;
  private totalMs = 0;
  private spoke = false;

  constructor(private readonly limits = { pauseMs: 1500, noSpeechMs: 8000, maxMs: 60_000, spokenMs: 200 }) {}

  next(level: number, stepMs: number): 'listen' | 'finished' | 'nothing' {
    this.totalMs += stepMs;
    // The quietest moment so far is the noise of the room. It may rise slowly, for a fan that starts later.
    this.floor = Math.min(level, this.floor + 0.00002 * stepMs);
    if (level > Math.max(0.012, this.floor * 3)) {
      this.loudMs += stepMs;
      this.quietMs = 0;
      if (this.loudMs >= this.limits.spokenMs) this.spoke = true;
    } else {
      this.quietMs += stepMs;
      if (!this.spoke && this.quietMs > 500) this.loudMs = 0;
    }
    if (this.spoke && this.quietMs >= this.limits.pauseMs) return 'finished';
    if (this.totalMs >= this.limits.maxMs) return this.spoke ? 'finished' : 'nothing';
    return !this.spoke && this.totalMs >= this.limits.noSpeechMs ? 'nothing' : 'listen';
  }
}
