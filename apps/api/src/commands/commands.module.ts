import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { LeasesModule } from '../leases/leases.module';
import { ModelsModule } from '../models/models.module';
import { CommandBus } from './command-bus.service';
import { COMMAND_DEFINITION_PROVIDERS, CommandRegistry } from './command.registry';

@Module({
  imports: [BillingModule, LeasesModule, ModelsModule],
  providers: [CommandBus, CommandRegistry, ...COMMAND_DEFINITION_PROVIDERS],
  exports: [CommandBus],
})
export class CommandsModule {}
