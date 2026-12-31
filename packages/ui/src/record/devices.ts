import { describeError } from '../errors';

export interface Devices {
  cameras: MediaDeviceInfo[];
  microphones: MediaDeviceInfo[];
}

export async function listDevices(): Promise<Devices> {
  const all = await navigator.mediaDevices.enumerateDevices();
  const of = (kind: MediaDeviceKind) => all.filter((device) => device.kind === kind && device.deviceId !== 'communications');
  return { cameras: of('videoinput'), microphones: of('audioinput') };
}

/** Empty before the person has allowed the device, so the label is a plain number then. */
export const deviceLabel = (device: MediaDeviceInfo, i: number): string => device.label || `${device.kind === 'videoinput' ? 'Camera' : 'Microphone'} ${i + 1}`;

export function openDevices(want: { camera: string | null; microphone: string | null; echo: boolean }): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) return Promise.reject(new DOMException('', 'NotFoundError'));
  const pick = (id: string) => (id ? { deviceId: { exact: id } } : {});
  return navigator.mediaDevices.getUserMedia({
    video: want.camera === null ? false : { ...pick(want.camera), width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
    // Only when the speakers are recorded too would the microphone give everything a second time.
    audio: want.microphone === null ? false : { ...pick(want.microphone), channelCount: 1, echoCancellation: want.echo },
  });
}

/** What to tell somebody whose camera or microphone did not open. */
export function deviceProblem(error: unknown, camera: boolean, inBrowser: boolean): string {
  const name = error instanceof Error ? error.name : '';
  const what = camera ? 'camera and microphone' : 'microphone';
  if (name === 'NotAllowedError')
    return inBrowser
      ? `The browser does not let this page use the ${what}. Allow it with the icon next to the address, then try again.`
      : `Windows does not let this app use the ${what}. Allow it under Settings, Privacy and security.`;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return camera ? 'No camera was found. Connect one and try again.' : 'No microphone was found. Connect one and try again.';
  if (name === 'NotReadableError') return `The ${what} may be in use by another app. Close it and try again.`;
  return describeError(error);
}
