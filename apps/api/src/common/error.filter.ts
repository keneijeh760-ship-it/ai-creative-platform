import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { type ApiErrorBody, ErrorCode } from '@acp/contracts';
import type { Request, Response } from 'express';
import { AppError } from './app-error';

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('ErrorFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { id?: string }>();
    const requestId = typeof req.id === 'string' ? req.id : undefined;

    let status = 500;
    let body: ApiErrorBody['error'] = { code: ErrorCode.INTERNAL, message: 'Something went wrong', requestId };

    if (exception instanceof AppError) {
      status = exception.status;
      body = { code: exception.code, message: exception.message, details: exception.details, requestId };
    } else if (exception instanceof ThrottlerException) {
      status = 429;
      body = { code: ErrorCode.RATE_LIMITED, message: 'Too many requests, try again shortly', requestId };
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const code = status === 404 ? ErrorCode.NOT_FOUND : status === 401 ? ErrorCode.UNAUTHENTICATED : status < 500 ? ErrorCode.VALIDATION_FAILED : ErrorCode.INTERNAL;
      body = { code, message: exception.message, requestId };
    }

    if (status >= 500) {
      this.logger.error({ err: exception, requestId, path: req.url }, 'Unhandled error');
    }
    res.status(status).json({ error: body } satisfies ApiErrorBody);
  }
}
