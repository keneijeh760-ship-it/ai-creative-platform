import type { FrameShapeId } from '../../../media-local/src/frame-layout';
import type { RecordingApi, RecordingPart, RecordingRole } from './types';

export interface TakeSource {
  role: RecordingRole;
  stream: MediaStream;
  shape: FrameShapeId | null;
  sound: boolean;
}

export interface Take {
  id: string;
  roles: RecordingRole[];
  pause(): void;
  resume(): void;
  /** Ends the recording, with the reason when the person did not ask for it. `ended` settles when the last piece is written. */
  stop(why?: string): void;
  /** What went wrong, or null. Whatever was written until then is kept. */
  ended: Promise<string | null>;
  seconds(): number;
}

/** VP8 goes first: it takes any size, and a window may change size while it is recorded. */
const TYPES = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
export const DEVICE_GONE = 'The camera or microphone was disconnected.';
/** What can be lost when the app or the computer stops. */
const PIECE_MS = 1000;

/** Records every source to its own file on this device, piece by piece, and all of them from the same moment. */
export async function startTake(api: RecordingApi, projectId: string, sources: TakeSource[]): Promise<Take> {
  // A recorder takes a dead camera without complaint and then writes only the sound.
  if (sources.some(({ stream }) => stream.getTracks().some((track) => track.readyState === 'ended'))) throw new Error(DEVICE_GONE);
  const type = TYPES.find((name) => MediaRecorder.isTypeSupported(name));
  if (!type) throw new Error('This browser cannot record video. Use the latest Edge or Chrome on a computer.');
  const mimeType = type.startsWith('video/mp4') ? 'video/mp4' : 'video/webm';
  const id = crypto.randomUUID();
  const parts = sources.map(({ role, shape, sound }): RecordingPart => ({ role, shape, sound, mimeType }));
  await api.begin(projectId, id, parts);

  let problem: string | null = null;
  let cut: string | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const recorders = sources.map(({ role, stream }) => {
    const { width = 1280, height = 720 } = stream.getVideoTracks()[0]!.getSettings();
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.max(8_000_000, Math.round(width * height * 6)), audioBitsPerSecond: 192_000 });
    recorder.ondataavailable = ({ data }) => {
      if (data.size === 0) return;
      queue = queue.then(async () => {
        // A file with a piece missing in the middle could not be read, so nothing is added after a failure.
        if (problem) return;
        try {
          await api.append(projectId, id, role, new Uint8Array(await data.arrayBuffer()));
        } catch (error) {
          problem = error instanceof Error ? error.message : 'The recording could not be written.';
          stop();
        }
      });
    };
    recorder.onerror = () => stop();
    return recorder;
  });

  let counted = 0;
  let since: number | null = null;
  const hold = () => {
    if (since !== null) counted += performance.now() - since;
    since = null;
  };
  function stop(why?: string): void {
    if (why && since !== null) cut ??= why;
    hold();
    for (const recorder of recorders) if (recorder.state !== 'inactive') recorder.stop();
  }
  const ended = Promise.all(recorders.map((recorder) => new Promise<void>((done) => recorder.addEventListener('stop', () => done())))).then(async () => {
    await queue;
    return problem ?? cut;
  });
  try {
    for (const recorder of recorders) recorder.start(PIECE_MS);
  } catch (error) {
    stop();
    await api.discard(projectId, id).catch(() => undefined);
    throw error;
  }
  since = performance.now();
  // Unplugging the camera, or "Stop sharing" in the browser, ends the recording and keeps it.
  for (const { role, stream } of sources)
    for (const track of stream.getTracks()) track.addEventListener('ended', () => stop(role === 'camera' ? DEVICE_GONE : 'The screen or window is no longer shared.'));
  return {
    id,
    roles: sources.map(({ role }) => role),
    pause: () => {
      hold();
      for (const recorder of recorders) if (recorder.state === 'recording') recorder.pause();
    },
    resume: () => {
      for (const recorder of recorders) if (recorder.state === 'paused') recorder.resume();
      since = performance.now();
    },
    stop,
    ended,
    seconds: () => (counted + (since === null ? 0 : performance.now() - since)) / 1000,
  };
}

/**
 * One soundtrack from several, or silence. Every file of a screen recording gets it: sound never pauses, so files that
 * start together stay in step even when a still screen gives no new pictures.
 */
export function mixSound(streams: (MediaStream | null)[]): { track: MediaStreamTrack; close: () => void } {
  const context = new AudioContext({ sampleRate: 48_000 });
  const out = context.createMediaStreamDestination();
  for (const stream of streams) if (stream && stream.getAudioTracks().length > 0) context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(out);
  void context.resume();
  const track = out.stream.getAudioTracks()[0]!;
  return {
    track,
    close: () => {
      track.stop();
      void context.close().catch(() => undefined);
    },
  };
}

export const stopStream = (stream: MediaStream | null): void => stream?.getTracks().forEach((track) => track.stop());
