import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsObject,
  IsArray,
  IsOptional,
} from 'class-validator';

export class DecideRequestDto {
  @ApiProperty({
    example: 'user_123',
    description: 'Идентификатор субъекта (пользователь, сессия и т.д.)',
  })
  @IsString()
  @IsNotEmpty()
  subjectId: string;

  @ApiPropertyOptional({
    example: { country: 'RU', platform: 'ios' },
    description: 'Атрибуты для таргетинга и сегментации',
  })
  @IsObject()
  @IsOptional()
  attributes?: Record<string, unknown>;

  @ApiProperty({
    example: ['button_color', 'feature_x'],
    description: 'Список ключей флагов, значения которых нужно получить',
  })
  @IsArray()
  @IsString({ each: true })
  flagKeys: string[];
}
