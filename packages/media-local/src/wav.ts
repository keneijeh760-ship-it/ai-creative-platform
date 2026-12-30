/** Sound without compression, for recordings and processed copies. 16 bits is what the exports are made from. */

export const RECORDING_RATE = 48_000;
export const MAX_RECORDING_SECONDS = 600;
const HEADER = 44;
/** The longest recording there can be: ten minutes in stereo. */
export const MAX_RECORDING_BYTES = HEADER + MAX_RECORDING_SECONDS * RECORDING_RATE * 4;

export function wavHeader(channels: number, sampleRate: number, frames: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(HEADER);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => [...value].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)));
  const data = frames * channels * 2;
  text(0, 'RIFF');
  view.setUint32(4, HEADER - 8 + data, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, data, true);
  return bytes;
}

/** For one channel of 32-bit samples, which may be louder than 1. */
export function floatWavHeader(sampleRate: number, frames: number): Uint8Array<ArrayBuffer> {
  const bytes = wavHeader(1, sampleRate, frames * 2);
  const view = new DataView(bytes.buffer);
  view.setUint16(20, 3, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 32, true);
  return bytes;
}

/** Channels side by side become one row of 16-bit samples. */
export function toPcm16(channels: Float32Array[]): Uint8Array<ArrayBuffer> {
  const frames = channels[0]?.length ?? 0;
  const view = new DataView(new ArrayBuffer(frames * channels.length * 2));
  let at = 0;
  for (let i = 0; i < frames; i++)
    for (const channel of channels) {
      view.setInt16(at, Math.round(Math.max(-1, Math.min(1, channel[i]!)) * 32_767), true);
      at += 2;
    }
  return new Uint8Array(view.buffer);
}

export function encodeWav(channels: Float32Array[], sampleRate: number): Uint8Array<ArrayBuffer> {
  const samples = toPcm16(channels);
  const bytes = new Uint8Array(HEADER + samples.length);
  bytes.set(wavHeader(channels.length, sampleRate, channels[0]?.length ?? 0));
  bytes.set(samples, HEADER);
  return bytes;
}

/** True only for a file that `encodeWav` could have made, with sound in it. */
export function isRecordingWav(bytes: Uint8Array): boolean {
  if (bytes.length <= HEADER || bytes.length > MAX_RECORDING_BYTES) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
  const channels = view.getUint16(22, true);
  return (
    text(0, 4) === 'RIFF' &&
    text(8, 8) === 'WAVEfmt ' &&
    view.getUint32(4, true) === bytes.length - 8 &&
    view.getUint16(20, true) === 1 &&
    (channels === 1 || channels === 2) &&
    view.getUint16(34, true) === 16 &&
    text(36, 4) === 'data' &&
    view.getUint32(40, true) === bytes.length - HEADER
  );
}
