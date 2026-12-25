import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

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

let cachedEncoders: string[] | null = null;

async function listHardwareEncoders(): Promise<string[]> {
  if (cachedEncoders) return cachedEncoders;
  try {
    const { stdout, stderr } = await execFileAsync('ffmpeg', ['-hide_banner', '-encoders'], {
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
    });
    const text = `${stdout}\n${stderr}`;
    const candidates = ['h264_nvenc', 'h264_qsv', 'h264_amf', 'h264_videotoolbox', 'hevc_nvenc', 'hevc_videotoolbox'];
    cachedEncoders = candidates.filter((name) => text.includes(name));
  } catch {
    cachedEncoders = [];
  }
  return cachedEncoders;
}

/** Default desktop engine: software libx264 with optional hardware encoder preference. */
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
    return ['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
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
