/** Rules for camera and screen recordings. Pure, because both apps and the interface go by them. */
import { type FrameShapeId, type FrameSize, frameShape } from './frame-layout';

export const RECORDING_ROLES = ['screen', 'camera'] as const;
export type RecordingRole = (typeof RECORDING_ROLES)[number];

/** Recordings come with gaps wherever a camera or a still screen gave no picture. The kept file has every frame. */
export const RECORDING_FPS = 30;

export interface RecordingPart {
  role: RecordingRole;
  /** What the browser records. It is only the raw file, never the one that is edited. */
  mimeType: 'video/webm' | 'video/mp4';
  /** Cut to this shape from the middle. Null keeps the whole picture. */
  shape: FrameShapeId | null;
  /** False when the sound in the raw file is only silence that keeps two files in step. */
  sound: boolean;
}

export const RECORDING_NAMES: Record<RecordingRole, string> = { screen: 'Screen', camera: 'Camera' };

export function parseRecordingRole(value: unknown): RecordingRole {
  const role = RECORDING_ROLES.find((name) => name === value);
  if (!role) throw new Error('Invalid recording');
  return role;
}

export function parseRecordingParts(value: unknown): RecordingPart[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > RECORDING_ROLES.length) throw new Error('Invalid recording');
  const parts = value.map((item): RecordingPart => {
    const { role, mimeType, shape, sound } = (item ?? {}) as Record<string, unknown>;
    if ((mimeType !== 'video/webm' && mimeType !== 'video/mp4') || typeof sound !== 'boolean') throw new Error('Invalid recording');
    const cut = shape === null ? null : frameShape(shape)?.id;
    if (cut === undefined) throw new Error('Invalid recording');
    return { role: parseRecordingRole(role), mimeType, shape: cut, sound };
  });
  if (new Set(parts.map((part) => part.role)).size !== parts.length) throw new Error('Invalid recording');
  return parts;
}

const even = (value: number) => Math.max(2, Math.floor(value / 2) * 2);

/** The largest piece of a picture that has the shape, or all of it. Video needs even sizes. */
export function recordingSize(source: FrameSize, shapeId: FrameShapeId | null): FrameSize {
  const shape = frameShape(shapeId);
  if (!shape) return { width: even(source.width), height: even(source.height) };
  const ratio = shape.width / shape.height;
  return source.width / source.height > ratio
    ? { width: even(source.height * ratio + 1), height: even(source.height) }
    : { width: even(source.width), height: even(source.width / ratio + 1) };
}

/** Where the camera goes over a screen recording: small, in the bottom right corner, with a little room around it. */
export function cornerLayout(picture: FrameSize, frame: FrameSize): { x: number; y: number; scale: number } {
  const scale = 0.3;
  const zoom = Math.min(frame.width / picture.width, frame.height / picture.height) * scale;
  const room = Math.min(frame.width, frame.height) * 0.03;
  return {
    x: 1 - ((picture.width * zoom) / 2 + room) / frame.width,
    y: 1 - ((picture.height * zoom) / 2 + room) / frame.height,
    scale,
  };
}
