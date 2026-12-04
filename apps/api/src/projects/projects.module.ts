import { Module } from '@nestjs/common';
import { CommandsModule } from '../commands/commands.module';
import { LeasesModule } from '../leases/leases.module';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';

@Module({
  imports: [CommandsModule, LeasesModule],
  controllers: [ProjectsController],
  providers: [ProjectsService],
})
export class ProjectsModule {}
