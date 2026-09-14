import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsNumber, Min, IsIn } from 'class-validator';

export class UpdateTeamDto {
  @ApiPropertyOptional({
    example: 'Product Team',
    description: 'Название команды',
  })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    example: 'Команда продукта',
    description: 'Описание команды',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    example: 2,
    minimum: 1,
    description: 'Минимальное число одобрений',
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  minApprovals?: number;

  @ApiPropertyOptional({
    enum: ['active', 'inactive'],
    description: 'Статус команды',
  })
  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: string;

  @ApiPropertyOptional({
    description:
      'Telegram chat_id чата/канала команды для групповых уведомлений',
    example: '-1001234567890',
  })
  @IsOptional()
  @IsString()
  notificationChannelId?: string;

  @ApiPropertyOptional({
    enum: ['telegram'],
    description: 'Тип канала уведомлений команды (только telegram)',
  })
  @IsOptional()
  @IsIn(['telegram'])
  notificationChannelType?: 'telegram';
}
