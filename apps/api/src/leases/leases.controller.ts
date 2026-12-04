import { Controller, Delete, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { AcquireLeaseRequest, LeaseTokenRequest } from '@acp/contracts';
import type { z } from 'zod';
import { type AuthUser, CurrentUser } from '../common/auth';
import { ZodBody } from '../common/validation';
import { type AcquiredLease, LeasesService } from './leases.service';

@Controller('v1/projects/:projectId/lease')
export class LeasesController {
  constructor(private readonly leases: LeasesService) {}

  @Post()
  acquire(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @ZodBody(AcquireLeaseRequest) body: z.infer<typeof AcquireLeaseRequest>,
  ): Promise<AcquiredLease> {
    return this.leases.acquire(user.id, projectId, body.sessionId);
  }

  @Post('heartbeat')
  @HttpCode(200)
  heartbeat(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @ZodBody(LeaseTokenRequest) body: z.infer<typeof LeaseTokenRequest>,
  ): Promise<{ expiresAt: string }> {
    return this.leases.heartbeat(user.id, projectId, body.leaseToken);
  }

  @Delete()
  @HttpCode(204)
  async release(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @ZodBody(LeaseTokenRequest) body: z.infer<typeof LeaseTokenRequest>,
  ): Promise<void> {
    await this.leases.release(user.id, projectId, body.leaseToken);
  }
}
