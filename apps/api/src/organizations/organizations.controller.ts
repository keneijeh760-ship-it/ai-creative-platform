import { Controller, Get, Post } from '@nestjs/common';
import { CreateOrganizationRequest, type OrganizationView } from '@acp/contracts';
import type { z } from 'zod';
import { type AuthUser, CurrentUser } from '../common/auth';
import { ZodBody } from '../common/validation';
import { OrganizationsService } from './organizations.service';

@Controller('v1/organizations')
export class OrganizationsController {
  constructor(private readonly orgs: OrganizationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<OrganizationView[]> {
    return this.orgs.list(user.id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @ZodBody(CreateOrganizationRequest) body: z.infer<typeof CreateOrganizationRequest>,
  ): Promise<OrganizationView> {
    return this.orgs.create(user.id, body.name);
  }
}
