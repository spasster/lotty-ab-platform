import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import TelegramBot from 'node-telegram-bot-api';

@Injectable()
export class TelegramService implements OnModuleInit {
  private readonly logger = new Logger(TelegramService.name);
  private bot: TelegramBot | null = null;

  constructor(private configService: ConfigService) {}

  async onModuleInit() {
    const token = this.configService.get<string>('telegram.botToken');

    if (token) {
      this.bot = new TelegramBot(token, { polling: false });
      this.logger.log('Telegram Bot initialized');

      const webhookUrl = this.configService.get<string>('telegram.webhookUrl');
      if (webhookUrl) {
        try {
          await this.setWebhook(webhookUrl);
        } catch (error) {
          this.logger.warn(
            `Failed to set Telegram webhook: ${(error as Error).message}. ` +
              'Incoming /start for linking will not work until webhook is set.',
          );
        }
      }
    } else {
      this.logger.warn('TELEGRAM_BOT_TOKEN not set, notifications disabled');
    }
  }

  async send(
    chatId: string,
    message: string,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- reserved for future severity filtering
    _severity?: string,
  ): Promise<void> {
    if (!this.bot) {
      this.logger.log('Telegram not configured, skipping message');
      return;
    }

    try {
      await this.bot.sendMessage(chatId, message, {
        parse_mode: 'Markdown',
        disable_web_page_preview: true,
      });
      this.logger.log(`Telegram message sent to chatId=${chatId}`);
    } catch (error) {
      this.logger.error(
        `Failed to send Telegram to chatId=${chatId}`,
        error?.stack,
      );
      throw error;
    }
  }

  getBot(): TelegramBot | null {
    return this.bot;
  }

  async setWebhook(url: string): Promise<void> {
    if (!this.bot) {
      throw new Error('Telegram bot not initialized');
    }

    await this.bot.setWebHook(url);
    this.logger.log(`Telegram webhook set to ${url}`);
  }

  async deleteWebhook(): Promise<void> {
    if (!this.bot) {
      throw new Error('Telegram bot not initialized');
    }

    await this.bot.deleteWebHook();
    this.logger.log('Telegram webhook deleted');
  }
}
