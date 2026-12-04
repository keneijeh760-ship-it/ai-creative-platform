import { Controller, Get, Patch } from '@nestjs/common';
import { type MeResponse, UpdatePreferencesRequest } from '@acp/contracts';
import { type AuthUser, CurrentUser } from '../common/auth';
import { ZodBody } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { toMe } from './user.mapper';

@Controller('v1/me')
export class MeController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async me(@CurrentUser() user: AuthUser): Promise<MeResponse> {
    return toMe(await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } }));
  }

  @Patch('preferences')
  async updatePreferences(
    @CurrentUser() user: AuthUser,
    @ZodBody(UpdatePreferencesRequest) body: UpdatePreferencesRequest,
  ): Promise<MeResponse> {
    const updated = await this.prisma.user.update({ where: { id: user.id }, data: body });
    return toMe(updated);
  }
}
