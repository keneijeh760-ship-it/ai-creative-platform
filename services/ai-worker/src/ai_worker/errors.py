"""Typed activity failures. The `type` strings match `ActivityErrorType` in `packages/contracts/src/worker.ts`."""

from temporalio.exceptions import ApplicationError

PROVIDER_UNAVAILABLE = "ProviderUnavailable"
PROVIDER_TIMEOUT = "ProviderTimeout"
INVALID_REQUEST = "InvalidRequest"
CONTENT_POLICY = "ContentPolicy"
NOT_CONFIGURED = "ProviderNotConfigured"

_NON_RETRYABLE = {INVALID_REQUEST, CONTENT_POLICY, NOT_CONFIGURED}


def activity_error(error_type: str, message: str) -> ApplicationError:
    return ApplicationError(message, type=error_type, non_retryable=error_type in _NON_RETRYABLE)
