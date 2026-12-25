import { Body, Controller, Get, Header, HttpCode, Post, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  type AuthTokensResponse,
  LoginRequest,
  RefreshRequest,
  RegisterRequest,
} from '@acp/contracts';
import type { Request } from 'express';
import { type AuthUser, CurrentUser, Public } from '../common/auth';
import { ZodBody } from '../common/validation';
import { loadEnv } from '../config/env';
import { AuthService } from './auth.service';

const authLimit = () => ({ default: { limit: loadEnv().AUTH_RATE_LIMIT_PER_MINUTE, ttl: 60_000 } });

@Controller('v1/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle(authLimit())
  @Post('register')
  register(@ZodBody(RegisterRequest) body: RegisterRequest, @Req() req: Request): Promise<AuthTokensResponse> {
    return this.auth.register(body, req.headers['user-agent'] ?? null);
  }

  @Public()
  @Throttle(authLimit())
  @Post('login')
  @HttpCode(200)
  login(@ZodBody(LoginRequest) body: LoginRequest, @Req() req: Request): Promise<AuthTokensResponse> {
    return this.auth.login(body, req.headers['user-agent'] ?? null);
  }

  @Public()
  @Throttle(authLimit())
  @Post('refresh')
  @HttpCode(200)
  refresh(@ZodBody(RefreshRequest) body: RefreshRequest, @Req() req: Request): Promise<AuthTokensResponse> {
    return this.auth.refresh(body.refreshToken, req.headers['user-agent'] ?? null);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@ZodBody(RefreshRequest) body: RefreshRequest): Promise<void> {
    await this.auth.logout(body.refreshToken);
  }

  /** Opened from the verification email in a browser, so it returns a minimal HTML page. */
  @Public()
  @Throttle(authLimit())
  @Get('verify-email')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async verifyEmail(@Query('token') token: unknown): Promise<string> {
    const ok = typeof token === 'string' && token.length >= 20 && token.length <= 200 && (await this.auth.verifyEmail(token));
    const message = ok
      ? 'Your email address is verified. You can return to the app.'
      : 'This verification link is invalid or has expired. Request a new one from the app.';
    return `<!doctype html><html><head><meta charset="utf-8"><title>Email verification</title></head><body style="font-family:system-ui;padding:3rem;max-width:36rem;margin:auto"><h1>${ok ? 'Email verified' : 'Link not valid'}</h1><p>${message}</p></body></html>`;
  }

  @Throttle(authLimit())
  @Post('resend-verification')
  @HttpCode(200)
  resend(@CurrentUser() user: AuthUser, @Body() _body: unknown): Promise<{ sent: boolean; alreadyVerified: boolean }> {
    return this.auth.resendVerification(user.id);
  }
}
