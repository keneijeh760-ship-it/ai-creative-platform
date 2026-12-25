import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { ErrorCode } from '@acp/contracts';
import type { Request } from 'express';
import type { z } from 'zod';
import { AppError } from './app-error';

export function parseOrThrow<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new AppError(
      ErrorCode.VALIDATION_FAILED,
      'Request validation failed',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return result.data;
}

// Nest treats decorator data with a `transform` method as a pipe, and zod schemas have one, so the schema is boxed.
interface SchemaBox {
  schema: z.ZodType;
}

const zodBody = createParamDecorator((data: SchemaBox, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<Request>();
  return parseOrThrow(data.schema, req.body ?? {});
});

const zodQuery = createParamDecorator((data: SchemaBox, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<Request>();
  return parseOrThrow(data.schema, req.query ?? {});
});

/** Validates the request body against a zod schema from `@acp/contracts`. */
export const ZodBody = (schema: z.ZodType): ParameterDecorator => zodBody({ schema });
export const ZodQuery = (schema: z.ZodType): ParameterDecorator => zodQuery({ schema });
