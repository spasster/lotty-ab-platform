import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsDateString,
  IsOptional,
  IsObject,
} from 'class-validator';

export class CreateEventDto {
  @ApiProperty({ example: 'evt_001', description: 'Уникальный ID события' })
  @IsString()
  @IsNotEmpty()
  eventId: string;

  @ApiProperty({
    example: 'dec_abc123',
    description: 'ID решения (из ответа /api/decide)',
  })
  @IsString()
  @IsNotEmpty()
  decisionId: string;

  @ApiProperty({
    example: 'impression',
    description: 'Тип события (impression, click и т.д.)',
  })
  @IsString()
  @IsNotEmpty()
  eventType: string;

  @ApiProperty({
    example: '2024-02-12T10:00:00.000Z',
    description: 'Время события (ISO 8601)',
  })
  @IsDateString()
  timestamp: string;

  @ApiPropertyOptional({
    example: { element_id: 'main_cta' },
    description: 'Дополнительные свойства',
  })
  @IsObject()
  @IsOptional()
  properties?: Record<string, unknown>;
}
