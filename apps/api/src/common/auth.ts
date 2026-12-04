import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ErrorCode } from '@acp/contracts';
import type { Request } from 'express';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { AppError } from './app-error';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
}

export interface AccessTokenClaims {
  sub: string;
  typ: 'access';
}

const PUBLIC_KEY = 'acp:public';
export const Public = () => SetMetadata(PUBLIC_KEY, true);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new AppError(ErrorCode.UNAUTHENTICATED, 'Sign in required');

    let claims: AccessTokenClaims;
    try {
      claims = await this.jwt.verifyAsync<AccessTokenClaims>(header.slice(7), { secret: this.env.JWT_ACCESS_SECRET });
    } catch {
      throw new AppError(ErrorCode.UNAUTHENTICATED, 'Session expired, sign in again');
    }
    if (claims.typ !== 'access') throw new AppError(ErrorCode.UNAUTHENTICATED, 'Invalid token');

    // Checked on every request so that account deletion/suspension revokes access immediately.
    const user = await this.prisma.user.findUnique({
      where: { id: claims.sub },
      select: { id: true, email: true, displayName: true, emailVerifiedAt: true, deletedAt: true },
    });
    if (!user || user.deletedAt) throw new AppError(ErrorCode.UNAUTHENTICATED, 'Account is not active');

    req.user = { id: user.id, email: user.email, displayName: user.displayName, emailVerified: !!user.emailVerifiedAt };
    return true;
  }
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
  if (!req.user) throw new AppError(ErrorCode.UNAUTHENTICATED, 'Sign in required');
  return req.user;
});
