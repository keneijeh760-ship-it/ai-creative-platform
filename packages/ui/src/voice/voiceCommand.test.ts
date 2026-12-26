import { describe, expect, it } from 'vitest';
import { EndOfSpeech, voiceCommand } from './voiceCommand';

describe('voiceCommand', () => {
  const open = { proposalOpen: true, canUndo: false };
  it('takes a short answer to an open proposal, whatever the punctuation', () => {
    for (const text of ['Yes.', 'Apply it, please.', 'Okay!', 'Go ahead.'])
      expect(voiceCommand(text, open)).toBe('apply');
    for (const text of ['No.', "Don't apply that.", 'Cancel'])
      expect(voiceCommand(text, open)).toBe('reject');
  });
  it('leaves requests alone that only contain such a word', () => {
    for (const text of [
      'Apply a zoom to this clip.',
      'No music at the start.',
      'Undo the zoom on clip two.',
      'Yes, but keep the intro.',
    ])
      expect(voiceCommand(text, { proposalOpen: true, canUndo: true })).toBeNull();
  });
  it('does nothing with an answer when there is no question', () => {
    expect(voiceCommand('Yes.', { proposalOpen: false, canUndo: false })).toBeNull();
    expect(voiceCommand('Undo that.', { proposalOpen: false, canUndo: false })).toBeNull();
    expect(voiceCommand('Undo that.', { proposalOpen: false, canUndo: true })).toBe('undo');
    expect(voiceCommand('Stop listening.', { proposalOpen: false, canUndo: false })).toBe('end');
  });
});

describe('EndOfSpeech', () => {
  const play = (...parts: [level: number, ms: number][]) => {
    const end = new EndOfSpeech();
    let at = 0;
    for (const [level, ms] of parts)
      for (let i = 0; i < ms; i += 100) {
        at += 100;
        const result = end.next(level, 100);
        if (result !== 'listen') return { result, at };
      }
    return { result: 'listen', at };
  };
  it('waits through a short pause and ends after a long one', () => {
    expect(play([0.002, 500], [0.1, 1000], [0.002, 1000], [0.1, 1000], [0.002, 3000])).toEqual({
      result: 'finished',
      at: 5000,
    });
  });
  it('gives up when nobody speaks, also in a noisy room or after one knock', () => {
    expect(play([0.03, 20_000]).result).toBe('nothing');
    expect(play([0.002, 1000], [0.4, 100], [0.002, 20_000])).toEqual({ result: 'nothing', at: 8000 });
  });
  it('hears speech over a constant noise, and never records without an end', () => {
    expect(play([0.02, 500], [0.15, 1000], [0.02, 3000]).result).toBe('finished');
    expect(
      play(
        [0.002, 200],
        ...Array.from({ length: 100 }, (): [number, number][] => [
          [0.2, 900],
          [0.002, 100],
        ]).flat(),
      ),
    ).toEqual({ result: 'finished', at: 60_000 });
  });
});
