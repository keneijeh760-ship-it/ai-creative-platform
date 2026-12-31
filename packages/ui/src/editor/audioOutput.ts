/**
 * Routes preview media through Web Audio, because an element's own volume cannot go above 1 and clip gain
 * reaches +12 dB. Falls back to element volume when Web Audio is unavailable.
 */
let context: AudioContext | null = null;
let speaker: GainNode | null = null;
const gains = new WeakMap<HTMLMediaElement, GainNode>();

function audioContext(): AudioContext | null {
  if (context) return context;
  try {
    context = new AudioContext({ latencyHint: 'interactive' });
  } catch {
    return null;
  }
  return context;
}

/** Everything the preview plays goes through here, so that it can be silent while a voice is recorded. */
function speakers(output: AudioContext): GainNode {
  if (!speaker) {
    speaker = output.createGain();
    speaker.connect(output.destination);
  }
  return speaker;
}

export function silencePreview(silent: boolean): void {
  const output = audioContext();
  if (output) speakers(output).gain.value = silent ? 0 : 1;
}

export function connectGain(element: HTMLMediaElement): void {
  const output = audioContext();
  if (!output) return;
  const existing = gains.get(element);
  if (existing) {
    existing.connect(speakers(output));
    return;
  }
  const gain = output.createGain();
  gain.gain.value = 0;
  output.createMediaElementSource(element).connect(gain).connect(speakers(output));
  gains.set(element, gain);
}

export function disconnectGain(element: HTMLMediaElement): void {
  gains.get(element)?.disconnect();
}

export function setElementGain(element: HTMLMediaElement, value: number): void {
  const node = gains.get(element);
  if (!node) {
    element.volume = Math.min(1, value);
    return;
  }
  if (Math.abs(node.gain.value - value) > 0.0005)
    node.gain.setTargetAtTime(value, node.context.currentTime, 0.008);
}

/** Browsers keep audio suspended until a user gesture; call this from the control that starts playback. */
export function wakeAudio(): void {
  const output = audioContext();
  if (output?.state === 'suspended') void output.resume();
}
