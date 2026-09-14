import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsOptional,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { FLAG_TYPE_VALUES } from '../schemas/feature-flag.schema';

export class RecommendedMetricItemDto {
  @ApiProperty({ example: 'click_rate', description: 'Ключ метрики' })
  @IsString()
  metricKey: string;

  @ApiPropertyOptional({ example: true, description: 'Основная метрика' })
  @IsOptional()
  isPrimary?: boolean;

  @ApiPropertyOptional({ example: false, description: 'Guardrail' })
  @IsOptional()
  isGuardrail?: boolean;

  @ApiPropertyOptional({ example: 0.05, description: 'Порог' })
  @IsOptional()
  threshold?: number;
}

export class CreateFlagDto {
  @ApiProperty({
    example: 'button_color',
    description: 'Уникальный ключ флага',
  })
  @IsString()
  @IsNotEmpty()
  key: string;

  @ApiProperty({
    enum: ['string', 'number', 'boolean'],
    example: 'string',
    description: 'Тип значения флага',
  })
  @IsString()
  @IsEnum(FLAG_TYPE_VALUES)
  type: 'string' | 'number' | 'boolean';

  @ApiProperty({
    example: 'green',
    description: 'Значение по умолчанию (до экспериментов)',
  })
  @IsNotEmpty()
  defaultValue: string | number | boolean;

  @ApiPropertyOptional({
    example: 'Цвет главной кнопки',
    description: 'Описание флага',
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({
    type: [RecommendedMetricItemDto],
    description: 'Рекомендованные метрики для экспериментов с этим флагом',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RecommendedMetricItemDto)
  @IsOptional()
  recommendedMetrics?: RecommendedMetricItemDto[];
}
