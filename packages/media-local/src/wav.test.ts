import { describe, expect, it } from 'vitest';
import { encodeWav, isRecordingWav } from './wav';

describe('recordings', () => {
  it('writes sound that can be told apart from any other file', () => {
    const wav = encodeWav([new Float32Array([0, 1, -1, 2, 0.5])], 48_000);
    expect(wav.length).toBe(44 + 10);
    const samples = new DataView(wav.buffer, 44);
    expect([0, 1, 2, 3, 4].map((i) => samples.getInt16(i * 2, true))).toEqual([0, 32_767, -32_767, 32_767, 16_384]);
    expect(isRecordingWav(wav)).toBe(true);
    expect(isRecordingWav(encodeWav([new Float32Array(3), new Float32Array(3)], 44_100))).toBe(true);
  });
  it('refuses an empty recording, a cut-off file and a program', () => {
    expect(isRecordingWav(encodeWav([new Float32Array(0)], 48_000))).toBe(false);
    expect(isRecordingWav(encodeWav([new Float32Array(9)], 48_000).subarray(0, 50))).toBe(false);
    expect(isRecordingWav(new TextEncoder().encode('MZ'.padEnd(200, 'x')))).toBe(false);
  });
});
