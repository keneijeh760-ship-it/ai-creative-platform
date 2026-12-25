import { Module } from '@nestjs/common';
import { AssetsModule } from '../assets/assets.module';
import { BillingModule } from '../billing/billing.module';
import { LeasesModule } from '../leases/leases.module';
import { ModelsModule } from '../models/models.module';
import { CompositionService } from '../projects/composition.service';
import { CommandBus } from './command-bus.service';
import { COMMAND_DEFINITION_PROVIDERS, CommandRegistry } from './command.registry';

@Module({
  imports: [BillingModule, LeasesModule, ModelsModule, AssetsModule],
  providers: [CommandBus, CommandRegistry, CompositionService, ...COMMAND_DEFINITION_PROVIDERS],
  exports: [CommandBus, CompositionService],
})
export class CommandsModule {}
