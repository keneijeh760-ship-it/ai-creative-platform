import { createHash } from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
import { guessKind, probeMedia, type ProbeResult } from '@acp/media-local';

export type LocalMediaBindingStatus = 'available' | 'missing' | 'unreadable' | 'unsupported';

export interface LocalMediaIdentity {
  kind: 'VIDEO' | 'AUDIO' | 'IMAGE';
  sizeBytes: number;
  sha256: string;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
}

export interface LocalMediaInspection {
  status: LocalMediaBindingStatus;
  identity: LocalMediaIdentity | null;
  reason: string | null;
  probe?: ProbeResult;
  mtimeMs?: number;
  /** The file is there but FFmpeg is not, so nothing can be said about its content. */
  toolMissing?: boolean;
}

/** Cheap look at a path: no hashing and no FFprobe. */
export async function statMediaFile(
  absolutePath: string,
): Promise<{ status: 'available'; sizeBytes: number; mtimeMs: number } | { status: 'missing' | 'unreadable'; reason: string }> {
  try {
    const stat = await fs.stat(absolutePath);
    if (!stat.isFile()) return { status: 'unreadable', reason: 'The media path is not a readable file.' };
    await fs.access(absolutePath);
    return { status: 'available', sizeBytes: stat.size, mtimeMs: stat.mtimeMs };
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return { status: 'missing', reason: 'The source file is missing.' };
    return { status: 'unreadable', reason: 'The source file could not be read.' };
  }
}

export async function sha256File(absolutePath: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(absolutePath)) hash.update(chunk);
  return hash.digest('hex');
}

export async function inspectMediaFile(absolutePath: string): Promise<LocalMediaInspection> {
  const file = await statMediaFile(absolutePath);
  if (file.status !== 'available') return { status: file.status, identity: null, reason: file.reason };

  if (!guessKind(absolutePath)) {
    return { status: 'unsupported', identity: null, reason: 'The source file type is not supported.' };
  }

  try {
    const probe = await probeMedia(absolutePath);
    return {
      status: 'available',
      identity: probeToIdentity(probe, file.sizeBytes, await sha256File(absolutePath)),
      reason: null,
      probe,
      mtimeMs: file.mtimeMs,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/unsupported media type/i.test(message)) {
      return { status: 'unsupported', identity: null, reason: 'The source file type is not supported.' };
    }
    // "FFmpeg is missing" must not be reported as a broken file.
    if (/is not available/i.test(message)) return { status: 'unreadable', identity: null, reason: message, toolMissing: true };
    return { status: 'unreadable', identity: null, reason: 'The source file could not be probed.' };
  }
}

export function identitiesMatch(expected: LocalMediaIdentity, actual: LocalMediaIdentity): boolean {
  return expected.sha256 === actual.sha256;
}

export function identityIsConfident(expected: LocalMediaIdentity, actual: LocalMediaIdentity): boolean {
  if (expected.kind !== actual.kind) return false;
  if (expected.sha256 && actual.sha256 && expected.sha256 === actual.sha256) return true;
  const sameSize = expected.sizeBytes > 0 && expected.sizeBytes === actual.sizeBytes;
  const sameDuration =
    expected.durationSeconds == null || actual.durationSeconds == null
      ? expected.durationSeconds === actual.durationSeconds
      : Math.abs(expected.durationSeconds - actual.durationSeconds) < 0.05;
  const sameDimensions = expected.width === actual.width && expected.height === actual.height;
  return sameSize && sameDuration && sameDimensions;
}

export function probeToIdentity(probe: ProbeResult, sizeBytes: number, sha256: string): LocalMediaIdentity {
  return {
    kind: probe.kind,
    sizeBytes,
    sha256,
    durationSeconds: probe.durationSeconds,
    width: probe.width,
    height: probe.height,
  };
}
