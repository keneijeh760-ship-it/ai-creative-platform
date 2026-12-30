import { AudioSampleSink, type InputAudioTrack } from 'mediabunny';
import { toStereo } from './audio-dsp';

/** Every block of a soundtrack in order, with the time of its first frame. */
export async function* sound(track: InputAudioTrack, until = Infinity, from?: number): AsyncGenerator<[Float32Array[], number]> {
  for await (const sample of new AudioSampleSink(track).samples(from, until)) {
    const channels = Array.from({ length: sample.numberOfChannels }, (_, planeIndex) => {
      const data = new Float32Array(sample.numberOfFrames);
      sample.copyTo(data, { planeIndex, format: 'f32-planar' });
      return data;
    });
    const { timestamp } = sample;
    sample.close();
    yield [channels, timestamp];
  }
}

/** One or two channels, as they are played. Encoders put a little sound before the start, which no player plays. */
export async function* played(track: InputAudioTrack, channels: 1 | 2, rate: number, from = 0, until = Infinity): AsyncGenerator<Float32Array[]> {
  let received = Math.round(from * rate);
  const end = until * rate;
  for await (const [block, time] of sound(track, until, from)) {
    const first = Math.round(time * rate);
    if (first > received + 1) {
      yield Array.from({ length: channels }, () => new Float32Array(Math.min(first, end) - received));
      received = Math.min(first, end);
    }
    const early = Math.min(Math.max(0, received - first), block[0]!.length);
    const pair = (channels === 1 ? [block[0]!] : toStereo(block)).map((channel) => channel.subarray(early, Math.max(early, Math.round(end) - first)));
    if (pair[0]!.length === 0) continue;
    yield pair;
    received += pair[0]!.length;
  }
}
