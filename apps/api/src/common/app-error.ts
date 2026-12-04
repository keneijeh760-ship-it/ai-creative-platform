import { ErrorCode } from '@acp/contracts';

const STATUS: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  TOKEN_INVALID: 401,
  TOKEN_REUSED: 401,
  FORBIDDEN: 403,
  EMAIL_NOT_VERIFIED: 403,
  ACTOR_NOT_ALLOWED: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  EMAIL_TAKEN: 409,
  LEASE_REQUIRED: 409,
  LEASE_HELD_BY_OTHER: 409,
  REVISION_CONFLICT: 409,
  IDEMPOTENCY_MISMATCH: 409,
  DEPENDENCIES_EXIST: 409,
  PROJECT_ARCHIVED: 409,
  CONFIRMATION_REQUIRED: 428,
  PRECONDITION_FAILED: 422,
  INSUFFICIENT_CREDITS: 402,
  NO_COMPATIBLE_MODEL: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

/** Expected, user-facing failure with a stable code. Anything else is treated as an internal error. */
export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.status = STATUS[code];
  }

  static notFound(what = 'Resource'): AppError {
    return new AppError(ErrorCode.NOT_FOUND, `${what} not found`);
  }

  static forbidden(message = 'You do not have permission to do this'): AppError {
    return new AppError(ErrorCode.FORBIDDEN, message);
  }

  static precondition(message: string, details?: unknown): AppError {
    return new AppError(ErrorCode.PRECONDITION_FAILED, message, details);
  }
}
