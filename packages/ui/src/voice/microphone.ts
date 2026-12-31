import { describeError } from '../errors';

/** What to tell somebody whose microphone did not open. */
export function microphoneProblem(error: unknown, inBrowser = false): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError')
    return inBrowser
      ? 'The browser does not let this page use the microphone. Allow it with the icon next to the address, then try again.'
      : 'Windows does not let this app use the microphone. Allow it under Settings, Privacy and security, Microphone.';
  if (name === 'NotFoundError') return 'No microphone was found. Connect one and try again.';
  if (name === 'NotReadableError') return 'The microphone is in use by another app.';
  return describeError(error);
}
