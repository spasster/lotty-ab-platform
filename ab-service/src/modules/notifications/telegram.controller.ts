import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { TelegramService } from './telegram.service';

interface TelegramUpdate {
  message?: {
    from?: {
      id: number;
    };
    text?: string;
  };
}

@Controller('telegram')
export class TelegramController {
  private readonly logger = new Logger(TelegramController.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly telegramService: TelegramService,
  ) {}

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  async handleWebhook(@Body() update: TelegramUpdate) {
    this.logger.log(`Telegram webhook received: ${JSON.stringify(update)}`);

    if (!update.message?.text || !update.message?.from?.id) {
      return { ok: true };
    }

    const text = update.message.text;
    const chatId = update.message.from.id.toString();

    // Handle /start command with token
    if (text.startsWith('/start ')) {
      const token = text.replace('/start ', '').trim();

      try {
        const user = await this.usersService.linkTelegramChatId(token, chatId);

        await this.telegramService.send(
          chatId,
          `✅ *Notifications Activated!*\n\nYour Telegram account has been successfully linked.\nYou will now receive notifications about your experiments.`,
        );

        this.logger.log(`Telegram linked for user ${user.email}`);
      } catch (err: unknown) {
        await this.telegramService.send(
          chatId,
          `❌ *Invalid or Expired Token*\n\nPlease generate a new token from your account settings and try again.`,
        );
        const message = err instanceof Error ? err.message : String(err);
        const stack = err instanceof Error ? err.stack : undefined;
        this.logger.error(`Failed to link Telegram: ${message}`, stack);
      }
    } else if (text === '/start') {
      await this.telegramService.send(
        chatId,
        `👋 *Welcome to AB Testing Platform*\n\nTo receive notifications, please:\n1. Login to the platform\n2. Go to Settings → Notifications\n3. Generate a Telegram token\n4. Send me: \`/start <your_token>\``,
      );
    }

    return { ok: true };
  }
}
