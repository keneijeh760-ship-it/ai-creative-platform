import { describe, expect, it } from 'vitest';
import { audioContext, fitWordsToSound, parseWhisperWords, speechStatus, toCaptions, toClipCaptions, toLines, wordTimeOptions } from './transcribe';

const word = (text: string, startSeconds: number, endSeconds: number) => ({ text, startSeconds, endSeconds });

describe('what is said', () => {
  it('joins word pieces and leaves sounds out', () => {
    const piece = (text: string, from: number, to: number) => ({ text, offsets: { from, to } });
    expect(parseWhisperWords({ transcription: [piece('', 0, 0), piece(' Wi', 0, 300), piece('-Fi', 300, 600), piece('.', 600, 700), piece(' [BLANK', 700, 800), piece('_AUDIO]', 800, 900), piece(' Next', 900, 1200)] })).toEqual([word('Wi-Fi.', 0, 0.7), word('Next', 0.9, 1.2)]);
    expect(parseWhisperWords(null)).toEqual([]);
  });

  it('takes silence off the ends of words', () => {
    const silences = [{ startSeconds: 0, endSeconds: 0.9 }, { startSeconds: 2, endSeconds: 4 }];
    expect(fitWordsToSound([word('First', 0, 1.4), word('off.', 1.5, 2.8), word('Next', 3.2, 4.5)], silences)).toEqual([word('First', 0.9, 1.4), word('off.', 1.5, 2), word('Next', 4, 4.5)]);
  });

  it('puts a word that was heard inside a silence at its edge', () => {
    expect(fitWordsToSound([word('home.', 1, 2), word('Next', 2.5, 3)], [{ startSeconds: 2, endSeconds: 4 }])[1]).toEqual(word('Next', 4, 4));
  });

  it('starts a new line after a sentence and after a long pause', () => {
    expect(toLines([word('First', 0, 1), word('turn', 2.5, 3), word('off.', 3, 3.5), word('Second', 3.6, 4)]).map((line) => line.text)).toEqual(['First', 'turn off.', 'Second']);
  });

  it('times captions from the start of the clip and only for words inside it', () => {
    const words = [word('gone.', 0, 1), word('Save', 2, 2.4), word('mobile', 2.4, 3), word('data', 3, 3.4), word('every', 3.4, 3.8), word('day.', 3.8, 4.2), word('later', 9, 10)];
    const cues = toCaptions(words, { inPointSeconds: 1.9, durationSeconds: 2.5 });
    expect(cues.map((cue) => cue.text)).toEqual(['Save mobile data every', 'day.']);
    expect(cues[0]!.startSeconds).toBeCloseTo(0.1);
    expect(cues[0]!.endSeconds).toBeCloseTo(cues[1]!.startSeconds);
    expect(cues[1]!.endSeconds).toBeLessThanOrEqual(2.5);
  });

  it('shows a word that is over in a flash together with the words after it', () => {
    const words = [word('First,', 1, 1.05), word('turn', 1.05, 1.5), word('off,', 1.5, 2), word('now.', 5, 5.1)];
    expect(toClipCaptions(words, { inPointSeconds: 0, durationSeconds: 5.1 }).map((cue) => [cue.text, cue.startSeconds])).toEqual([['First, turn off,', 1], ['now.', 5]]);
  });

  it('keeps every word that was heard inside a silence, in order', () => {
    // Times that whisper really gave for a recording that starts with 1.13 seconds of silence.
    const heard = [word('Try', 0, 0.96), word('these', 0.96, 1.13), word('today', 1.13, 1.56), word('and', 1.56, 1.92), word('tell', 1.92, 2.4)];
    const fitted = fitWordsToSound(heard, [{ startSeconds: 0, endSeconds: 1.130188 }]);
    expect(fitted.map((one) => one.startSeconds)).toEqual([1.130188, 1.130188, 1.130188, 1.56, 1.92]);
    expect(toClipCaptions(fitted, { inPointSeconds: 0, durationSeconds: 3 }).map((cue) => cue.text)).toEqual(['Try these today and', 'tell']);
  });

  it('never leaves out a word because it has no length', () => {
    const clip = { inPointSeconds: 0, durationSeconds: 5 };
    expect(toClipCaptions([word('No,', 1, 1.4), word('wait.', 2, 2), word('Again.', 2, 3)], clip).map((cue) => cue.text)).toEqual(['No,', 'wait. Again.']);
    expect(toClipCaptions([word('Bye.', 1, 1.4), word('Now.', 5, 5)], clip)).toMatchObject([{ text: 'Bye. Now.', startSeconds: 1, endSeconds: 5 }]);
    expect(toClipCaptions([word('Now.', 5, 5)], clip)).toMatchObject([{ text: 'Now.', startSeconds: 4.7, endSeconds: 5 }]);
  });

  it('gives a long clip longer captions, so that one clip can hold them', () => {
    const talk = (count: number) => Array.from({ length: count }, (_, i) => word('word', i * 0.4, i * 0.4 + 0.3));
    const cues = (count: number) => toClipCaptions(talk(count), { inPointSeconds: 0, durationSeconds: count });
    expect(cues(400)).toHaveLength(100);
    expect(cues(3000).length).toBeLessThanOrEqual(500);
    expect(cues(3000).map((cue) => cue.text).join(' ').split(' ')).toHaveLength(3000);
    expect(() => cues(20_000)).toThrow(/Split it/);
  });

  it('says that speech recognition is not ready while the program or the model is missing', async () => {
    expect(await speechStatus({ PATH: '' })).toEqual({ ready: false });
    expect(await speechStatus({ PATH: '', WHISPER_MODEL: import.meta.filename })).toEqual({ ready: false });
    expect(await speechStatus({ PATH: '', WHISPER_MODEL: import.meta.filename, WHISPER_PATH: import.meta.filename })).toEqual({ ready: true });
  });

  it('listens to all of a request, but not to the empty rest of 30 seconds', () => {
    expect(audioContext(2)).toBe(512);
    for (const seconds of [2, 10, 20, 25]) expect(audioContext(seconds)).toBeGreaterThanOrEqual(seconds * 50 + 100);
    expect(audioContext(60)).toBe(1500);
  });

  it('takes aligned word times when there are some, and keeps a pause after a full stop', () => {
    const piece = (text: string, from: number, t_dtw: number) => ({ text, offsets: { from, to: from + 100 }, tokens: [{ text, t_dtw }] });
    const words = parseWhisperWords({ transcription: [piece(' Um', 0, 114), piece(',', 10, 134), piece(' we', 20, 144), piece("'re", 30, 164), piece(' here', 40, 174), piece('.', 50, 214), piece(' Next', 60, 414)] });
    const rounded = words.map((word) => [word.text, Math.round(word.startSeconds * 100), Math.round(word.endSeconds * 100)]);
    expect(rounded.slice(0, 3)).toEqual([['Um,', 100, 130], ["we're", 130, 160], ['here.', 160, 200]]);
    expect(rounded[3]!.slice(0, 2)).toEqual(['Next', 400]);
    expect(wordTimeOptions('C:/x/ggml-base.en.bin')).toContain('base.en');
    expect(wordTimeOptions('C:/x/ggml-small.en-q5_1.bin')).toContain('small.en');
    expect(wordTimeOptions('C:/x/other.bin')).toEqual([]);
  });
});
