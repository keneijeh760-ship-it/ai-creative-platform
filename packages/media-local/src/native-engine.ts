import type { ExportQuality } from './export-options';
import { runFfmpeg } from './ffmpeg';

export type NativePlatform = 'desktop' | 'ios' | 'android';

export interface MediaEngineCapabilities {
  platform: NativePlatform;
  /** FFmpeg encoder names available on this host (may be empty). */
  hardwareEncoders: string[];
  supportsBackgroundExport: boolean;
  supportsProxyGeneration: boolean;
  /** Mobile runners plug in behind the same composition snapshot contracts. */
  mobileAdapter: 'none' | 'avfoundation' | 'media3';
}

export interface EncodeVideoOptions {
  preferHardware?: boolean;
  quality?: ExportQuality;
  width?: number;
  height?: number;
}

/**
 * Platform media engine boundary (M16).
 * Desktop uses FFmpeg; iOS/Android adapters implement the same snapshot → render contract later.
 */
export interface MediaEngine {
  readonly id: string;
  capabilities(): Promise<MediaEngineCapabilities>;
  /** Codec/preset args appended after filter_complex maps. */
  encodeVideoArgs(options?: EncodeVideoOptions): Promise<string[]>;
}

const HARDWARE_ENCODERS = ['h264_nvenc', 'h264_qsv', 'h264_amf', 'h264_videotoolbox', 'hevc_nvenc', 'hevc_videotoolbox'];
let cachedEncoders: Set<string> | null = null;

async function listEncoders(): Promise<Set<string>> {
  if (cachedEncoders) return cachedEncoders;
  try {
    const { stdout } = await runFfmpeg(['-encoders']);
    cachedEncoders = new Set([...stdout.matchAll(/^\s*[VAS][A-Z.]{5}\s+(\S+)/gm)].map((match) => match[1]!));
    return cachedEncoders;
  } catch {
    // Not kept, so a repaired FFmpeg is found on the next try.
    return new Set();
  }
}

async function listHardwareEncoders(): Promise<string[]> {
  const encoders = await listEncoders();
  return HARDWARE_ENCODERS.filter((name) => encoders.has(name));
}

/** `crf` is for libx264, where lower is better. `mf` is for the Windows encoder, where higher is better. */
const QUALITY: Record<ExportQuality, { crf: number; mf: number }> = {
  small: { crf: 28, mf: 35 },
  standard: { crf: 23, mf: 50 },
  high: { crf: 18, mf: 70 },
};

/**
 * H.264 without a graphics card. The installed app has an LGPL FFmpeg without libx264 and uses the encoder that is part
 * of Windows. An FFmpeg with libx264, as developers have, keeps using that.
 */
export async function softwareH264Args(use: 'export' | 'proxy' = 'export', quality: ExportQuality = 'standard'): Promise<string[]> {
  const encoders = await listEncoders();
  const { crf, mf } = QUALITY[use === 'export' ? quality : 'small'];
  // Without a quality the Windows encoder aims for a very low bit rate. 50 looks like the default of libx264, see docs/ops/RELEASE_WINDOWS.md.
  if (!encoders.has('libx264') && encoders.has('h264_mf'))
    return ['-c:v', 'h264_mf', '-rate_control', 'quality', '-quality', String(mf)];
  return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf)];
}

/** Default desktop engine: a software encoder with optional hardware encoder preference. */
export class FfmpegMediaEngine implements MediaEngine {
  readonly id = 'ffmpeg-desktop';

  async capabilities(): Promise<MediaEngineCapabilities> {
    const hardwareEncoders = await listHardwareEncoders();
    return {
      platform: 'desktop',
      hardwareEncoders,
      supportsBackgroundExport: true,
      supportsProxyGeneration: true,
      mobileAdapter: 'none',
    };
  }

  async encodeVideoArgs(options: EncodeVideoOptions = {}): Promise<string[]> {
    const preferHardware = options.preferHardware === true || process.env.ACP_HW_ENCODE === '1';
    if (preferHardware) {
      const encoders = await listHardwareEncoders();
      const pick = encoders.find((name) => name.startsWith('h264_')) ?? encoders[0];
      if (pick) {
        if (pick.includes('nvenc')) return ['-c:v', pick, '-preset', 'p4', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
        if (pick.includes('videotoolbox')) return ['-c:v', pick, '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
        return ['-c:v', pick, '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
      }
    }
    return [...(await softwareH264Args('export', options.quality)), '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
  }
}

/** Contract placeholders for post-desktop mobile runners (same composition snapshots). */
export class AvFoundationMediaEngine implements MediaEngine {
  readonly id = 'avfoundation-ios';
  async capabilities(): Promise<MediaEngineCapabilities> {
    return {
      platform: 'ios',
      hardwareEncoders: ['h264_videotoolbox'],
      supportsBackgroundExport: true,
      supportsProxyGeneration: true,
      mobileAdapter: 'avfoundation',
    };
  }
  async encodeVideoArgs(): Promise<string[]> {
    throw new Error('AVFoundation adapter is not implemented on this host');
  }
}

export class Media3MediaEngine implements MediaEngine {
  readonly id = 'media3-android';
  async capabilities(): Promise<MediaEngineCapabilities> {
    return {
      platform: 'android',
      hardwareEncoders: [],
      supportsBackgroundExport: true,
      supportsProxyGeneration: true,
      mobileAdapter: 'media3',
    };
  }
  async encodeVideoArgs(): Promise<string[]> {
    throw new Error('Media3 adapter is not implemented on this host');
  }
}

let defaultEngine: MediaEngine = new FfmpegMediaEngine();

export function getMediaEngine(): MediaEngine {
  return defaultEngine;
}

export function setMediaEngine(engine: MediaEngine): void {
  defaultEngine = engine;
}
