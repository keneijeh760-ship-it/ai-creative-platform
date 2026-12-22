import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { promises as fs } from 'node:fs';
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
}

export async function sha256File(absolutePath: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(absolutePath)) hash.update(chunk);
  return hash.digest('hex');
}

export async function inspectMediaFile(absolutePath: string): Promise<LocalMediaInspection> {
  try {
    const stat = await fs.stat(absolutePath);
    if (!stat.isFile()) return { status: 'unreadable', identity: null, reason: 'The media path is not a readable file.' };
    await fs.access(absolutePath);
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: string }).code) : '';
    if (code === 'ENOENT') return { status: 'missing', identity: null, reason: 'The source file is missing.' };
    return { status: 'unreadable', identity: null, reason: 'The source file could not be read.' };
  }

  if (!guessKind(absolutePath)) {
    return { status: 'unsupported', identity: null, reason: 'The source file type is not supported.' };
  }

  try {
    const probe = await probeMedia(absolutePath);
    const stat = await fs.stat(absolutePath);
    return {
      status: 'available',
      identity: {
        kind: probe.kind,
        sizeBytes: stat.size,
        sha256: await sha256File(absolutePath),
        durationSeconds: probe.durationSeconds,
        width: probe.width,
        height: probe.height,
      },
      reason: null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/unsupported media type/i.test(message)) {
      return { status: 'unsupported', identity: null, reason: 'The source file type is not supported.' };
    }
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
