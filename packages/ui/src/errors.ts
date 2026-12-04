import { ApiError } from './api/client';

/** User-facing wording for API errors. Server messages are already written for users; a few get more guidance. */
export function describeError(err: unknown): string {
  if (!(err instanceof ApiError)) return err instanceof Error ? err.message : 'Something went wrong';
  switch (err.code) {
    case 'REVISION_CONFLICT':
      return 'This project changed in another session. The latest version has been loaded; review it and try again.';
    case 'LEASE_REQUIRED':
    case 'LEASE_HELD_BY_OTHER':
      return 'You need the edit session for this project to make changes.';
    case 'EMAIL_NOT_VERIFIED':
      return 'Verify your email address before running AI jobs. Check your inbox or resend the link from the banner.';
    case 'INSUFFICIENT_CREDITS':
      return 'Not enough credits for this request. Reduce the number of variations or choose another account.';
    case 'VALIDATION_FAILED': {
      const details = Array.isArray(err.details) ? (err.details as { path: string; message: string }[]) : [];
      return details.length ? details.map((d) => (d.path ? `${d.path}: ${d.message}` : d.message)).join('; ') : err.message;
    }
    case 'INTERNAL':
      return err.requestId ? `${err.message} (reference ${err.requestId})` : err.message;
    default:
      return err.message;
  }
}
