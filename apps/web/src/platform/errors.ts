import { LocalProjectError } from '../../../desktop/src/main/local-projects';

export const STORAGE_FULL =
  'This browser has no storage space left for the project. Free some disk space, or delete a project you no longer need, then try again.';

export function isQuotaError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'QuotaExceededError';
}

/** Storage failures in words. Anything else is passed on unchanged. */
export function storageError(error: unknown): unknown {
  if (isQuotaError(error)) return new LocalProjectError(STORAGE_FULL, 'WRITE_FAILED');
  if (error instanceof DOMException && (error.name === 'InvalidStateError' || error.name === 'UnknownError'))
    return new LocalProjectError(
      'The browser closed its storage while saving. Reload the page. Your last saved edit is kept.',
      'WRITE_FAILED',
    );
  return error;
}
