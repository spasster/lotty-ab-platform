import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsObject,
  IsArray,
  IsBoolean,
  IsNumber,
} from 'class-validator';
import {
  METRIC_AGGREGATION_VALUES,
  METRIC_CATEGORY_VALUES,
  METRIC_UNIT_VALUES,
} from '../schemas/metric.schema';

export class CreateMetricDto {
  @ApiProperty({
    example: 'click_rate',
    description: 'Уникальный ключ метрики',
  })
  @IsString()
  @IsNotEmpty()
  key: string;

  @ApiProperty({ example: 'Click Rate', description: 'Отображаемое название' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({
    example: 'Доля кликов от показов',
    description: 'Описание метрики',
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({
    enum: METRIC_CATEGORY_VALUES,
    description: 'Категория метрики',
  })
  @IsString()
  @IsEnum(METRIC_CATEGORY_VALUES)
  @IsOptional()
  category?: string;

  @ApiPropertyOptional({ example: ['engagement'], description: 'Теги' })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @ApiPropertyOptional({
    example: 'button_click',
    description: 'Событие в числителе',
  })
  @IsString()
  @IsOptional()
  numeratorEvent?: string;

  @ApiPropertyOptional({
    example: 'impression',
    description: 'Событие в знаменателе',
  })
  @IsString()
  @IsOptional()
  denominatorEvent?: string;

  @ApiProperty({
    enum: METRIC_AGGREGATION_VALUES,
    example: 'ratio',
    description: 'Тип агрегации',
  })
  @IsString()
  @IsEnum(METRIC_AGGREGATION_VALUES)
  aggregation: string;

  @ApiPropertyOptional({ description: 'Конфигурация расчёта' })
  @IsObject()
  @IsOptional()
  calculationConfig?: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'Фильтр событий' })
  @IsObject()
  @IsOptional()
  eventFilter?: Record<string, unknown>;

  @ApiPropertyOptional({
    enum: METRIC_UNIT_VALUES,
    description: 'Единица измерения',
  })
  @IsString()
  @IsEnum(METRIC_UNIT_VALUES)
  @IsOptional()
  unit?: string;

  @ApiPropertyOptional({ example: false, description: 'Системная метрика' })
  @IsBoolean()
  @IsOptional()
  isCoreMetric?: boolean;

  @ApiPropertyOptional({
    example: { min: 0, max: 1 },
    description: 'Типичный диапазон',
  })
  @IsObject()
  @IsOptional()
  typicalRange?: { min: number; max: number };

  @ApiPropertyOptional({ example: true, description: 'Больше — лучше' })
  @IsBoolean()
  @IsOptional()
  higherIsBetter?: boolean;

  @ApiPropertyOptional({
    example: true,
    description: 'Может использоваться как guardrail',
  })
  @IsBoolean()
  @IsOptional()
  canBeGuardrail?: boolean;

  @ApiPropertyOptional({
    example: 0.05,
    description: 'Порог по умолчанию для guardrail',
  })
  @IsNumber()
  @IsOptional()
  defaultThreshold?: number;
}
