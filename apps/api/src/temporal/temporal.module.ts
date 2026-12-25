import { Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import { Client, Connection } from '@temporalio/client';
import { BillingModule } from '../billing/billing.module';
import { CommandsModule } from '../commands/commands.module';
import { ENV, type Env } from '../config/env';
import { ControlPlaneActivitiesService } from './control-plane.activities';
import { OutboxDispatcher, TEMPORAL_CLIENT } from './outbox-dispatcher.service';

@Module({
  imports: [CommandsModule, BillingModule],
  providers: [
    ControlPlaneActivitiesService,
    OutboxDispatcher,
    {
      provide: TEMPORAL_CLIENT,
      inject: [ENV],
      useFactory: async (env: Env) =>
        new Client({ connection: await Connection.connect({ address: env.TEMPORAL_ADDRESS }), namespace: env.TEMPORAL_NAMESPACE }),
    },
  ],
  exports: [ControlPlaneActivitiesService, OutboxDispatcher, TEMPORAL_CLIENT],
})
export class TemporalModule implements OnModuleDestroy {
  constructor(@Inject(TEMPORAL_CLIENT) private readonly client: Client) {}

  async onModuleDestroy(): Promise<void> {
    await this.client.connection.close();
  }
}
