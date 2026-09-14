import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, IsBoolean } from 'class-validator';

export class UpdateEventTypeDto {
  @ApiPropertyOptional({
    example: 'Page View (updated)',
    description: 'Человекочитаемое название',
  })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({
    example: 'Обновлённое описание',
    description: 'Описание типа события',
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({
    example: ['page_url', 'referrer'],
    description: 'Обязательные поля в properties события',
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  requiredFields?: string[];

  @ApiPropertyOptional({
    example: false,
    description: 'Требуется ли факт показа (impression) для атрибуции',
  })
  @IsBoolean()
  @IsOptional()
  requiresExposure?: boolean;
}
