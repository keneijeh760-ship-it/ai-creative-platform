import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NativeConnection, Worker } from '@temporalio/worker';
import { Logger } from 'nestjs-pino';
import { StorageService } from './assets/storage.service';
import { loadEnv } from './config/env';
import { ControlPlaneActivitiesService } from './temporal/control-plane.activities';
import { OutboxDispatcher } from './temporal/outbox-dispatcher.service';
import { WorkerModule } from './worker.module';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  const logger = app.get(Logger);
  app.useLogger(logger);
  await app.get(StorageService).ensureBucket();

  const connection = await NativeConnection.connect({ address: env.TEMPORAL_ADDRESS });
  const worker = await Worker.create({
    connection,
    namespace: env.TEMPORAL_NAMESPACE,
    taskQueue: env.TEMPORAL_CONTROL_TASK_QUEUE,
    workflowsPath: require.resolve('./temporal/workflows'),
    activities: app.get(ControlPlaneActivitiesService).activities(),
  });

  const dispatcher = app.get(OutboxDispatcher);
  dispatcher.start();
  logger.log(`Control-plane worker polling ${env.TEMPORAL_CONTROL_TASK_QUEUE} on ${env.TEMPORAL_ADDRESS}`);

  // Worker.run() resolves after SIGINT/SIGTERM once in-flight tasks drain.
  try {
    await worker.run();
  } finally {
    await dispatcher.stop();
    await app.close();
    await connection.close();
  }
}

bootstrap().catch((err: unknown) => {
  console.error('Worker failed', err);
  process.exit(1);
});
