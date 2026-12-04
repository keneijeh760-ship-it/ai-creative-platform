import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  type CommandResult,
  CreateProjectRequest,
  ListProjectsQuery,
  type OperationView,
  type ProjectDetailView,
  type ProjectSummaryView,
} from '@acp/contracts';
import type { z } from 'zod';
import { CommandBus } from '../commands/command-bus.service';
import { type AuthUser, CurrentUser } from '../common/auth';
import { ZodBody, ZodQuery } from '../common/validation';
import { ProjectsService } from './projects.service';

@Controller('v1/projects')
export class ProjectsController {
  constructor(
    private readonly projects: ProjectsService,
    private readonly bus: CommandBus,
  ) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @ZodQuery(ListProjectsQuery) q: z.infer<typeof ListProjectsQuery>,
  ): Promise<ProjectSummaryView[]> {
    return this.projects.list(user.id, q.includeArchived);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @ZodBody(CreateProjectRequest) body: CreateProjectRequest): Promise<ProjectDetailView> {
    return this.projects.create(user.id, body);
  }

  /** The lease token header lets the server report whether this session holds the edit lease. */
  @Get(':projectId')
  detail(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Headers('x-lease-token') leaseToken?: string,
  ): Promise<ProjectDetailView> {
    return this.projects.detail(user.id, projectId, leaseToken ?? null);
  }

  @Get(':projectId/operations')
  operations(@CurrentUser() user: AuthUser, @Param('projectId', ParseUUIDPipe) projectId: string): Promise<OperationView[]> {
    return this.projects.operations(user.id, projectId);
  }

  @Post(':projectId/commands')
  @HttpCode(200)
  command(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() body: unknown,
  ): Promise<CommandResult> {
    return this.bus.execute(projectId, body, { type: 'USER', userId: user.id, agentRunId: null });
  }
}
