import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { MailService } from './mail.service';
import { MeController } from './me.controller';

@Module({
  imports: [BillingModule],
  controllers: [AuthController, MeController],
  providers: [AuthService, MailService],
})
export class IdentityModule {}
