import { describe, expect, it } from 'vitest';
import { changedNothing, describeFirstCut, type FirstCutHost, musicFor, musicLevel, heardWords, planFirstCut, planVoiceOver, prepareFirstCut, type SpeechPiece, wantsCaptions, wantsFirstCut } from './first-cut';

const clip = (over: Partial<SpeechPiece> = {}): SpeechPiece => ({ id: 'c', assetId: 'a', start: 0, duration: 12, inPoint: 0, speed: 1, framed: false, captioned: false, ...over });
const word = (text: string, startSeconds: number, endSeconds: number) => ({ text, startSeconds, endSeconds });
const all = { pauses: true, captions: true, zooms: true };
const quiet = (...ranges: [number, number][]) => new Map([['a', ranges.map(([startSeconds, endSeconds]) => ({ startSeconds, endSeconds }))]]);
const none = new Map();

describe('planFirstCut', () => {
  it('takes out pauses with some air, and closes up to the edges of the clip', () => {
    const plan = planFirstCut({ clips: [clip()], pauses: quiet([0, 1], [4, 5], [11, 12]), words: none, fps: 30, choices: all });
    expect(plan.spans.map(({ start, end }) => [start, end].map((at) => Math.round(at * 30)))).toEqual([[0, 27], [123, 147], [333, 360]]);
    expect(plan.seconds).toBeCloseTo(12 - 0.9 - 0.8 - 0.9);
    // The second piece starts at a cut, so it hides it with a zoom. The first one has no reason for one.
    expect(plan.pieces.map((piece) => piece.zoom?.scale ?? null)).toEqual([null, 1.15]);
    expect(plan.pieces[1]!.at).toBeCloseTo(3.2 + 6.2 / 2);
  });

  it('zooms on every second piece at most, and never on a short one or on a picture that was placed by hand', () => {
    const pauses = quiet([2, 3], [5, 6], [6.6, 8], [10, 11]);
    const zooms = (over = {}) => planFirstCut({ clips: [clip({ duration: 14, ...over })], pauses, words: none, fps: 30, choices: all }).pieces.map((piece) => piece.zoom !== null);
    expect(zooms()).toEqual([false, true, false, true, false]);
    expect(zooms({ framed: true })).toEqual([false, false, false, false, false]);
  });

  it('never cuts into a word that is said quietly', () => {
    const plan = planFirstCut({ clips: [clip()], pauses: quiet([4, 7]), words: new Map([['a', [word('hush', 5, 5.5)]]]), fps: 30, choices: all });
    expect(plan.spans).toHaveLength(2);
    expect(plan.spans.every(({ start, end }) => end <= 5 || start >= 5.5)).toBe(true);
  });

  it('takes out a pause that speech recognition counted as part of the word before or after it', () => {
    const words = new Map([['a', [word('business.', 3.5, 6.9), word('Number', 6.9, 7.4), word('one.', 9, 11.3)]]]);
    const plan = planFirstCut({ clips: [clip()], pauses: quiet([4, 7], [7.5, 11]), words, fps: 30, choices: all });
    expect(plan.spans.map(({ start, end }) => [start, end].map((at) => Math.round(at * 100) / 100))).toEqual([[4.27, 6.8], [7.6, 10.73]]);
    expect(plan.pieces.map((piece) => piece.cues.map((cue) => cue.text).join(' '))).toEqual(['business.', 'Number', 'one.']);
    // Quiet from start to end, or only its edge is heard: it can be a whisper, so it stays whole.
    const whisper = [word('hush', 5, 5.5), word('soft', 6.5, 7.05)];
    expect(heardWords(whisper, [{ startSeconds: 4, endSeconds: 7 }])).toEqual(whisper);
  });

  it('leaves a clip alone in which nobody makes a sound', () => {
    const plan = planFirstCut({ clips: [clip()], pauses: quiet([0, 12]), words: none, fps: 30, choices: all });
    expect(plan).toMatchObject({ spans: [], seconds: 12 });
  });

  it('puts captions on the piece where the words are, at the speed of the clip and without "um"', () => {
    const words = new Map([['a', [word('Um', 0.2, 0.4), word('Hello', 1, 1.5), word('again', 8, 8.5)]]]);
    const plan = planFirstCut({ clips: [clip({ duration: 6, speed: 2 })], pauses: quiet([2, 7]), words, fps: 30, choices: all });
    expect(plan.pieces.map((piece) => piece.cues.map((cue) => cue.text))).toEqual([['Hello'], ['again']]);
    expect(plan.pieces[0]!.cues[0]!.startSeconds).toBeCloseTo(0.5);
    expect(plan.pieces[1]!.cues[0]!.startSeconds).toBeCloseTo(0.55, 1);
  });

  it('splits at a pause for a zoom when the pauses stay', () => {
    const plan = planFirstCut({ clips: [clip()], pauses: quiet([4, 5]), words: none, fps: 30, choices: { ...all, pauses: false } });
    expect(plan).toMatchObject({ spans: [], splits: [{ clipId: 'c', times: [4.5] }], seconds: 12 });
    expect(plan.pieces.map((piece) => piece.zoom !== null)).toEqual([false, true]);
  });

  it('keeps later clips right after a cut in an earlier one', () => {
    const plan = planFirstCut({ clips: [clip({ duration: 6 }), clip({ id: 'd', assetId: 'b', start: 6, duration: 4 })], pauses: quiet([2, 4]), words: none, fps: 30, choices: all });
    expect(plan.pieces.at(-1)!.at).toBeCloseTo(6 - 1.8 + 2);
  });
});

describe('music', () => {
  it('stays well under the voice, whatever the two files are like', () => {
    const level = musicLevel(-16, -14);
    expect(-14 + level.gainDb + level.duckUnderVoiceDb).toBeCloseTo(-30);
    expect(musicLevel(-30, -40).gainDb).toBeLessThanOrEqual(0);
    expect(musicLevel(null, -14).gainDb).toBe(-10);
  });
  it('is calm, and long enough when there is one', () => {
    expect(musicFor(200).seconds).toBeGreaterThanOrEqual(200);
    expect(['Lo-fi', 'Calm']).toContain(musicFor(5000).mood);
  });
});

const at = (seconds: number) => ({ numerator: Math.round(seconds * 1000), denominator: 1000 });
const file = { id: 'a', kind: 'VIDEO', fileName: 'talk.mp4', durationSeconds: 12 };
const track = (over = {}) => ({ id: 't', name: 'Video', kind: 'VIDEO', role: 'PRIMARY_VIDEO', muted: false, locked: false, sortIndex: 0, clips: [], ...over });
const placed = (id: string, assetId = 'a') => ({ id, assetId, start: at(0), duration: at(12), inPoint: at(0), effects: null });
const host = (over: Partial<FirstCutHost> = {}): FirstCutHost => ({
  hasSound: async () => true, pauses: async () => [{ startSeconds: 4, endSeconds: 5 }], words: async () => new Map([['a', [word('Hello', 1, 1.5)]]]), loudness: async (parts) => parts.map(() => ({ lufs: -16 })), newId: () => 'new', signal: new AbortController().signal, ...over,
});
const wanted = { ...all, music: true };
const prepare = (tracks: ReturnType<typeof track>[], over: Partial<FirstCutHost> = {}, choices = wanted) => prepareFirstCut({ frameRate: at(30), tracks }, [file, { ...file, id: 'b', kind: 'AUDIO', fileName: 'Voiceover 1.wav' }], choices, null, host(over));

describe('prepareFirstCut', () => {
  it('places the video on an empty timeline and says exactly what it does', async () => {
    const plan = await prepare([track()]);
    expect(plan.cut).toMatchObject({ place: { clipId: 'new', assetId: 'a' }, clipIds: ['new'] });
    expect(describeFirstCut(plan.report)).toEqual(['Put talk.mp4 on the timeline', 'Removed 1 pause, 0.8 s', 'Added 1 caption. Check the words before you share the video', 'Zoomed in a little on 1 piece', `Added "${plan.track!.label}" quietly under the voice`]);
    expect((await plan.withMusic('m')).music).toMatchObject({ assetId: 'm', duckUnderVoiceDb: -4 });
  });

  it('takes music of the mood, and starts it so that it gets fuller on the chosen words', async () => {
    const talk = { words: async () => new Map([['a', [word('Hello', 1, 1.5), word('big', 7, 7.4), word('news', 7.4, 8)]]]) };
    const plan = await prepare([track()], talk, { ...wanted, mood: 'Funky', liftOn: 'Big news!' } as typeof wanted);
    expect(plan.track).toMatchObject({ id: 'wednesday-night' });
    // Said at 7 s, and 0.8 s of pause before it goes. The track gets fuller at 13.25 s.
    const { from } = (await plan.withMusic('m')).music as { from?: { numerator: number; denominator: number } };
    expect(from!.numerator / from!.denominator).toBeCloseTo(13.25 - 6.2, 2);
    expect(describeFirstCut(plan.report).at(-1)).toMatch(/fuller on the words you chose$/);
    const missed = await prepare([track()], talk, { ...wanted, liftOn: 'never said' } as typeof wanted);
    expect(missed.report.music).toMatchObject({ lift: false });
    expect((await missed.withMusic('m')).music).not.toHaveProperty('from');
  });

  it('makes a wide frame upright for upright videos only', async () => {
    const shape = async (frame: [number, number], ...sizes: [number, number][]) => {
      const files = sizes.map(([width, height], i) => ({ ...file, id: `v${i}`, width, height }));
      const plan = await prepareFirstCut({ frameRate: at(30), width: frame[0], height: frame[1], tracks: [track({ clips: files.map((item, i) => placed(`c${i}`, item.id)) })] }, files, wanted, null, host());
      return plan.cut.shape;
    };
    expect(await shape([1920, 1080], [1080, 1920])).toBe('9:16');
    expect(await shape([1920, 1080], [1080, 1350], [1080, 1920])).toBe('4:5');
    expect(await shape([1920, 1080], [1080, 1920], [1920, 1080])).toBeUndefined();
    expect(await shape([1080, 1080], [1080, 1920])).toBeUndefined();
    // Nothing is chosen, but the video is put on the empty timeline here.
    const bare = await prepareFirstCut({ frameRate: at(30), width: 1920, height: 1080, tracks: [track({ clips: [] })] }, [{ ...file, width: 1080, height: 1920 }], { pauses: false, captions: false, zooms: false, music: false }, null, host());
    expect(bare.cut.shape).toBe('9:16');
    const reel = await prepareFirstCut({ frameRate: at(30), width: 1920, height: 1080, tracks: [track()] }, [{ ...file, width: 1920, height: 1080 }], { ...wanted, upright: true }, null, host());
    expect(reel.cut).toMatchObject({ shape: '9:16', fill: true });
    expect(describeFirstCut(reel.report)[1]).toMatch(/sides of the picture are cut off/);
  });

  it('ends well without sound, without speech and without pauses', async () => {
    const mute = await prepare([track({ clips: [placed('c')] })], { hasSound: async () => false }, { ...wanted, music: false });
    expect(changedNothing(mute.report)).toBe(true);
    expect(describeFirstCut(mute.report)).toEqual(['No pauses removed, because the video has no sound', 'No captions, because no speech was found', 'No zooms, because there was no cut to start one at']);
    const steady = await prepare([track({ clips: [placed('c')] })], { pauses: async () => [], words: async () => new Map() });
    expect(describeFirstCut(steady.report).slice(0, 2)).toEqual(['No pauses removed, because none are long enough', 'No captions, because no speech was found']);
  });

  it('leaves pauses alone when another voice would no longer fit', async () => {
    const plan = await prepare([track({ clips: [placed('c')] }), track({ id: 'v', kind: 'AUDIO', role: 'MUSIC', name: 'Voiceover', sortIndex: 1, clips: [placed('d', 'b')] })]);
    expect(plan.cut.spans).toEqual([]);
    expect(describeFirstCut(plan.report)[0]).toMatch(/another voice/);
    expect(plan.track).not.toBeNull();
  });

  it('keeps music and captions that are there, and stops when it is told to', async () => {
    const plan = await prepare([track({ clips: [{ ...placed('c'), effects: { captions: {} } }] }), track({ id: 'm', kind: 'AUDIO', role: 'MUSIC', name: 'Music', sortIndex: 1, clips: [placed('d', 'b')] })]);
    expect(describeFirstCut(plan.report)).toEqual(expect.arrayContaining(['Kept the captions that were there', 'No music added, because there is music already']));
    const control = new AbortController();
    control.abort(new Error('Stopped'));
    await expect(prepare([track()], { signal: control.signal })).rejects.toThrow('Stopped');
  });
});

describe('requests', () => {
  it.each(['make this good', 'Make it good!', 'edit this for me', 'Please edit my video', 'make a first cut', 'Can you make this video look better?', 'edit this for TikTok', 'Make me a rough cut'])('"%s" asks for a first cut', (text) => expect(wantsFirstCut(text)).toBe(true));
  it.each(['make this clip brighter', 'cut this at 3s', 'remove the silences', 'make this 2x faster', 'edit the title', 'trim it to 5 seconds', 'make the captions better'])('"%s" does not', (text) => expect(wantsFirstCut(text)).toBe(false));
  it.each(['add captions', 'caption this', 'Add subtitles to my video', 'please make captions', 'put captions on it'])('"%s" asks for captions', (text) => expect(wantsCaptions(text)).toBe(true));
  it.each(['remove the captions', 'make the captions bigger', 'add captions and music', 'add a title'])('"%s" does not', (text) => expect(wantsCaptions(text)).toBe(false));
});

describe('a voice-over on silent pictures', () => {
  const piece = (id: string, start: number, duration: number, over: Partial<SpeechPiece> = {}): SpeechPiece => ({ id, assetId: id, start, duration, inPoint: 0, speed: 1, framed: false, captioned: false, ...over });
  const voice = [piece('v', 0, 12)];
  const words = new Map([['v', [word('Hello', 1, 1.5), word('there.', 1.5, 2), word('New', 6, 6.4), word('day.', 6.4, 7)]]]);
  const pauses = new Map([['v', [{ startSeconds: 2.2, endSeconds: 5.8 }]]]);
  const plan = (pictures: SpeechPiece[]) => planVoiceOver({ voice, pictures, pauses, words, fps: 30, choices: { pauses: true, captions: true } });

  it('takes the pause out and writes each word on the picture that shows it', () => {
    const { spans, pieces, seconds } = plan([piece('a', 0, 5), piece('b', 5, 7)]);
    expect(spans).toHaveLength(1);
    expect(spans[0]!.start).toBeCloseTo(2.3, 1);
    expect(spans[0]!.end).toBeCloseTo(5.7, 1);
    expect(pieces.map((item) => item.cues.map((cue) => cue.text))).toEqual([['Hello there.'], ['New day.']]);
    expect(pieces[1]!.cues[0]!.startSeconds).toBeCloseTo(6 - 5.7, 1);
    expect(seconds).toBeCloseTo(12 - 3.4, 1);
  });

  it('leaves no flash of a picture beside the cut', () => {
    const [span] = plan([piece('a', 0, 2.2), piece('b', 2.2, 3.7), piece('c', 5.9, 6.1)]).spans;
    expect(span!.start - 2.2).toBeGreaterThanOrEqual(0.35);
    expect(5.9 - span!.end).toBeGreaterThanOrEqual(0.35);
  });

  it('keeps the timing of a fast opening, and writes nothing on it', () => {
    const opening = Array.from({ length: 60 }, (_, i) => piece(`o${i}`, i / 10, 0.1));
    const { spans, pieces } = plan([...opening, piece('b', 6, 6)]);
    expect(spans).toEqual([]);
    expect(pieces.slice(0, 60).every((item) => item.cues.length === 0)).toBe(true);
    expect(pieces.at(-1)!.cues.map((cue) => cue.text)).toEqual(['New day.']);
  });
});
