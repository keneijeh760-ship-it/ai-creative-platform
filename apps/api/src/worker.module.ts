import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AccessModule } from './access/access.module';
import { AssetsModule } from './assets/assets.module';
import { AuditModule } from './audit/audit.module';
import { ConfigModule } from './config/config.module';
import { loadEnv } from './config/env';
import { PrismaModule } from './prisma/prisma.module';
import { TemporalModule } from './temporal/temporal.module';

const env = loadEnv();

/** Control-plane worker process: Temporal workflows/activities and the outbox dispatcher. No HTTP. */
@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRoot({
      pinoHttp: {
        level: env.LOG_LEVEL,
        transport: env.NODE_ENV === 'development' ? { target: 'pino-pretty', options: { singleLine: true } } : undefined,
      },
    }),
    PrismaModule,
    AuditModule,
    AccessModule,
    AssetsModule,
    TemporalModule,
  ],
})
export class WorkerModule {}
