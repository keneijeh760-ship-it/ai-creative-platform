import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { User } from '@prisma/client';
import { hash, verify, argon2id } from 'argon2';
import { type AuthTokensResponse, ErrorCode, type LoginRequest, type RegisterRequest } from '@acp/contracts';
import { AuditService } from '../audit/audit.service';
import { BillingService } from '../billing/billing.service';
import { AppError } from '../common/app-error';
import type { AccessTokenClaims } from '../common/auth';
import { randomToken, sha256Hex } from '../common/crypto';
import { ENV, type Env } from '../config/env';
import { PrismaService, isUniqueViolation } from '../prisma/prisma.service';
import { MailService } from './mail.service';
import { toMe } from './user.mapper';

const ARGON2_OPTIONS = { type: argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  /** Used to equalise timing when the email does not exist. */
  private dummyHash: Promise<string> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly mail: MailService,
    private readonly billing: BillingService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async register(input: RegisterRequest, userAgent: string | null): Promise<AuthTokensResponse> {
    const passwordHash = await hash(input.password, ARGON2_OPTIONS);
    const verificationToken = randomToken();
    let user: User;
    try {
      user = await this.prisma.transact(async (tx) => {
        const created = await tx.user.create({
          data: { email: input.email, passwordHash, displayName: input.displayName },
        });
        await this.billing.createAccountForUser(tx, created.id);
        await tx.emailVerificationToken.create({
          data: {
            userId: created.id,
            tokenHash: sha256Hex(verificationToken),
            expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS),
          },
        });
        await this.audit.record({ actorUserId: created.id, action: 'user.registered', targetType: 'user', targetId: created.id }, tx);
        return created;
      });
    } catch (err) {
      if (isUniqueViolation(err, 'email')) {
        throw new AppError(ErrorCode.EMAIL_TAKEN, 'An account with this email already exists');
      }
      throw err;
    }
    await this.mail.sendVerificationEmail(user.email, user.displayName, verificationToken);
    return this.issueTokens(user, randomUUID(), userAgent);
  }

  async login(input: LoginRequest, userAgent: string | null): Promise<AuthTokensResponse> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (!user || user.deletedAt) {
      await verify(await this.getDummyHash(), input.password).catch(() => false);
      throw new AppError(ErrorCode.INVALID_CREDENTIALS, 'Email or password is incorrect');
    }
    const ok = await verify(user.passwordHash, input.password);
    if (!ok) {
      await this.audit.record({ actorUserId: user.id, action: 'auth.login_failed', targetType: 'user', targetId: user.id });
      throw new AppError(ErrorCode.INVALID_CREDENTIALS, 'Email or password is incorrect');
    }
    await this.audit.record({ actorUserId: user.id, action: 'auth.login', targetType: 'user', targetId: user.id });
    return this.issueTokens(user, randomUUID(), userAgent);
  }

  /**
   * Rotates a refresh token. Presenting an already-rotated or revoked token is treated as theft:
   * the entire token family is revoked and the caller must sign in again.
   */
  async refresh(refreshToken: string, userAgent: string | null): Promise<AuthTokensResponse> {
    const tokenHash = sha256Hex(refreshToken);
    const existing = await this.prisma.refreshToken.findUnique({ where: { tokenHash }, include: { user: true } });
    if (!existing) throw new AppError(ErrorCode.TOKEN_INVALID, 'Session is no longer valid');

    if (existing.revokedAt && !existing.rotatedAt) {
      throw new AppError(ErrorCode.TOKEN_INVALID, 'Session was signed out, sign in again');
    }
    if (existing.rotatedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.record({
        actorUserId: existing.userId,
        action: 'auth.refresh_token_reuse',
        targetType: 'refresh_token_family',
        targetId: existing.familyId,
      });
      throw new AppError(ErrorCode.TOKEN_REUSED, 'Session was revoked for your security, sign in again');
    }
    if (existing.expiresAt < new Date() || existing.user.deletedAt) {
      throw new AppError(ErrorCode.TOKEN_INVALID, 'Session expired, sign in again');
    }

    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: existing.id, rotatedAt: null, revokedAt: null },
      data: { rotatedAt: new Date() },
    });
    if (claimed.count !== 1) {
      // Lost a race with a concurrent refresh using the same token: treat as reuse.
      await this.prisma.refreshToken.updateMany({ where: { familyId: existing.familyId }, data: { revokedAt: new Date() } });
      throw new AppError(ErrorCode.TOKEN_REUSED, 'Session was revoked for your security, sign in again');
    }
    return this.issueTokens(existing.user, existing.familyId, userAgent);
  }

  async logout(refreshToken: string): Promise<void> {
    const existing = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256Hex(refreshToken) } });
    if (!existing) return;
    await this.prisma.refreshToken.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async verifyEmail(token: string): Promise<boolean> {
    const tokenHash = sha256Hex(token);
    return this.prisma.transact(async (tx) => {
      const record = await tx.emailVerificationToken.findUnique({ where: { tokenHash } });
      if (!record || record.usedAt || record.expiresAt < new Date()) return false;
      await tx.emailVerificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } });
      await tx.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } });
      await this.audit.record({ actorUserId: record.userId, action: 'user.email_verified', targetType: 'user', targetId: record.userId }, tx);
      return true;
    });
  }

  async resendVerification(userId: string): Promise<{ sent: boolean; alreadyVerified: boolean }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.emailVerifiedAt) return { sent: false, alreadyVerified: true };
    const token = randomToken();
    await this.prisma.emailVerificationToken.create({
      data: { userId, tokenHash: sha256Hex(token), expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS) },
    });
    const sent = await this.mail.sendVerificationEmail(user.email, user.displayName, token);
    return { sent, alreadyVerified: false };
  }

  private async issueTokens(user: User, familyId: string, userAgent: string | null): Promise<AuthTokensResponse> {
    const now = Date.now();
    const accessExpires = new Date(now + this.env.ACCESS_TOKEN_TTL_SECONDS * 1000);
    const refreshExpires = new Date(now + this.env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
    const claims: AccessTokenClaims = { sub: user.id, typ: 'access' };
    const accessToken = await this.jwt.signAsync(claims, {
      secret: this.env.JWT_ACCESS_SECRET,
      expiresIn: this.env.ACCESS_TOKEN_TTL_SECONDS,
    });
    const refreshToken = randomToken(48);
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: sha256Hex(refreshToken),
        expiresAt: refreshExpires,
        userAgent: userAgent?.slice(0, 300) ?? null,
      },
    });
    return {
      accessToken,
      accessTokenExpiresAt: accessExpires.toISOString(),
      refreshToken,
      refreshTokenExpiresAt: refreshExpires.toISOString(),
      user: toMe(user),
    };
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= hash(randomToken(), ARGON2_OPTIONS);
    return this.dummyHash;
  }
}
