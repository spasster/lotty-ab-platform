import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsObject } from 'class-validator';

export class UpdateNotificationSettingsDto {
  @ApiPropertyOptional({
    description:
      'Настройки уведомлений в Telegram (chatId привязывается через /start)',
    example: { chatId: '123456789', enabled: true },
  })
  @IsOptional()
  @IsObject()
  telegram?: {
    chatId?: string;
    enabled: boolean;
  };

  @ApiPropertyOptional({
    description:
      'Настройки email-уведомлений. Если address не указан — используется email учётной записи.',
    example: { address: 'user@example.com', enabled: true },
  })
  @IsOptional()
  @IsObject()
  email?: {
    address?: string;
    enabled: boolean;
  };
}
