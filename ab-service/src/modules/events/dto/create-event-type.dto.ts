import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsBoolean,
} from 'class-validator';

export class CreateEventTypeDto {
  @ApiProperty({
    example: 'page_view',
    description: 'Уникальный ключ типа события',
  })
  @IsString()
  @IsNotEmpty()
  key: string;

  @ApiProperty({
    example: 'Page View',
    description: 'Человекочитаемое название',
  })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({
    example: 'Просмотр страницы пользователем',
    description: 'Описание типа события',
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({
    example: ['page_url'],
    description: 'Обязательные поля в properties события',
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  requiredFields?: string[];

  @ApiPropertyOptional({
    example: true,
    description:
      'Требуется ли факт показа (impression) для атрибуции этого события',
  })
  @IsBoolean()
  @IsOptional()
  requiresExposure?: boolean;
}
