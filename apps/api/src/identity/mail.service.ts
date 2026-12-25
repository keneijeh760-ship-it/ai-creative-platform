import { Inject, Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { ENV, type Env } from '../config/env';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: Transporter;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.transport = createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: false });
  }

  /** Returns false (and logs) if delivery failed; the user can request a resend. */
  async sendVerificationEmail(to: string, displayName: string, token: string): Promise<boolean> {
    const link = `${this.env.API_PUBLIC_URL}/v1/auth/verify-email?token=${encodeURIComponent(token)}`;
    try {
      await this.transport.sendMail({
        from: this.env.SMTP_FROM,
        to,
        subject: 'Verify your email address',
        text: `Hi ${displayName},\n\nConfirm your email address to start creating:\n${link}\n\nThis link expires in 24 hours. If you did not create an account, ignore this email.`,
      });
      return true;
    } catch (err) {
      this.logger.error({ err, to: maskEmail(to) }, 'Failed to send verification email');
      return false;
    }
  }
}

function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, 2)}***@${domain}`;
}
