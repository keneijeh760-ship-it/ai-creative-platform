import { ALL_FORMATS, BlobSource, Input, type InputAudioTrack, type InputVideoTrack } from 'mediabunny';
import { openGif } from '../../../../packages/ui/src/editor/gifPlayer';
import type { MediaFacts } from './protocol';

export function openMedia(file: Blob): Input {
  return new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
}

/**
 * The picture track. Small files that do not say which colour standard they use are played with the older one by the
 * preview's video element, while the decoder assumes the newer one. Naming it keeps the export's colours the same.
 */
export async function pictureTrack(input: Input): Promise<InputVideoTrack | null> {
  const track = await input.getPrimaryVideoTrack();
  if (!track) return null;
  const read = track.getDecoderConfig.bind(track);
  track.getDecoderConfig = async () => {
    const config = await read();
    if (!config || config.colorSpace?.matrix || (config.codedHeight ?? 0) >= 720) return config;
    return { ...config, colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'smpte170m', fullRange: config.colorSpace?.fullRange ?? false } };
  };
  return track;
}

const CODEC_NAMES: Record<string, string> = { avc: 'H.264', hevc: 'H.265 (HEVC)', vp8: 'VP8', vp9: 'VP9', av1: 'AV1', prores: 'ProRes' };

export async function probeFile(file: File, kind: MediaFacts['kind']): Promise<MediaFacts> {
  if (kind === 'IMAGE') {
    const bitmap = await createImageBitmap(file).catch(() => {
      throw new Error('The picture could not be read. It may be damaged.');
    });
    const { width, height } = bitmap;
    bitmap.close();
    (await openGif(file))?.close();
    return { kind, width, height, durationSeconds: null, frameRate: null, codec: file.type.replace('image/', '') || null, hasAudio: false };
  }
  using input = openMedia(file);
  if (!(await input.canRead())) throw new Error('The file is damaged, or it is not a format this browser version can open.');
  const [video, audio] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]);
  if (audio) await requireDecoder(audio, 'sound');
  if (kind === 'VIDEO' && video) {
    await requireDecoder(video, 'picture');
    const [width, height, durationSeconds, stats] = await Promise.all([
      video.getDisplayWidth(),
      video.getDisplayHeight(),
      input.computeDuration(),
      video.computePacketStats(120),
    ]);
    if (!(durationSeconds > 0)) throw new Error('The file has no playable length.');
    return {
      kind,
      width,
      height,
      durationSeconds,
      frameRate: String(Number(stats.averagePacketRate.toFixed(3))),
      codec: await video.getCodec(),
      hasAudio: audio !== null,
    };
  }
  if (!audio) throw new Error(kind === 'VIDEO' ? 'The file has no picture or sound to edit.' : 'The file has no sound.');
  const durationSeconds = await input.computeDuration();
  if (!(durationSeconds > 0)) throw new Error('The file has no playable length.');
  return { kind: 'AUDIO', width: null, height: null, durationSeconds, frameRate: null, codec: await audio.getCodec(), hasAudio: true };
}

async function requireDecoder(track: InputVideoTrack | InputAudioTrack, part: string): Promise<void> {
  if (await track.canDecode()) return;
  const codec = await track.getCodec();
  const name = codec ? (CODEC_NAMES[codec] ?? codec.toUpperCase()) : 'an unknown codec';
  throw new Error(`This browser cannot decode its ${part}, which uses ${name}. Convert the file to an H.264 MP4 with AAC sound, then import that.`);
}
