import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsArray,
  ValidateNested,
  Min,
  Max,
  IsBoolean,
  IsEnum,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ExperimentMetricDto {
  @ApiProperty({ example: 'click_rate', description: 'Ключ метрики' })
  @IsString()
  metricKey: string;

  @ApiPropertyOptional({ example: true, description: 'Основная метрика' })
  @IsBoolean()
  @IsOptional()
  isPrimary?: boolean;

  @ApiPropertyOptional({ example: false, description: 'Guardrail-метрика' })
  @IsBoolean()
  @IsOptional()
  isGuardrail?: boolean;

  @ApiPropertyOptional({ example: 0.05, description: 'Порог для guardrail' })
  @IsNumber()
  @IsOptional()
  threshold?: number;

  @ApiPropertyOptional({
    example: 'alert',
    description: 'Действие при нарушении',
  })
  @IsString()
  @IsOptional()
  action?: string;

  @ApiPropertyOptional({ example: 60, description: 'Окно в минутах' })
  @IsNumber()
  @IsOptional()
  windowMinutes?: number;
}

export class CreateVariantDto {
  @ApiProperty({ example: 'control', description: 'Имя варианта' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'green', description: 'Значение флага для варианта' })
  @IsNotEmpty()
  value: string | number | boolean;

  @ApiProperty({
    example: 50,
    minimum: 0,
    maximum: 100,
    description: 'Вес варианта (%)',
  })
  @IsNumber()
  @Min(0)
  @Max(100)
  weight: number;

  @ApiPropertyOptional({ example: true, description: 'Контрольный вариант' })
  @IsBoolean()
  @IsOptional()
  isControl?: boolean;
}

export class CreateExperimentDto {
  @ApiProperty({
    example: 'Red Button Test',
    description: 'Название эксперимента',
  })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'button_color', description: 'Ключ флага' })
  @IsString()
  @IsNotEmpty()
  flagKey: string;

  @ApiPropertyOptional({
    example: 'A/B тест цвета кнопки',
    description: 'Описание',
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({
    example: 50,
    minimum: 0,
    maximum: 100,
    description: 'Доля трафика (%)',
  })
  @IsNumber()
  @Min(0)
  @Max(100)
  trafficAllocation: number;

  @ApiPropertyOptional({
    example: 'country IN ["RU", "KZ"] AND platform == "ios"',
    description: 'Правило таргетинга (строка DSL)',
  })
  @IsString()
  @IsOptional()
  targetingExpression?: string;

  @ApiPropertyOptional({
    example: 'ecommerce',
    description: 'Ключ пресета метрик',
  })
  @IsString()
  @IsOptional()
  metricPresetId?: string;

  @ApiPropertyOptional({
    example: true,
    description: 'Использовать рекомендованные метрики флага',
  })
  @IsBoolean()
  @IsOptional()
  useRecommendedMetrics?: boolean;

  @ApiPropertyOptional({ description: 'Метрики эксперимента' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExperimentMetricDto)
  @IsOptional()
  metrics?: ExperimentMetricDto[];

  @ApiPropertyOptional({
    enum: ['replace', 'merge', 'add'],
    description: 'Стратегия объединения метрик',
  })
  @IsEnum(['replace', 'merge', 'add'])
  @IsOptional()
  metricsMergeStrategy?: 'replace' | 'merge' | 'add';

  @ApiPropertyOptional({
    description:
      'Гипотеза (подставляется в learning при complete, если не передана в теле complete)',
    example: 'Красная кнопка CTA увеличит CTR при той же конверсии.',
  })
  @IsString()
  @IsOptional()
  hypothesis?: string;

  @ApiPropertyOptional({
    description:
      'Теги / продуктовая зона (подставляются в learning при complete)',
    example: ['ui', 'ctr'],
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @ApiPropertyOptional({
    description: 'Краткое описание таргетинга (для learning)',
  })
  @IsString()
  @IsOptional()
  targetingSummary?: string;

  @ApiPropertyOptional({ description: 'Платформы (для learning)' })
  @IsString()
  @IsOptional()
  platforms?: string;

  @ApiPropertyOptional({ description: 'Страны (для learning)' })
  @IsString()
  @IsOptional()
  countries?: string;

  @ApiPropertyOptional({ description: 'Заметки (для learning)' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ description: 'Ссылка на отчёт (для learning)' })
  @IsString()
  @IsOptional()
  reportUrl?: string;

  @ApiPropertyOptional({ description: 'Ссылка на тикет (для learning)' })
  @IsString()
  @IsOptional()
  ticketUrl?: string;

  @ApiProperty({
    type: [CreateVariantDto],
    example: [
      { name: 'A', value: 'green', weight: 50, isControl: true },
      { name: 'B', value: 'red', weight: 50 },
    ],
    description: 'Варианты эксперимента',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateVariantDto)
  variants: CreateVariantDto[];
}
