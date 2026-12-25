import { type Context, handle, tidy } from './app';
import type { Env } from './config';

export default {
  fetch: (request: Request, env: Env, ctx: Context): Promise<Response> => handle(request, env, ctx),
  scheduled: (_event: unknown, env: Env, ctx: Context): void => ctx.waitUntil(tidy(env)),
};
