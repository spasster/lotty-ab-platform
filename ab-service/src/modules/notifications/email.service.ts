import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

const RESEND_API_URL = 'https://api.resend.com/emails';

@Injectable()
export class EmailService implements OnModuleInit {
  private readonly logger = new Logger(EmailService.name);
  private transporter: Transporter | null = null;
  private fromAddress = 'noreply@localhost';
  private useResend = false;
  private resendApiKey: string | null = null;

  constructor(private configService: ConfigService) {}

  onModuleInit() {
    const resendApiKey = this.configService.get<string>('email.resendApiKey');
    // Resend requires verified domain for custom "from"; default works for testing
    const resendFrom =
      this.configService.get<string>('email.resendFrom') ||
      this.configService.get<string>('email.from') ||
      'AB Notifications <onboarding@resend.dev>';

    if (resendApiKey) {
      this.useResend = true;
      this.resendApiKey = resendApiKey;
      this.fromAddress = resendFrom;
      this.logger.log(
        'Email: Resend API enabled (no SMTP; works from Docker/home IP)',
      );
      return;
    }

    const host = this.configService.get<string>('email.smtpHost');
    const port = this.configService.get<number>('email.smtpPort') ?? 587;
    const secure = this.configService.get<boolean>('email.smtpSecure') ?? false;
    const user = this.configService.get<string>('email.smtpUser');
    const pass = this.configService.get<string>('email.smtpPassword');
    const from =
      this.configService.get<string>('email.from') ||
      user ||
      'noreply@localhost';

    this.fromAddress = from;

    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port: Number(port),
        secure,
        auth: user && pass ? { user, pass } : undefined,
        connectionTimeout: 10000,
        greetingTimeout: 8000,
      });
      this.logger.log(`Email (SMTP) transporter initialized: ${host}:${port}`);
    } else {
      this.logger.warn(
        'SMTP_HOST and RESEND_API_KEY not set — email notifications disabled',
      );
    }
  }

  async send(to: string, subject: string, text: string): Promise<void> {
    if (!to || !to.includes('@')) {
      this.logger.warn(`Invalid email address: "${to}", skipping`);
      return;
    }

    if (this.useResend && this.resendApiKey) {
      await this.sendViaResend(to, subject, text);
      return;
    }

    if (!this.transporter) {
      this.logger.log('Email not configured, skipping message');
      return;
    }

    try {
      await this.transporter.sendMail({
        from: this.fromAddress,
        to,
        subject,
        text,
      });
      this.logger.log(`Email sent to ${to}`);
    } catch (error) {
      this.logger.error(
        `Failed to send email to ${to}`,
        (error as Error)?.stack,
      );
      throw error;
    }
  }

  private async sendViaResend(
    to: string,
    subject: string,
    text: string,
  ): Promise<void> {
    try {
      const res = await fetch(RESEND_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.fromAddress,
          to: [to],
          subject,
          text,
        }),
      });
      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`Resend API ${res.status}: ${errBody}`);
      }
      this.logger.log(`Email sent to ${to} (Resend)`);
    } catch (error) {
      this.logger.error(
        `Failed to send email to ${to}`,
        (error as Error)?.stack,
      );
      throw error;
    }
  }
}
